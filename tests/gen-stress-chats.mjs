#!/usr/bin/env node
/* ============================================================
   Stress chats for the Memories engine (2026-12-16, Lai: "把engine在各种
   Edge cases都要考虑一遍" · "组织各种各样不同的对话，包括不同长度以及各种
   千奇百怪的对话，来进行压力测试").

   Synthetic only (CLAUDE.md rule 4), seeded and deterministic. Every chat
   is a list of events { t: Date, who, body } (who = null: a WhatsApp notice)
   rendered in one of seven export line formats, so the same conversation
   can be transformed (a person renamed, the chat said twice, one day
   hidden) and rendered again — the metamorphic checks in
   tests/e2e/memstress.mjs.

   Exports
     FORMATS                      the line formats (iPhone / Android, 12 h / 24 h, en / zh)
     STRESS_SHAPES                [{ id, fmt, n, big, build(R) → events, meta }]
     buildShape(id, { n })        { id, fmt, events, text, meta }
     render(events, fmt)          export text
     renameIn(events, a, b)       the same chat with person a called b
     twice(events, years)         the chat said again `years` later
     WHOLE_ZH                     dictionary words the chats say whole

   meta: people, whole (words whose pieces must never be listed), mustNot
   (words that must never be listed: markers in notices / media lines,
   link parts, units), lonely { day: 'YYYY-MM-DD', text } (a day with one
   message, for the hide-one-day check), html (text that looks like HTML).

   Usage: node tests/gen-stress-chats.mjs --list | --out DIR [--id ID] [--n N]
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pad2 = n => String(n).padStart(2, '0');
const LRM = '‎';

/* ---- line formats ------------------------------------------------------ */
const h12 = d => ((d.getHours() + 11) % 12) + 1;
const ampm = d => (d.getHours() < 12 ? 'am' : 'pm');
const zhPart = d => { const h = d.getHours(); return h < 6 ? '凌晨' : h < 12 ? '上午' : h < 18 ? '下午' : '晚上'; };
export const FORMATS = {
  'ios-en': { os: 'ios', lang: 'en', stamp: d => `[${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}, ${h12(d)}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())} ${ampm(d)}]`, sep: ' ' },
  'ios-24': { os: 'ios', lang: 'en', stamp: d => `[${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}]`, sep: ' ' },
  'ios-zh': { os: 'ios', lang: 'zh', stamp: d => `[${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}]`, sep: ' ' },
  'android-en': { os: 'android', lang: 'en', stamp: d => `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)}, ${h12(d)}:${pad2(d.getMinutes())} ${ampm(d)}`, sep: ' - ' },
  'android-us': { os: 'android', lang: 'en', stamp: d => `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(2)}, ${h12(d)}:${pad2(d.getMinutes())} ${ampm(d).toUpperCase()}`, sep: ' - ' },
  'android-zh': { os: 'android', lang: 'zh', stamp: d => `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${zhPart(d)}${h12(d)}:${pad2(d.getMinutes())}`, sep: ' - ' },
  'android-24': { os: 'android', lang: 'en', stamp: d => `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`, sep: ' - ' },
};

/* WhatsApp's own wording for what is not speech, per platform and language.
   Kinds: photo sticker video audio gif deleted mine-deleted viewonce
   attached edited-suffix. (Wording from tests/corpus.) */
const MEDIA = {
  'ios-en': { photo: LRM + 'image omitted', sticker: LRM + 'sticker omitted', video: LRM + 'video omitted', audio: LRM + 'audio omitted', gif: LRM + 'GIF omitted',
    deleted: LRM + 'This message was deleted.', mine: LRM + 'You deleted this message.', viewonce: LRM + 'view once voice message omitted',
    attached: n => `${LRM}<attached: ${pad2(n).padStart(8, '0')}-PHOTO-2024-03-05-10-11-12.jpg>`, edited: ` ${LRM}<This message was edited>` },
  'ios-zh': { photo: LRM + '照片已忽略', sticker: LRM + '贴纸已忽略', video: LRM + '视频已忽略', audio: LRM + '音频已忽略', gif: LRM + 'GIF已忽略',
    deleted: LRM + '此消息已被删除', mine: LRM + '你删除了此消息', viewonce: LRM + '照片已忽略',
    attached: n => `${LRM}<附件：${String(n).padStart(8, '0')}-PHOTO-2024-03-05-10-11-12.jpg>`, edited: '' },
  'android-en': { photo: '<Media omitted>', sticker: '<Media omitted>', video: '<Media omitted>', audio: '<Media omitted>', gif: '<Media omitted>',
    deleted: 'This message was deleted', mine: 'You deleted this message', viewonce: 'null',
    attached: n => `IMG-20240305-WA${String(n).padStart(4, '0')}.jpg (file attached)`, edited: ' <This message was edited>' },
  'android-zh': { photo: '<省略多媒体文件>', sticker: '<媒体已省略>', video: '<省略多媒体文件>', audio: '<省略多媒体文件>', gif: '<媒体已省略>',
    deleted: '此消息已被删除', mine: '你已删除这条消息。', viewonce: 'null',
    attached: n => `IMG-20240305-WA${String(n).padStart(4, '0')}.jpg (文件附件)`, edited: '' },
};
MEDIA['ios-24'] = MEDIA['ios-en'];
MEDIA['android-us'] = MEDIA['android-en'];
MEDIA['android-24'] = MEDIA['android-en'];

const NOTICE = {
  en: {
    e2e: 'Messages and calls are end-to-end encrypted. No one outside of this chat, not even WhatsApp, can read or listen to them.',
    created: (a, g) => `${a} created group "${g}"`, added: (a, b) => `${a} added ${b}`, left: a => `${a} left`,
    subject: (a, s) => `${a} changed the subject to "${s}"`, icon: a => `${a} changed this group's icon`,
    missed: LRM + 'Missed voice call', call: LRM + 'Voice call, ' + LRM + '12 min', pinned: a => `${LRM}${a} pinned a message`,
  },
  zh: {
    e2e: '消息和通话都进行端到端加密。对话之外的任何人，甚至包含 WhatsApp，都无法读取或收听。',
    created: (a, g) => `${a}创建了群组“${g}”`, added: (a, b) => `${a}添加了${b}`, left: a => `${a}已退出`,
    subject: (a, s) => `${a}将群组名称更改为“${s}”`, icon: a => `${a}更换了此群组的图标`,
    missed: LRM + '未接语音通话', call: LRM + '语音通话，' + LRM + '12 分钟', pinned: a => `${LRM}${a}置顶了一条消息`,
  },
};

/* Markers that live only in notices and media lines: never a listed word. */
const MARKERS = ['zanzibar', 'quokka', 'omitted', 'attached', 'jpg', 'img', 'wa0001', 'sticker', 'gif', 'deleted', 'edited',
  'encrypted', 'whatsapp', 'pinned', 'missed', '省略', '多媒体', '忽略', '删除', '加密', '群组', '附件', '置顶', '通话'];
const URL_PARTS = ['http', 'https', 'www', 'com', 'org', 'html', 'maps', 'google', 'youtube', 'gmail', 'example'];
const UNITS = ['km', 'kg', 'min', 'mins', 'pm', 'am', 'hrs', '点', '块', '元', '分钟', '公里'];

/* ---- speech ------------------------------------------------------------ */
export const WHOLE_ZH = ['马拉松', '演唱会', '冰淇淋', '巧克力', '地铁站', '红糖姜茶', '好久不见', '不好意思', '电影院', '健身房',
  '火锅', '咖啡', '周末', '下班', '加班', '开会', '睡觉', '起床', '晚安', '宝宝', '胖胖', '天气', '下雨', '雨伞', '生日', '蛋糕',
  '机场', '护照', '超市', '外卖'];
const ZH_TIME = ['今天', '明天', '周末', '晚上', '下午', '等下', '早上'];
const ZH_ACT = ['吃火锅', '喝咖啡', '去健身房', '看电影', '去超市', '跑马拉松', '听演唱会', '吃冰淇淋', '点外卖', '加班', '开会', '睡觉'];
const ZH_THING = ['雨伞', '护照', '蛋糕', '巧克力', '红糖姜茶', '生日礼物'];
const ZH_SENT = [
  R => `${pick(R, ZH_TIME)}${pick(R, ZH_ACT)}吗`,
  R => `我${pick(R, ZH_TIME)}要${pick(R, ZH_ACT)}`,
  R => `${pick(R, ZH_TIME)}好累啊`,
  R => '你在干嘛',
  R => `记得带${pick(R, ZH_THING)}`,
  R => `${pick(R, ZH_THING)}好好吃`,
  R => pick(R, ['晚安胖胖', '早安宝宝', '好久不见', '不好意思', '天气好热', '又下雨了', '到地铁站了', '在机场了']),
  R => `${pick(R, ZH_TIME)}一起去电影院吗`,
];
const EN_TIME = ['tomorrow', 'tonight', 'later', 'this weekend', 'on friday'];
const EN_FOOD = ['coffee', 'dinner', 'lunch', 'ramen', 'pizza', 'dessert'];
const EN_PLACE = ['office', 'gym', 'airport', 'station', 'mall', 'library'];
const EN_SENT = [
  R => `see you ${pick(R, EN_TIME)}`,
  R => `wanna grab ${pick(R, EN_FOOD)} ${pick(R, EN_TIME)}?`,
  R => `i'm at the ${pick(R, EN_PLACE)}`,
  R => `the ${pick(R, EN_FOOD)} was so good`,
  R => `don't forget the ${pick(R, ['umbrella', 'passport', 'charger', 'tickets'])}`,
  R => `running late, ${2 + Math.floor(R() * 20)} mins`,
  R => pick(R, ['good night', 'love you', 'miss you', 'on my way', 'sounds good', 'no worries', 'thank you so much']),
  R => `finished the ${pick(R, ['report', 'laundry', 'movie', 'book'])} finally`,
];
const MIX_SENT = [
  R => `等下要开 meeting`, R => `今天去 gym 了`, R => `我们 makan 先`, R => `明天 dinner 吗`,
  R => `${pick(R, ZH_TIME)}的 ${pick(R, EN_FOOD)} 好好吃`, R => `ok 我${pick(R, ZH_TIME)}去${pick(R, ['机场', '超市', '健身房'])}`,
];
function pick(R, a) { return a[Math.floor(R() * a.length)]; }
function speech(R, mix = { zh: 0.45, en: 0.4 }) {
  const r = R();
  if (r < mix.zh) return pick(R, ZH_SENT)(R);
  if (r < mix.zh + mix.en) return pick(R, EN_SENT)(R);
  return pick(R, MIX_SENT)(R);
}

/* Odd content, by theme. Each entry: a pool of whole messages. */
const ODD = {
  tokens: [
    'check https://www.example.com/page.html', 'mail me at ann.lee@example.org', 'call +65 9123 4567', 'my number is 0812-3456-789',
    '@6591234567 can you check', '```const x = 1;```', '#tbt #weekend', '$20 each', 'S$15.50 for the tickets', '¥88 一个人',
    '3点半见', '3:30pm ok', '15:30 at the station', '下午3点见', '2024-03-05 is the date', '5/3 那天', '一百二十块', '三个人', '5 km run', '2kg of rice',
    'https://maps.google.com/?q=1.3000,103.8000', 'youtube.com/watch?v=abc123', '10% off', '第3次', '24/7 open',
  ],
  tradsimp: ['時間過得好快', '时间过得好快', '謝謝你', '谢谢你', '我們明天見', '我们明天见', '開會開到好晚', '开会开到好晚', '喜歡這家咖啡', '喜欢这家咖啡'],
  cantonese: ['你食咗飯未呀', '我哋聽日見啦', '唔該晒', '咩事呀', '佢好得意啊', '係咪真㗎', '好攰啊', '冇問題啦', '嘅確係咁'],
  slang: ['yyds', 'hhh', '233333', 'xswl 太好笑了', '绝绝子', 'awsl', 'yyds 这家火锅', 'nsdd', '笑死我了', 'emo 了', '破防了', '真的栓q'],
  redup: ['问问他', '看看再说', '想想办法', '聊聊天', '哈哈哈哈哈哈', '嗯嗯', '好好好', '走走走', '试试看', '等等我', '谢谢谢谢', '慢慢来'],
  pinyin: ['wo ai ni', 'ni hao ma', 'mei shi', 'hao de', 'ming tian jian', 'xie xie ni', 'zao an', 'wan an'],
  fullwidth: ['ｏｋ', 'ＯＫ 好的', '１２３', 'ｈｅｌｌｏ', '好的ｏｋ', 'ａｂｃ'],
  encase: ['Coffee?', 'COFFEE NOW', 'coffee pls', 'Coffee time', 'I LOVE THIS', 'WHAT', 'Tomorrow then', 'TOMORROW!!'],
  apos: ['I’m tired', 'don’t worry', 'can’t wait', 'im tired', 'dont worry', 'cant wait', 'it’s fine', 'its fine', 'you’re right', 'youre right', 'mom’s cooking'],
  stretch: ['sooo good', 'yesss', 'nooo', 'pleaseeee', 'whyyy', 'okkk', 'hahahahaha', 'lolll', 'goood night'],
  abbrev: ['lol', 'lmao', 'omg', 'brb', 'tbh', 'idk', 'btw', 'tmr', 'thx', 'np', 'ily', 'omw'],
  singlish: ['can lah', 'ok lor', 'why like that leh', 'really meh', 'shiok sia', 'walao eh', 'paiseh ah', 'jialat lah', 'makan already?'],
  wordshape: ['well-known place', 'mother-in-law coming', 'gr8 job', 'see u 2day', 'this is 4u', 'café latte', 'naïve question', 'my favourite colour', 'my favorite color', 'e-mail me', 'self-care day'],
  emoji: ['😂😂😂', '👍🏽', '👨‍👩‍👧‍👦', '🇸🇬🇨🇳', '❤️❤️', '好的👌', 'ok👍🏻thanks', '晚安🌙胖胖', '🙏🏼谢谢', '1️⃣2️⃣3️⃣', '😂好好笑😂'],
  rtl: ['مرحبا كيف حالك', 'שלום מה נשמע', 'ok مرحبا', 'hello שלום'],
  html: ['<b>bold</b> text', '<img src=x onerror="window.__inj=1">', '<script>window.__inj=2</script>', '&lt;tag&gt; &amp;', '<a href="javascript:window.__inj=3">link</a>', '"><svg onload=window.__inj=4>'],
};

/* ---- builders ------------------------------------------------------------ */
const NAMES_EN = ['Ann Lee', 'Ben Tan', 'Cy Ong', 'Dee Lim', 'Eve Ng', 'Fay Koh', 'Gus Teo', 'Hui Min'];
const NAMES_ZH = ['小明', '丽丽', '阿强', '美玲', '大伟'];

/* n messages between start and end, `who` chooses a sender, `say` a body. */
function spread(R, n, start, days, who, say) {
  const ev = [];
  for (let i = 0; i < n; i++) {
    const day = Math.floor((i / Math.max(1, n)) * days);
    const t = new Date(start.getFullYear(), start.getMonth(), start.getDate() + day, 7 + Math.floor(R() * 16), Math.floor(R() * 60), Math.floor(R() * 60));
    ev.push({ t, who: who(i), body: say(i) });
  }
  ev.sort((a, b) => a.t - b.t);
  return ev;
}
const pair = (a, b) => i => (i % 2 ? b : a);
function withNotices(ev, lang, people, { group = false } = {}) {
  const N = NOTICE[lang];
  const t0 = new Date(ev.length ? ev[0].t.getTime() - 3600e3 : Date.UTC(2024, 0, 1));
  const out = [{ t: t0, who: null, body: N.e2e }];
  if (group) out.push({ t: t0, who: null, body: N.created(people[0], 'Quokka Club') });
  return out.concat(ev);
}
/* A day with exactly one message, for "hide this day and its words go down by one". */
function lonely(ev, day, who, text) {
  const t = new Date(day + 'T12:34:00');
  const out = ev.filter(e => !(e.t.getFullYear() === t.getFullYear() && e.t.getMonth() === t.getMonth() && e.t.getDate() === t.getDate()));
  out.push({ t, who, body: text });
  out.sort((a, b) => a.t - b.t);
  return { ev: out, lonely: { day, text } };
}

const base = (R, n, fmt, opts = {}) => {
  const lang = FORMATS[fmt].lang;
  const people = opts.people || (lang === 'zh' ? NAMES_ZH.slice(0, 2) : NAMES_EN.slice(0, 2));
  const start = opts.start || new Date(2023, 0, 5);
  const days = opts.days || Math.max(1, Math.min(900, Math.ceil(n / 6)));
  const who = opts.who || (i => people[i % people.length]);
  const ev = spread(R, n, start, days, who, opts.say || (() => speech(R, opts.mix)));
  return { ev: withNotices(ev, lang, people, opts), people };
};

/* Mix a theme into ordinary speech: share `p` of messages from ODD[theme]. */
const themed = (theme, p = 0.35) => (R, n, fmt) => base(R, n, fmt, { say: () => (R() < p ? pick(R, ODD[theme]) : speech(R)) });

export const STRESS_SHAPES = [
  /* lengths */
  { id: 'one', fmt: 'ios-en', n: 1, build: (R, n, f) => base(R, n, f) },
  { id: 'two', fmt: 'android-zh', n: 2, build: (R, n, f) => base(R, n, f) },
  { id: 'ten', fmt: 'ios-zh', n: 10, build: (R, n, f) => base(R, n, f) },
  { id: 'hundred', fmt: 'android-us', n: 100, build: (R, n, f) => base(R, n, f) },
  { id: 'mixed-1k', fmt: 'ios-en', n: 1000, lonely: true, build: (R, n, f) => base(R, n, f) },
  { id: 'mixed-10k', fmt: 'ios-24', n: 10000, build: (R, n, f) => base(R, n, f, { days: 1500 }) },
  { id: 'mixed-100k', fmt: 'android-24', n: 100000, big: true, build: (R, n, f) => base(R, n, f, { days: 3000 }) },
  { id: 'mixed-500k', fmt: 'ios-en', n: 500000, full: true, build: (R, n, f) => base(R, n, f, { days: 5000 }) },
  /* what is not speech */
  { id: 'media-only', fmt: 'ios-en', n: 300, build: (R, n, f) => base(R, n, f, { say: () => { const M = MEDIA[f]; const k = pick(R, ['photo', 'sticker', 'video', 'audio', 'gif', 'deleted', 'mine', 'viewonce']); return M[k]; } }) },
  { id: 'media-zh', fmt: 'android-zh', n: 300, build: (R, n, f) => base(R, n, f, { say: i => { const M = MEDIA[f]; return i % 3 ? M[pick(R, ['photo', 'sticker', 'deleted', 'mine', 'viewonce'])] : M.attached(i); } }) },
  { id: 'media-and-words', fmt: 'ios-en', n: 1200, lonely: true, build: (R, n, f) => base(R, n, f, { say: i => { const M = MEDIA[f]; const r = R(); return r < 0.15 ? M.attached(i) : r < 0.25 ? M[pick(R, ['photo', 'sticker', 'deleted', 'mine', 'viewonce'])] : r < 0.3 ? speech(R) + M.edited : speech(R); } }) },
  { id: 'events-only', fmt: 'ios-en', n: 0, build: (R, n, f) => {
    const N = NOTICE.en, P = NAMES_EN.slice(0, 4), ev = [];
    for (let i = 0; i < 200; i++) {
      const t = new Date(2024, 0, 1 + i, 9, i % 60);
      const k = i % 6;
      ev.push(k === 0 ? { t, who: null, body: N.added(P[0], P[1 + (i % 3)]) } : k === 1 ? { t, who: null, body: N.left(P[1 + (i % 3)]) }
        : k === 2 ? { t, who: null, body: N.subject(P[0], 'Zanzibar trip ' + i) } : k === 3 ? { t, who: P[i % 4], body: N.missed }
        : k === 4 ? { t, who: P[i % 4], body: N.call } : { t, who: null, body: N.icon(P[0]) });
    }
    return { ev: withNotices(ev, 'en', P, { group: true }), people: P };
  } },
  { id: 'events-and-words', fmt: 'android-en', n: 1500, lonely: true, build: (R, n, f) => {
    const P = NAMES_EN.slice(0, 5), N = NOTICE.en;
    const { ev } = base(R, n, f, { people: P, group: true, who: i => P[i % 5] });
    for (let i = 0; i < 300; i++) {
      const t = new Date(2023, 0, 6 + i, 6, 5);
      const k = i % 5;
      ev.push(k === 0 ? { t, who: null, body: N.subject(P[i % 5], 'Zanzibar nights') } : k === 1 ? { t, who: null, body: N.added(P[0], P[1 + (i % 4)]) }
        : k === 2 ? { t, who: P[i % 5], body: N.missed } : k === 3 ? { t, who: null, body: N.pinned(P[i % 5]) } : { t, who: null, body: N.icon(P[i % 5]) });
    }
    ev.sort((a, b) => a.t - b.t);
    return { ev, people: P };
  } },
  /* people */
  { id: 'one-voice', fmt: 'ios-24', n: 800, build: (R, n, f) => base(R, n, f, { people: ['Ann Lee'] }) },
  { id: 'name-is-word', fmt: 'ios-en', n: 900, build: (R, n, f) => base(R, n, f, { people: ['Coffee', 'Baby'], say: () => (R() < 0.2 ? pick(R, ['coffee later?', 'ok baby', 'baby shark', 'Coffee is life']) : speech(R)) }) },
  { id: 'prefix-names', fmt: 'android-24', n: 900, build: (R, n, f) => base(R, n, f, { people: ['Ann', 'Ann Lee', '~ Ann'], who: i => ['Ann', 'Ann Lee', '~ Ann'][i % 3] }) },
  { id: 'renamed', fmt: 'ios-en', n: 900, lonely: true, build: (R, n, f) => base(R, n, f, { people: ['+65 9123 4567', 'Ben Tan'], who: i => (i % 2 ? 'Ben Tan' : (i < n / 2 ? '+65 9123 4567' : 'Ann Lee')) }) },
  { id: 'group-40', fmt: 'android-en', n: 4000, build: (R, n, f) => {
    const P = Array.from({ length: 40 }, (_, k) => `Member ${String.fromCharCode(65 + (k % 26))}${k >= 26 ? 'x' : ''} ${k}`);
    return base(R, n, f, { people: P, group: true, who: i => P[(i * 7 + (i % 3)) % 40] });
  } },
  { id: 'one-message-person', fmt: 'ios-zh', n: 1200, build: (R, n, f) => base(R, n, f, { people: NAMES_ZH.slice(0, 4), group: true, who: i => (i === 600 ? '大伟' : NAMES_ZH[i % 3]) }) },
  /* odd text */
  { id: 'huge-message', fmt: 'ios-en', n: 200, build: (R, n, f) => base(R, n, f, { say: i => (i === 100 ? ('今天天气很好我们去公园散步然后吃冰淇淋 walk in the park ').repeat(2200) : speech(R)) }) },
  { id: 'pasted-5000', fmt: 'android-en', n: 6000, build: (R, n, f) => base(R, n, f, { say: i => (i % 6 ? 'good morning have a blessed day 🌞' : speech(R)) }) },
  { id: 'forwarded', fmt: 'ios-en', n: 2000, build: (R, n, f) => base(R, n, f, { say: i => (i % 10 === 0 ? 'Forwarded: The new vaccine booster clinic schedule is posted, the clinic opens at nine and the booster queue is long, please bring your identity card and booster record to the clinic. Share with family and friends! The clinic will be closed on public holidays and the vaccine supply is limited.' : speech(R)) }) },
  { id: 'tokens', fmt: 'ios-en', n: 1500, build: themed('tokens', 0.4) },
  { id: 'trad-simp', fmt: 'ios-zh', n: 1200, build: themed('tradsimp', 0.4) },
  { id: 'cantonese', fmt: 'android-zh', n: 1200, build: themed('cantonese', 0.5) },
  { id: 'slang', fmt: 'ios-zh', n: 1200, build: themed('slang', 0.4) },
  { id: 'redup', fmt: 'android-zh', n: 1200, build: themed('redup', 0.4) },
  { id: 'pinyin', fmt: 'ios-en', n: 1000, build: themed('pinyin', 0.4) },
  { id: 'fullwidth', fmt: 'ios-zh', n: 1000, build: themed('fullwidth', 0.3) },
  { id: 'no-punct', fmt: 'android-zh', n: 400, build: (R, n, f) => base(R, n, f, { say: i => (i % 20 === 0 ? Array.from({ length: 60 }, () => pick(R, ZH_SENT)(R)).join('').slice(0, 500) : speech(R)) }) },
  { id: 'en-case', fmt: 'android-us', n: 1000, build: themed('encase', 0.35) },
  { id: 'apostrophes', fmt: 'ios-en', n: 1000, build: themed('apos', 0.4) },
  { id: 'stretched', fmt: 'ios-en', n: 1000, build: themed('stretch', 0.35) },
  { id: 'abbrev', fmt: 'android-en', n: 1000, build: themed('abbrev', 0.4) },
  { id: 'singlish', fmt: 'android-24', n: 1000, build: themed('singlish', 0.4) },
  { id: 'word-shapes', fmt: 'ios-24', n: 1000, build: themed('wordshape', 0.35) },
  { id: 'emoji', fmt: 'ios-en', n: 1000, build: themed('emoji', 0.4) },
  { id: 'emoji-only', fmt: 'android-en', n: 400, build: (R, n, f) => base(R, n, f, { say: () => pick(R, ['😂', '👍🏽', '👨‍👩‍👧‍👦', '🇸🇬', '❤️', '🙏🏼', '😂😂😂', '🎉🎉']) }) },
  { id: 'rtl', fmt: 'ios-en', n: 800, build: themed('rtl', 0.3) },
  { id: 'html', fmt: 'ios-en', n: 800, build: themed('html', 0.3) },
  { id: 'all-odd', fmt: 'ios-zh', n: 3000, lonely: true, build: (R, n, f) => {
    const keys = Object.keys(ODD).filter(k => k !== 'html');
    return base(R, n, f, { say: () => (R() < 0.5 ? pick(R, ODD[pick(R, keys)]) : speech(R)) });
  } },
  /* time */
  { id: 'out-of-order', fmt: 'ios-en', n: 600, build: (R, n, f) => {
    const { ev, people } = base(R, n, f);
    for (let i = 5; i < ev.length; i += 37) { const x = ev[i]; ev[i] = ev[i - 3]; ev[i - 3] = x; }   // a few lines back in time
    return { ev, people, keepOrder: true };
  } },
  { id: 'midnight-dst', fmt: 'ios-24', n: 0, build: (R, n, f) => {
    const P = NAMES_EN.slice(0, 2), ev = [];
    // around the European and US clock changes, and on the stroke of midnight
    for (const [y, mo, d] of [[2024, 2, 31], [2024, 9, 27], [2024, 2, 10], [2024, 10, 3], [2023, 11, 31], [2024, 0, 1]]) {
      for (const [h, mi] of [[0, 0], [0, 30], [1, 59], [2, 30], [3, 0], [23, 59]]) ev.push({ t: new Date(y, mo, d, h, mi, 0), who: P[ev.length % 2], body: speech(R) });
    }
    for (let i = 0; i < 300; i++) ev.push({ t: new Date(2024, 0, 2 + (i % 330), i % 24, (i * 7) % 60), who: P[i % 2], body: speech(R) });
    ev.sort((a, b) => a.t - b.t);
    return { ev: withNotices(ev, 'en', P), people: P };
  } },
  { id: 'leap-day', fmt: 'android-en', n: 0, build: (R, n, f) => {
    const P = NAMES_EN.slice(0, 2), ev = [];
    for (const y of [2020, 2024, 2028]) for (let k = 0; k < 6; k++) ev.push({ t: new Date(y, 1, 29, 9 + k, 0), who: P[k % 2], body: speech(R) });
    for (let i = 0; i < 400; i++) ev.push({ t: new Date(2020, 0, 1 + i * 7, 10, 0), who: P[i % 2], body: speech(R) });
    ev.sort((a, b) => a.t - b.t);
    return { ev, people: P };
  } },
  { id: 'one-day', fmt: 'android-zh', n: 600, build: (R, n, f) => base(R, n, f, { days: 1, start: new Date(2024, 4, 20) }) },
  { id: '25-years', fmt: 'ios-en', n: 6000, build: (R, n, f) => base(R, n, f, { start: new Date(2000, 0, 3), days: 25 * 365 }) },
  { id: 'gap-10y', fmt: 'android-24', n: 0, build: (R, n, f) => {
    const a = base(R, 800, f, { start: new Date(2012, 2, 1), days: 200 }), b = base(R, 800, f, { start: new Date(2023, 2, 1), days: 200 });
    return { ev: a.ev.concat(b.ev.slice(1)), people: a.people };
  } },
];

/* ---- rendering & transforms ---------------------------------------------- */
export function render(events, fmt) {
  const F = FORMATS[fmt];
  return events.map(e => (e.who == null ? `${F.stamp(e.t)}${F.sep}${e.body}` : `${F.stamp(e.t)}${F.sep}${e.who}: ${e.body}`)).join('\n') + '\n';
}
export function renameIn(events, from, to) { return events.map(e => (e.who === from ? { ...e, who: to } : e)); }
export function twice(events, years = 30) {
  const later = events.map(e => ({ ...e, t: new Date(e.t.getFullYear() + years, e.t.getMonth(), e.t.getDate(), e.t.getHours(), e.t.getMinutes(), e.t.getSeconds()) }));
  return events.concat(later);
}

export function buildShape(id, { n } = {}) {
  const sh = STRESS_SHAPES.find(s => s.id === id);
  if (!sh) throw new Error('no stress shape ' + id);
  let seed = 0;
  for (const ch of id) seed = (seed * 31 + ch.codePointAt(0)) | 0;
  const R = mulberry32(seed ^ 0x5EED);
  const N = n != null ? n : sh.n;
  let { ev, people, keepOrder } = sh.build(R, N, sh.fmt);
  let lone = null;
  if (sh.lonely) {
    const lang = FORMATS[sh.fmt].lang;
    const text = lang === 'zh' ? '明天吃火锅吗 see you tomorrow' : 'see you tomorrow 明天吃火锅吗';
    const r = lonely(ev, '2022-06-15', people[0], text);
    ev = r.ev; lone = r.lonely;
  }
  if (!keepOrder) ev.sort((a, b) => a.t - b.t);
  // A marker is a failure only where the chat never says it as speech (the html
  // chat types "<img …>", so "img" is a word there).
  const NOT_SPEECH = new Set([...Object.values(MEDIA).flatMap(m => Object.values(m).filter(x => typeof x === 'string')),
    NOTICE.en.missed, NOTICE.en.call, NOTICE.zh.missed, NOTICE.zh.call]);
  const spoken = new Set();
  for (const e of ev) {
    if (e.who == null || NOT_SPEECH.has(e.body) || /<attached:|\(file attached\)|\(文件附件\)|<附件/.test(e.body)) continue;
    for (const t of e.body.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u)) if (t) spoken.add(t);
  }
  const meta = {
    people, lonely: lone,
    whole: WHOLE_ZH.filter(w => w.length >= 3),
    mustNot: [...MARKERS, ...URL_PARTS, ...UNITS].filter(w => !spoken.has(w) || URL_PARTS.includes(w) || UNITS.includes(w)),
    html: id === 'html',
  };
  return { id, fmt: sh.fmt, events: ev, text: render(ev, sh.fmt), meta, messages: ev.length };
}

/* ---- CLI ---------------------------------------------------------------- */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const arg = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  if (a.includes('--list')) {
    for (const s of STRESS_SHAPES) console.log(`${s.id.padEnd(20)} ${s.fmt.padEnd(11)} ${String(s.n).padStart(7)}${s.big ? '  (big)' : ''}${s.full ? '  (--full)' : ''}`);
  } else if (arg('--out')) {
    const out = arg('--out'), only = arg('--id'), n = arg('--n') ? Number(arg('--n')) : undefined;
    fs.mkdirSync(out, { recursive: true });
    for (const s of STRESS_SHAPES) {
      if (only && s.id !== only) continue;
      if (!only && s.full) continue;
      const c = buildShape(s.id, { n });
      fs.writeFileSync(path.join(out, `${s.id}.txt`), c.text, 'utf8');
      console.log(`${s.id}: ${c.messages} lines`);
    }
  } else {
    console.log('node tests/gen-stress-chats.mjs --list | --out DIR [--id ID] [--n N]');
  }
}
