#!/usr/bin/env node
/* ============================================================
   Synthetic gold-standard chat generator for MemCore (Phase 0).

   Generates deterministic bilingual (EN + ZH) WhatsApp chat exports with
   exact, known ground truth to measure every metric in GEMINI_MEMORY_ENGINE §6:
     - primary gold chat (70% ZH / 30% EN, ~2.5 years, ~5,500 messages):
         • 8 ZH + 8 EN planted signature phrases & nicknames (~45-55x across months)
         • 10 ZH + 10 EN generic everyday phrases at HIGHER rates (~60-90x across months
           — directly tests L4 background model!)
         • compositional everyday filler (varied natural sentences, not copy-pasted strings)
         • expressions/junk (laughs, cries, fillers, single letters, repeats, smash)
         • 10 spelling/variant groups (tmr/tmrw/tomorrow, ltr/later, sooo/so,
           definately/definitely, cats/cat, 謝謝/谢谢, 週末/周末, walau/wah lau,
           tapau/dabao, 冇问题/没问题)
         • Singlish particles (lah/leh/lor) & Cantonese (唔该晒, 冇问题)
         • intra-clause code-switching ("今天好 tired lah", "我们 makan 先")
         • 4 planted topic chapters with exact boundary dates (volume-constant
           topic shifts + volume shift)
         • emoji-tagged warm/funny/sad messages for evaluating L3 emotion probe
     - ratio chats at 90/10, 70/30, 50/50, 25/75 with rich Zipfian vocabularies
       and recurring phrases in both languages.

   Strictly synthetic — zero personal data. Deterministic seeded PRNG.
   ============================================================ */

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad2 = n => String(n).padStart(2, '0');
function fmtLine(d, sender, text) {
  return `[${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}] ${sender}: ${text}`;
}
function dayNoOf(y, mo, da) {
  return Math.round(Date.UTC(y, mo - 1, da) / 86400000);
}

export const GOLD_TRUTH = {
  sigZh: [
    '老地方见',
    '楼下猫咖',
    '凌晨改代码',
    '周末去爬山',
    '红糖姜茶',
    '秘密基地',
    '晚安胖胖',
    '天台吹风',
  ],
  sigEn: [
    'old library',
    'midnight ramen',
    'balcony cactus',
    'blue notebook',
    'sunday pancakes',
    'rooftop breeze',
    'vinyl shelf',
    'coffee thermos',
  ],
  genericZh: [
    '等一下',
    '什么意思',
    '真的假的',
    '不好意思',
    '没关系',
    '你在干嘛',
    '先这样吧',
    '好久不见',
    '明天再说',
    '吃饭了吗',
  ],
  genericEn: [
    'on my way',
    'see you',
    'good morning',
    'sounds good',
    'let me know',
    'how are you',
    'makes sense',
    'no worries',
    'right now',
    'by the way',
  ],
  junkPatterns: [
    /^[呜嗚哭呃额嗯哦噢喔啊哈呵嘻嘿唉哎]+$/u,
    /^(?:ha|he|hi|ho|hu|xi){2,}h?$/i,
    /^(?:lol+|lmao+|lmfao+|rofl+|xd+|xswl|qaq|qwq|t+_?t+|5{3,}|23{3,}|hhh+)$/i,
    /^t\s+t$/i,
    /^asdfghjkl$/i,
    /^blablabla$/i,
    /^(?:bye\s+bye|wait\s+wait)$/i,
  ],
  variantGroups: [
    { canonical: 'tomorrow', forms: ['tomorrow', 'tmr', 'tmrw'] },
    { canonical: 'later', forms: ['later', 'ltr'] },
    { canonical: 'definitely', forms: ['definitely', 'definately'] },
    { canonical: 'cat', forms: ['cat', 'cats'] },
    { canonical: 'so', forms: ['so', 'soooo', 'sooo'] },
    { canonical: '谢谢', forms: ['谢谢', '謝謝'] },
    { canonical: '周末', forms: ['周末', '週末'] },
    { canonical: 'walau', forms: ['walau', 'wah lau'] },
    { canonical: 'tapau', forms: ['tapau', 'dabao'] },
    { canonical: '没问题', forms: ['没问题', '冇问题'] },
  ],
  chapterBoundaries: ['2023-08-15', '2024-04-01', '2024-11-15'],
  chapters: [
    { from: '2023-01-01', to: '2023-08-14', label: 'campus', en: ['thesis', 'lecture', 'campus', 'seminar', 'exam', 'professor', 'lab'], zh: ['论文', '自习室', '考试', '导师', '实验室', '课题', '答辩'] },
    { from: '2023-08-15', to: '2024-03-31', label: 'tokyo', en: ['shibuya', 'matcha', 'shinkansen', 'kyoto', 'onsen', 'izakaya', 'passport'], zh: ['涩谷', '抹茶', '新干线', '温泉', '拉面店', '京都', '机票'] },
    { from: '2024-04-01', to: '2024-11-14', label: 'apartment', en: ['curtain', 'bookshelf', 'balcony', 'repaint', 'cushion', 'furniture', 'flooring'], zh: ['装修', '沙发', '窗帘', '书架', '阳台', '地板', '油漆'] },
    { from: '2024-11-15', to: '2025-06-30', label: 'marathon', en: ['marathon', 'guitar', 'acoustic', 'running', 'stretching', 'tempo', 'chord'], zh: ['马拉松', '吉他', '和弦', '夜跑', '配速', '练琴', '跑鞋'] },
  ],
};

export function generatePrimaryGold(seed = 20261204) {
  const rnd = mulberry32(seed);
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const A = 'Mei Ling', B = 'Alex Tan';
  const rows = [];
  const push = (d, who, text) => rows.push({ d, who, text });

  const startDay = dayNoOf(2023, 1, 1);
  const endDay = dayNoOf(2025, 6, 30);
  const chBounds = [
    dayNoOf(2023, 8, 15),
    dayNoOf(2024, 4, 1),
    dayNoOf(2024, 11, 15),
  ];
  const chapterOf = dn => (dn < chBounds[0] ? 0 : dn < chBounds[1] ? 1 : dn < chBounds[2] ? 2 : 3);

  // Compositional natural everyday filler (hundreds of non-repeating combinations)
  const ZH_T = ['今天', '刚才', '下午', '晚上', '早上', '刚刚', '中午', '昨天', '明天', '这周'];
  const ZH_V = ['去了', '买了', '看到', '吃了', '换了', '找了', '带了', '忘了', '洗了', '整理'];
  const ZH_O = ['苹果', '吐司', '牛奶', '雨伞', '耳机', '地铁', '公园', '超市', '快递', '手机', '水杯', '外套', '书包', '水果', '豆浆', '面包'];
  const zhMisc = () => `${pick(ZH_T)}${pick(ZH_V)}${pick(ZH_O)}`;

  const EN_T = ['today', 'earlier', 'tonight', 'lately', 'finally', 'almost', 'quickly', 'slowly'];
  const EN_V = ['bought', 'checked', 'packed', 'washed', 'brought', 'skipped', 'missed', 'found', 'grabbed', 'finished'];
  const EN_O = ['groceries', 'umbrella', 'charger', 'jacket', 'oranges', 'train', 'parcel', 'dinner', 'lunch', 'bottle', 'tickets', 'folder', 'headphones', 'bread'];
  const enMisc = () => `${pick(EN_V)} the ${pick(EN_O)} ${pick(EN_T)}`;

  const ZH_CH_T = ['今天', '昨晚', '这周', '刚刚', '下午', '晚上', '早上', '刚才', '前天', '最近'];
  const ZH_CH_V1 = ['聊了', '看了', '查了', '记了', '问了', '整理', '准备', '研究', '复习', '琢磨'];
  const ZH_CH_C = ['，还', '，又', '，再', '，也', '，待会', '，回头', '，晚点', '，明天'];
  const ZH_CH_V2 = ['看看', '聊聊', '想想', '问问', '记下', '核对', '跟进', '安排'];
  const zhChFrame = (a, b) => `${pick(ZH_CH_T)}${pick(ZH_CH_V1)}${a}${pick(ZH_CH_C)}${pick(ZH_CH_V2)}${b}`;
  const EN_CH_FRAMES = [
    (a, b) => `checked ${a} and ${b}`,
    (a, b) => `booked ${a} before ${b}`,
    (a, b) => `reading ${a} with ${b}`,
    (a, b) => `planned ${a} then ${b}`,
    (a, b) => `updated ${a} plus ${b}`,
    (a, b) => `finished ${a} after ${b}`,
  ];
  const JUNK_MSGS = [
    '呜呜呜呜', '哈哈哈哈哈', '哈哈哈', 'hahaha', 'hehehe', '5555', 't t',
    '呃呃', '呃呃呃', 'asdfghjkl', 'lol', 'lmao', 'QAQ', 'TT', 'blablabla',
    'bye bye', 'wait wait',
  ];
  const CODE_SWITCH = [
    '今天好 tired lah',
    '我们 makan 先',
    '刚才开会超 busy leh',
    '帮我 tapau 一份晚饭 lor',
    'dabao 回去吃吧',
    'walau 今天好热',
    'wah lau 这么晚了',
    '唔该晒你帮我拿快递',
    '冇问题交给我',
    '没问题交给我',
  ];
  const EMO_WARM = [
    '谢谢你一直陪着我 ❤️', '晚安胖胖想你了 🥰', '今天好开心谢谢照顾 ❤️',
    'so grateful for you tonight ❤️', 'sunday pancakes made my week 🥰',
  ];
  const EMO_LAUGH = [
    '笑死我了这只猫 😂', '刚刚差点摔倒太蠢了 🤣', 'that story was hilarious 😂',
    'midnight ramen adventure was wild 🤣',
  ];
  const EMO_SAD = [
    '今天加班到崩溃好难过 😢', '雨下得好大心情低落 😭', 'missed the last train again 😢',
    'feeling exhausted and down today 😭',
  ];
  const VARIANT_SENTS = [
    'see you tomorrow at seven', 'see you tmr at seven', 'see you tmrw at seven',
    'meeting tomorrow morning', 'meeting tmr morning', 'meeting tmrw morning',
    'check tomorrow schedule', 'check tmr schedule', 'check tmrw schedule',
    'call you later tonight', 'call you ltr tonight',
    'talk to you later', 'talk to you ltr',
    'definitely going this weekend', 'definately going this weekend',
    'definitely bringing snacks', 'definately bringing snacks',
    'feeding the stray cat downstairs', 'feeding the stray cats downstairs',
    'saw a tiny cat near the bench', 'saw two tiny cats near the bench',
    'so tired after walking', 'sooo tired after walking', 'soooo tired after walking',
    '谢谢你的红糖姜茶', '謝謝你的红糖姜茶',
    '周末去爬山记得带水', '週末去爬山记得带水',
  ];
  const ZH_SIG_CTX = ['今晚', '明天', '周末', '刚才', '下周', '回头', '记得', '打算', '咱们', '一起'];
  const EN_SIG_CTX = ['visited', 'remember', 'brought', 'missed', 'enjoyed', 'spotted', 'kept', 'found', 'loved', 'checked'];

  for (let dn = startDay; dn <= endDay; dn++) {
    const dt = new Date(dn * 86400000);
    const y = dt.getUTCFullYear(), mo = dt.getUTCMonth() + 1, da = dt.getUTCDate();
    const chIdx = chapterOf(dn);
    const ch = GOLD_TRUTH.chapters[chIdx];
    const mkTime = (h, mi) => new Date(y, mo - 1, da, h, mi, Math.floor(rnd() * 60));

    // Chapter topic messages (steady volume across ch 0, 1, 2; +2/day in ch 3)
    const zhW1 = pick(ch.zh), zhW2 = pick(ch.zh.filter(x => x !== zhW1));
    const enW1 = pick(ch.en), enW2 = pick(ch.en.filter(x => x !== enW1));
    push(mkTime(9, 10), rnd() < 0.5 ? A : B, zhChFrame(zhW1, zhW2));
    push(mkTime(12, 20), rnd() < 0.5 ? A : B, zhChFrame(zhW2, pick(ch.zh)));
    push(mkTime(15, 30), rnd() < 0.5 ? A : B, pick(EN_CH_FRAMES)(enW1, enW2));
    if (chIdx === 3) {
      push(mkTime(16, 40), A, zhChFrame(pick(ch.zh), pick(ch.zh)));
      push(mkTime(17, 45), B, pick(EN_CH_FRAMES)(pick(ch.en), pick(ch.en)));
    }

    // Generic everyday phrases at high conversational frequency (~60-90x each across 2.5 years!)
    push(mkTime(11, 5), rnd() < 0.5 ? A : B, `${pick(GOLD_TRUTH.genericZh)}，${zhMisc()}`);
    if (dn % 2 === 0) {
      push(mkTime(14, 15), rnd() < 0.5 ? A : B, `${pick(GOLD_TRUTH.genericEn)}, ${enMisc()}`);
    }

    // Planted signature phrases (~55-65x ZH, ~45-55x EN across 25+ months)
    {
      const idxZh = Math.floor(dn / 2) % GOLD_TRUTH.sigZh.length;
      if (dn % 2 === 0) {
        const phrase = GOLD_TRUTH.sigZh[idxZh];
        const who = phrase === '凌晨改代码' ? B : phrase === '周末去爬山' ? A : (rnd() < 0.5 ? A : B);
        push(mkTime(19, 10), who, phrase === '晚安胖胖' ? `${pick(ZH_SIG_CTX)}早点睡，晚安胖胖` : `${pick(ZH_SIG_CTX)}${phrase}，${zhMisc()}`);
      }
      const idxEn = Math.floor(dn / 2) % GOLD_TRUTH.sigEn.length;
      if (dn % 2 === 1) {
        const phrase = GOLD_TRUTH.sigEn[idxEn];
        const who = phrase === 'old library' || phrase === 'coffee thermos' ? A
          : phrase === 'balcony cactus' || phrase === 'vinyl shelf' ? B
          : (rnd() < 0.5 ? A : B);
        push(mkTime(20, 25), who, `${pick(EN_SIG_CTX)} the ${phrase}, ${enMisc()}`);
      }
    }
    if (y === 2024 && dn % 6 === 0) {
      push(mkTime(21, 5), A, '今年冬天多喝红糖姜茶');
      push(mkTime(21, 15), B, 'saved a page in blue notebook');
    }

    // Coined nickname 阿胖 in varied contexts
    if (dn % 6 === 0) {
      const frames = ['阿胖到了吗', '问问阿胖怎么说', '阿胖今天开心吗', '给阿胖留了一块蛋糕', '阿胖记得带伞'];
      push(mkTime(18, 40), A, pick(frames));
    }

    // Expressions / junk (repeated heavily to stress-test 0-junk guarantee)
    if (dn % 3 === 0) {
      push(mkTime(21, 30), rnd() < 0.5 ? A : B, pick(JUNK_MSGS));
    }

    // Spelling variants & code-switching
    if (dn % 4 === 1) push(mkTime(17, 10), rnd() < 0.5 ? A : B, pick(VARIANT_SENTS));
    if (dn % 6 === 2) push(mkTime(13, 45), rnd() < 0.5 ? A : B, pick(CODE_SWITCH));

    // Emoji emotion messages
    if (dn % 8 === 0) push(mkTime(22, 10), A, pick(EMO_WARM));
    else if (dn % 8 === 3) push(mkTime(22, 10), B, pick(EMO_LAUGH));
    else if (dn % 8 === 6) push(mkTime(22, 10), A, pick(EMO_SAD));
  }

  rows.sort((x, y) => x.d - y.d);
  const text = rows.map(r => fmtLine(r.d, r.who, r.text)).join('\n') + '\n';
  return {
    name: 'gold-primary-70-30',
    text,
    messageCount: rows.length,
    truth: GOLD_TRUTH,
  };
}

const ZH_VOCAB = [
  '老地方', '猫咖', '爬山', '姜茶', '基地', '天台', '代码', '烤串', '散步', '热干面',
  '蛋糕', '电影院', '书店', '拿铁', '博物馆', '火锅', '奶茶', '寿司', '公园', '地铁',
  '冰箱', '阳台', '沙发', '窗帘', '书架', '吉他', '跑步', '温泉', '抹茶', '拉面',
  '旅行', '机票', '行李', '相机', '日落', '海边', '咖啡', '面包', '早餐', '晚餐',
  '加班', '会议', '报告', '项目', '键盘', '耳机', '雨伞', '快递', '水果', '西瓜',
  '草莓', '芒果', '葡萄', '柠檬', '蜂蜜', '饺子', '包子', '烧烤', '煎饼', '豆浆',
];
const EN_VOCAB = [
  'library', 'ramen', 'cactus', 'notebook', 'pancakes', 'breeze', 'vinyl', 'thermos', 'bakery', 'festival',
  'ferry', 'garden', 'ceramic', 'desk', 'sunset', 'coffee', 'espresso', 'guitar', 'marathon', 'curtain',
  'balcony', 'bookshelf', 'cushion', 'passport', 'matcha', 'shibuya', 'kyoto', 'onsen', 'podcast', 'umbrella',
  'subway', 'airport', 'luggage', 'camera', 'seaside', 'sandwich', 'noodles', 'dumpling', 'avocado', 'blueberry',
  'project', 'meeting', 'deadline', 'keyboard', 'headset', 'charger', 'parcel', 'lantern', 'museum', 'gallery',
  'concert', 'bicycle', 'jogging', 'stadium', 'blanket', 'pillow', 'teacup', 'candle', 'orchard', 'harbor',
];
const ZH_PHRASES_RATIO = [
  '老地方见', '楼下猫咖', '周末去爬山', '红糖姜茶', '秘密基地', '天台吹风',
  '凌晨改代码', '夜市烤串', '河边散步', '桂花拿铁', '草莓蛋糕', '书店二楼',
];
const EN_PHRASES_RATIO = [
  'old library', 'midnight ramen', 'balcony cactus', 'blue notebook', 'sunday pancakes', 'rooftop breeze',
  'vinyl shelf', 'coffee thermos', 'corner bakery', 'jazz festival', 'harbor ferry', 'sunset trail',
];

export function generateRatioGold(zhPct, enPct, seed = 1000) {
  const rnd = mulberry32(seed + zhPct * 31 + enPct);
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const zipfPick = arr => {
    const u = rnd();
    const idx = Math.min(arr.length - 1, Math.floor(Math.pow(u, 1.35) * arr.length));
    return arr[idx];
  };
  const A = 'Mei Ling', B = 'Alex Tan';
  const rows = [];
  const totalMsgs = 2400;
  const startDay = dayNoOf(2024, 1, 1);

  for (let i = 0; i < totalMsgs; i++) {
    const dn = startDay + Math.floor(i * 420 / totalMsgs);
    const dt = new Date(dn * 86400000);
    const d = new Date(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate(), 9 + (i % 12), (i * 7) % 60, i % 60);
    const isZh = (i % 100) < zhPct;
    const who = i % 2 === 0 ? A : B;
    if (isZh) {
      if (i % 4 === 0) rows.push({ d, who, text: `${pick(['今晚', '明天', '周末', '刚才'])}${pick(ZH_PHRASES_RATIO)}，带${zipfPick(ZH_VOCAB)}` });
      else rows.push({ d, who, text: `${pick(['记得', '买了', '看到', '喜欢'])}${zipfPick(ZH_VOCAB)}还有${zipfPick(ZH_VOCAB)}` });
    } else {
      if (i % 4 === 0) rows.push({ d, who, text: `${pick(['visited', 'loved', 'found', 'remember'])} ${pick(EN_PHRASES_RATIO)} with ${zipfPick(EN_VOCAB)}` });
      else rows.push({ d, who, text: `${pick(['bring', 'check', 'grab', 'keep'])} ${zipfPick(EN_VOCAB)} near ${zipfPick(EN_VOCAB)}` });
    }
  }
  rows.sort((x, y) => x.d - y.d);
  return {
    name: `gold-ratio-${zhPct}-${enPct}`,
    zhPct,
    enPct,
    text: rows.map(r => fmtLine(r.d, r.who, r.text)).join('\n') + '\n',
    messageCount: rows.length,
  };
}

/* ---- Held-out everyday phrases (2026-12-12 review) ----
   The primary chat's generic phrases are all in the hand-written phrase list
   of tools/prior/embed.mjs, so M3 could not show whether the engine knows
   everyday language or only that list. These ten + ten are in no list; they
   replace the listed ones one for one (same rates, same places). */
export const HELD_OUT = {
  genericZh: ['你到哪了', '刚睡醒', '今天好冷', '外面下雨了', '我先洗澡', '晚点打给你', '我先走了', '你吃饭没', '刚开完会', '路上小心'],
  genericEn: ['just woke up', 'on the bus', 'almost home', 'whats up', 'be there soon', 'call me later', 'still at work', 'just landed', 'all done', 'any news'],
};
export function generateHeldOutGold(seed = 20261204) {
  const g = generatePrimaryGold(seed);
  let s = g.text;
  GOLD_TRUTH.genericZh.forEach((p, i) => { s = s.split(p).join(HELD_OUT.genericZh[i]); });
  GOLD_TRUTH.genericEn.forEach((p, i) => { s = s.split(': ' + p + ', ').join(': ' + HELD_OUT.genericEn[i] + ', '); });
  return { name: 'gold-held-out', text: s, messageCount: g.messageCount, truth: GOLD_TRUTH, heldOut: HELD_OUT };
}

/* Another chat of the same person (Mei Ling) with someone else: the held-out
   everyday phrases at everyday rates, other filler, none of the signatures.
   Kept on the device, it is the background "your other chats" (R4). */
export function generateOtherChat(seed = 77) {
  const rnd = mulberry32(seed);
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const A = 'Mei Ling', B = 'Jun Hao';
  const rows = [];
  const ZH_O = ['作业', '电脑', '桌子', '鞋子', '台灯', '花盆', '杯子', '钥匙', '车票', '围巾', '帽子', '袜子'];
  const ZH_V = ['找到', '修好', '放好', '收好', '洗好', '借到'];
  const EN_O = ['desk', 'lamp', 'socks', 'keys', 'scarf', 'printer', 'stapler', 'mug', 'laptop', 'notes'];
  const EN_V = ['fixed', 'moved', 'cleaned', 'returned', 'borrowed', 'found'];
  for (let dn = dayNoOf(2024, 1, 1); dn <= dayNoOf(2024, 12, 31); dn++) {
    const dt = new Date(dn * 86400000);
    const y = dt.getUTCFullYear(), mo = dt.getUTCMonth() + 1, da = dt.getUTCDate();
    const at = (h, mi) => new Date(y, mo - 1, da, h, mi, Math.floor(rnd() * 60));
    rows.push({ d: at(8, 30), who: rnd() < 0.5 ? A : B, text: `${pick(HELD_OUT.genericZh)}，${pick(ZH_V)}${pick(ZH_O)}了` });
    rows.push({ d: at(12, 10), who: rnd() < 0.5 ? A : B, text: `${pick(ZH_V)}${pick(ZH_O)}没有` });
    if (dn % 2 === 0) rows.push({ d: at(18, 40), who: rnd() < 0.5 ? A : B, text: `${pick(HELD_OUT.genericEn)}, ${pick(EN_V)} the ${pick(EN_O)}` });
    rows.push({ d: at(21, 5), who: rnd() < 0.5 ? A : B, text: `${pick(HELD_OUT.genericZh)}` });
  }
  rows.sort((x, y) => x.d - y.d);
  return { name: 'other-chat', text: rows.map(r => fmtLine(r.d, r.who, r.text)).join('\n') + '\n', messageCount: rows.length };
}

/* Twenty-five years: the primary chat ten times over, each copy 30 months
   later (its four topic chapters each time: 39 planted topic shifts). */
export function generateLongGold(copies = 10, seed = 20261204) {
  const lines = generatePrimaryGold(seed).text.trim().split('\n');
  const out = [];
  const iso = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
  const shift = (y, m, c) => { const mm = m - 1 + c * 30; return [y + Math.floor(mm / 12), (mm % 12) + 1]; };
  for (let c = 0; c < copies; c++) {
    for (const ln of lines) {
      out.push(ln.replace(/^\[(\d+)\/(\d+)\/(\d{4}),/, (m, da, mo, y) => {
        const [yy, mm] = shift(+y, +mo, c);
        return `[${Math.min(+da, 28)}/${mm}/${yy},`;
      }));
    }
  }
  const bounds = [];
  for (let c = 0; c < copies; c++) {
    if (c > 0) { const [y, m] = shift(2023, 1, c); bounds.push(iso(y, m, 1)); }
    for (const b of GOLD_TRUTH.chapterBoundaries) {
      const [y0, m0, d0] = b.split('-').map(Number);
      const [y, m] = shift(y0, m0, c);
      bounds.push(iso(y, m, d0));
    }
  }
  return { name: 'gold-25-years', text: out.join('\n') + '\n', messageCount: out.length, bounds };
}

/* ---- "What you say most" with a known answer (2026-12-14) ----
   Lai: one list, Chinese and English together, strictly by how many messages
   say each word, like the app Lai used before. Every message is put together
   from known pieces, so the right list is exactly known: content words of
   2–4 characters (with coinages no dictionary holds: 阿胖, 夜跑, 配速, 小土豆,
   晚安胖胖), English words in several forms (finished / finish / finishing),
   grammar words, single characters and particles, laughs and numbers in
   between. The truth is each content word's number of messages (all, and per
   person); English forms count as one word shown in its most common form. */
export const WORD_TRUTH_VOCAB = [
  // order = intended rank; weights fall off like a Zipf law, languages mixed
  '吃饭', 'dinner', '周末', 'coffee', '马拉松', '#finish', '红糖姜茶', '#cat', '下班', 'movie',
  '晚安胖胖', '#meeting', '阿胖', 'weekend', '拉面店', '#cook', '电影', 'train', '好久不见', 'office',
  '咖啡', 'ramen', '新干线', 'tired', '外卖', 'lunch', '不好意思', '夜跑', '加班', 'umbrella',
  '逛街', 'bakery', '宝宝', 'laptop', '地铁', '火锅', '奶茶店', '小土豆', '配速', '睡觉',
];
const WORD_TRUTH_FAMILIES = {
  '#finish': [['finished', 0.5], ['finish', 0.3], ['finishing', 0.2]],
  '#cat': [['cat', 0.6], ['cats', 0.4]],
  '#meeting': [['meeting', 0.7], ['meetings', 0.3]],
  '#cook': [['cooking', 0.45], ['cooked', 0.35], ['cook', 0.2]],
};
export const WORD_TRUTH_GRAMMAR = {
  zh: ['我们', '你们', '这个', '那个', '什么', '自己', '但是', '而且', '一个', '可以', '因为', '所以', '就是', '还是'],
  en: ['the', 'and', 'you', 'we', 'it', 'is', 'to', 'that', 'this', 'was', 'are', 'have', 'will', 'can', 'just', 'so', 'of', 'for', 'with'],
  chars: ['去', '看', '吃', '想', '说', '了', '的', '吗', '呢', '吧', '啊'],
  laughs: ['哈哈哈', '哈哈', 'haha', 'hahaha', 'lol'],
  numbers: ['3点', '10 km', '2024'],
};
export function generateWordTruth(seed = 4242, total = 3000) {
  const rnd = mulberry32(seed);
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const A = 'Mei Ling', B = 'Alex Tan';
  const isHan = s => /\p{Script=Han}/u.test(s);
  const V = WORD_TRUTH_VOCAB;
  const wts = V.map((_, i) => 1 / Math.pow(i + 3, 0.9));
  const wSum = wts.reduce((s, x) => s + x, 0);
  const draw = () => {
    let u = rnd() * wSum;
    for (let i = 0; i < V.length; i++) { u -= wts[i]; if (u <= 0) return V[i]; }
    return V[V.length - 1];
  };
  const surface = key => {
    const fam = WORD_TRUTH_FAMILIES[key];
    if (!fam) return key;
    let u = rnd();
    for (const [f, p] of fam) { u -= p; if (u <= 0) return f; }
    return fam[fam.length - 1][0];
  };
  const G = WORD_TRUTH_GRAMMAR;
  const VERB = ['去', '看', '吃', '想', '说'];
  const END = ['了', '的', '吗', '呢', '吧', '啊'];
  const rows = [];
  const startDay = dayNoOf(2024, 1, 1);
  for (let i = 0; i < total; i++) {
    const dn = startDay + Math.floor(i * 700 / total);
    const dt = new Date(dn * 86400000);
    const d = new Date(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate(), 8 + (i % 14), (i * 7) % 60, i % 60);
    // 阿胖 is mostly Alex's word, 宝宝 mostly Mei Ling's: per-person lists differ
    const keys = [draw()];
    if (rnd() < 0.5) { const k2 = draw(); if (k2 !== keys[0]) keys.push(k2); }
    let who = rnd() < 0.5 ? A : B;
    if (keys.includes('阿胖')) who = rnd() < 0.85 ? B : A;
    if (keys.includes('宝宝')) who = rnd() < 0.85 ? A : B;
    const zhFrame = isHan(keys[0]) || (keys[0][0] !== '#' && rnd() < 0.15);
    const parts = [];   // [text, isHan]
    for (let j = 0; j < keys.length; j++) {
      const s = surface(keys[j]);
      if (zhFrame) {
        if (rnd() < 0.55) parts.push([pick(G.zh), true]);
        if (rnd() < 0.45) parts.push([pick(VERB), true]);
        parts.push([s, isHan(s)]);
        if (rnd() < 0.4) parts.push([pick(END), true]);
      } else {
        if (rnd() < 0.7) parts.push([pick(G.en), false]);
        parts.push([s, isHan(s)]);
        if (rnd() < 0.6) parts.push([pick(G.en), false]);
      }
    }
    if (rnd() < 0.08) parts.push([pick(G.laughs), isHan(G.laughs[0])]);
    if (rnd() < 0.05) parts.push([pick(G.numbers), false]);
    // Han next to Han is written together; anything Latin gets spaces
    let text = '';
    for (let j = 0; j < parts.length; j++) {
      const [p, h] = parts[j];
      if (j > 0 && !(h && parts[j - 1][1])) text += ' ';
      text += p;
    }
    rows.push({ d, who, text, keys });
  }
  // the truth: messages per content word (a family counts once per message)
  const all = {}, by = { [A]: {}, [B]: {} }, formN = {};
  for (const r of rows) {
    for (const k of new Set(r.keys)) {
      all[k] = (all[k] || 0) + 1;
      by[r.who][k] = (by[r.who][k] || 0) + 1;
    }
  }
  for (const r of rows) for (const m of r.text.toLowerCase().match(/[a-z]+/g) || []) formN[m] = (formN[m] || 0) + 1;
  const families = {};
  for (const [key, fam] of Object.entries(WORD_TRUTH_FAMILIES)) {
    const forms = fam.map(f => f[0]);
    const display = forms.slice().sort((x, y) => (formN[y] || 0) - (formN[x] || 0))[0];
    families[key] = { forms, display };
  }
  const shown = k => (families[k] ? families[k].display : k);
  const rank = obj => Object.entries(obj).map(([k, n]) => ({ key: k, word: shown(k), n })).sort((x, y) => y.n - x.n);
  // fragments: every 2–3-character piece of a Chinese content word that is not itself one
  const fragments = new Set();
  for (const w of V) {
    if (!isHan(w)) continue;
    for (let a = 0; a < w.length; a++) for (let b = a + 2; b <= w.length; b++) {
      const s = w.slice(a, b);
      if (s !== w && !V.includes(s)) fragments.add(s);
    }
  }
  rows.sort((x, y) => x.d - y.d);
  return {
    name: 'word-truth',
    text: rows.map(r => fmtLine(r.d, r.who, r.text)).join('\n') + '\n',
    messageCount: rows.length,
    people: [A, B],
    truth: { all: rank(all), by: { [A]: rank(by[A]), [B]: rank(by[B]) }, families, fragments: [...fragments] },
  };
}

/* ---- The 31-sentence chat Lai was shown (2026-12-15) ----
   Lai: "谢谢 is said together, so however complex the sentence, it is the word
   said most — 谢谢了 is 谢谢 + 了, 谢谢你们 is 谢谢 + 你们." The same chat of
   31 everyday sentences, put together one to three at a time, that the plain
   count (every 2–4-character run) and the engine were compared on: the plain
   count lists 谢你 539 / 马拉 366 / 拉松 366; the engine of 2026-12-14 hid 27
   real words (觉得, 咖啡, 下班, 晚安 …) because they were mostly said inside the
   same sentence. Byte for byte the scratch demo (same seed, Park–Miller LCG,
   names, a message every 47 minutes from 1 Jan 2024 08:00).
   truth.words: each word's number of messages, exactly (every one of these
   words is written the same way in every message that has it, so a substring
   count is the message count); truth.mustNot: pieces (谢你, 马拉, 好久 …),
   pronoun + verb (我知道, 你要 …) and particle forms (谢谢了) that are not words;
   truth.whole: words that must stay whole; truth.eitherOk: runs the chat only
   ever says as one (早点睡觉, 记得喝水) — whole or in parts, both are right. */
export const TEMPLATE_CHAT_SENTENCES = [
  '谢谢', '谢谢你', '谢谢你们', '谢谢了', '谢谢大家', '好的谢谢', '太好了谢谢你帮我查一下',
  '胖胖今天吃饭了吗', '晚安胖胖', '胖胖你在干嘛', '明天再说吧', '我们周末去跑马拉松', '马拉松报名了吗',
  '好久不见啊', '今天下班好累', '我刚才在开会', '你吃饭了没有', '我觉得这个可以', '那我们明天见',
  '不好意思我刚看到', '哈哈哈哈', 'ok 我知道了', '我在路上了', '等一下我马上到', '你们几点到',
  '今天天气很好', '我去买咖啡你要吗', '记得喝水', '到家了吗', '早点睡觉', '红糖姜茶煮好了',
];
export function generateTemplateChat() {
  const S = TEMPLATE_CHAT_SENTENCES;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lines = [], msgs = [];
  for (let i = 0; i < 3000; i++) {
    const n = 1 + Math.floor(rnd() * 3), parts = [];
    for (let j = 0; j < n; j++) parts.push(S[Math.floor(rnd() * S.length)]);
    const d = new Date(2024, 0, 1, 8, 0, 0); d.setMinutes(d.getMinutes() + i * 47);
    const ts = `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}:00`;
    const body = parts.join('，');
    lines.push(`[${ts}] ${i % 2 ? 'Alex Tan' : 'Mei Lin'}: ${body}`);
    msgs.push(body);
  }
  const WORDS = ['谢谢', '胖胖', '马拉松', '今天', '明天', '吃饭', '觉得', '天气', '咖啡', '不好意思', '下班',
    '周末', '开会', '晚安', '刚才', '路上', '马上', '几点', '报名', '到家', '好久不见', '红糖姜茶', '知道',
    '看到', '没有', '再说', 'ok'];
  const words = WORDS.map(w => ({ key: w, n: msgs.filter(m => m.includes(w)).length })).sort((a, b) => b.n - a.n);
  return {
    name: 'template-31',
    text: lines.join('\n'),
    messageCount: lines.length,
    people: ['Mei Lin', 'Alex Tan'],
    truth: {
      words,
      mustNot: ['我知道', '我去', '你要', '你在', '我在', '我刚', '我觉得', '谢谢你', '谢谢了', '谢你', '马拉', '拉松',
        '了吗', '饭了', '吃饭了', '好久', '不见', '红糖', '姜茶', '糖姜'],
      whole: ['好久不见', '红糖姜茶', '不好意思', '马拉松'],
      eitherOk: ['早点睡觉', '早点', '睡觉', '记得喝水', '记得', '喝水', '谢谢大家', '好的', '好累', '很好', '太好',
        '等一下', '煮好', '干嘛'],
    },
  };
}

/* ---- What you say most on a chat that reads like a real one (2026-12-15) ----
   Two people, ~2 years, Chinese and English in one chat, every word in many
   different sentences (slot grammars, not fixed lines), with the cases a real
   chat brings: a pet phrase (晚安胖胖, though 晚安 is also said alone, so it
   is 晚安 + 胖胖 and both are counted in full), pronoun + verb (我知道, 你要,
   他说 → 我 + 知道 …), set words (好久不见, 不好意思, 没关系, 差不多),
   reduplications (问问, 看看, 想想, 试试, 宝宝, 胖胖), particles after words,
   the chat's own words (阿胖; 红糖姜茶, whose parts are never said apart),
   English inside a Chinese sentence (今天去 gym 了, 开 meeting, deadline 到了,
   好 tired), English forms (finished / finish / finishing), contractions
   (don't / dont — grammar), Coffee / coffee, emoji right after a word (谢谢🙏,
   ok👍), @mentions, links, numbers with units (5km, 3点) and laughs.
   Each clause carries the words it holds, so the truth is exact: a word's
   number of messages (a family once per message). Every non-grammar word the
   text holds is a word of the truth, except @mention names and link parts. */
export function generateNaturalWordChat(seed = 5150, total = 4000) {
  const rnd = mulberry32(seed);
  const wpick = list => {
    let s = 0;
    for (const x of list) s += x[1];
    let u = rnd() * s;
    for (const x of list) { u -= x[1]; if (u <= 0) return x[0]; }
    return list[list.length - 1][0];
  };
  const A = 'Mei Ling', B = 'Alex Tan';
  const TIME = [['今天', 6], ['明天', 5], ['周末', 3], ['晚上', 3], ['昨天', 2], ['早上', 2], ['下午', 2]];
  const VERB = [['吃饭', 6], ['下班', 5], ['加班', 3], ['开会', 3], ['睡觉', 3], ['出门', 2], ['洗澡', 1.5]];
  const NOUN = [['咖啡', 4], ['火锅', 3], ['奶茶', 3], ['电影', 3], ['外卖', 2], ['蛋糕', 1.5]];
  const PLACE = [['公司', 4], ['地铁', 3], ['超市', 2], ['医院', 1], ['楼下', 1.5]];
  const WHO = [['阿胖', 4], ['妈妈', 3], ['老板', 2]];
  const FIN = { finished: ['I just finished work', 'finished the report'], finish: ['will finish the report', 'can finish work'], finishing: ['still finishing the report', 'finishing work'] };
  const finWords = { 'I just finished work': ['work'], 'finished the report': ['report'], 'will finish the report': ['report'], 'can finish work': ['work'], 'still finishing the report': ['report'], 'finishing work': ['work'] };
  // a clause: () => [text, keys, isLatinInside]
  const T = () => wpick(TIME), V = () => wpick(VERB), N = () => wpick(NOUN), P = () => wpick(PLACE), W = () => wpick(WHO);
  const C = [
    // plain Chinese, words in many sentences
    [4, () => { const t = T(), v = V(); return [`${t}${v}了吗`, [t, v]]; }],
    [3, () => { const t = T(), v = V(); return [`我${t}要${v}`, [t, v]]; }],
    [2.5, () => { const t = T(), p = P(); return [`${t}去${p}`, [t, p]]; }],
    [2, () => { const v = V(); return [`在${v}呢`, [v]]; }],
    [1.5, () => { const v = V(); return [`${v}吧`, [v]]; }],
    [1.5, () => { const n = N(); return [`吃过${n}吗`, [n]]; }],
    [1.5, () => { const t = T(), n = N(); return [`${t}想喝${n}`, [t, n]]; }],
    // pronoun + verb: 我 + 去, 你 + 在, 我 + 知道 …
    [2, () => { const p = P(); return [`我去${p}了`, [p]]; }],
    [1.5, () => { if (rnd() < 0.5) return ['你在哪', []]; const p = P(); return [`你在${p}吗`, [p]]; }],
    [1.5, () => { const p = P(); return [`我在${p}`, [p]]; }],
    [2.5, () => ['我知道了', ['知道']]],
    [1.5, () => { const t = T(), v = V(); return [`你知道吗 ${t}${v}`, ['知道', t, v]]; }],
    [1, () => { const p = P(); return [`他知道${p}在哪`, ['知道', p]]; }],
    [2.5, () => { const n = N(); return [`我觉得${n}不错`, ['觉得', n, '不错']]; }],
    [1.5, () => ['你觉得呢', ['觉得']]],
    [1.5, () => { const t = T(); return [`他说${t}来`, [t]]; }],
    [2, () => { const n = N(); return [`你要${n}吗`, [n]]; }],
    // the pet phrase and its parts
    [5, () => ['晚安胖胖', ['晚安', '胖胖']]],
    [1.5, () => ['晚安', ['晚安']]],
    [1, () => ['晚安啦', ['晚安']]],
    [0.8, () => ['那我先睡了 晚安', ['晚安']]],
    [1.5, () => { const v = V(); return [`胖胖${v}了吗`, ['胖胖', v]]; }],
    [1, () => ['胖胖你在哪', ['胖胖']]],
    // set words
    [1.2, () => ['好久不见', ['好久不见']]],
    [0.8, () => ['真的好久不见了', ['好久不见']]],
    [0.8, () => { const t = T(); return [`好久不见啊 ${t}见`, ['好久不见', t]]; }],
    [1.2, () => ['不好意思啊', ['不好意思']]],
    [1, () => ['不好意思我迟到了', ['不好意思', '迟到']]],
    [0.8, () => { const t = T(), v = V(); return [`不好意思 ${t}要${v}`, ['不好意思', t, v]]; }],
    [1.2, () => ['没关系', ['没关系']]],
    [1, () => ['没关系的', ['没关系']]],
    [0.6, () => ['没关系啦', ['没关系']]],
    [1, () => ['差不多了', ['差不多']]],
    [1, () => { const t = T(); return [`${t}差不多3点到`, [t, '差不多']]; }],
    [0.6, () => { const n = N(); return [`${n}差不多`, [n, '差不多']]; }],
    // reduplications
    [2, () => { const w = W(); return [`我问问${w}`, ['问问', w]]; }],
    [1.5, () => { const n = N(); return [`看看${n}`, ['看看', n]]; }],
    [1.2, () => ['你看看这个', ['看看']]],
    [1, () => ['让我想想', ['想想']]],
    [1, () => ['我再想想', ['想想']]],
    [1, () => { const n = N(); return [`你试试${n}`, ['试试', n]]; }],
    [0.8, () => ['你试试这个', ['试试']]],
    [2, () => { const v = V(); return [`宝宝${v}了吗`, ['宝宝', v]]; }],
    [0.8, () => ['宝宝晚安', ['宝宝', '晚安']]],
    // the chat's own words
    [2, () => { const t = T(); return [`阿胖${t}来`, ['阿胖', t]]; }],
    [1.2, () => { const n = N(); return [`阿胖说${n}不错`, ['阿胖', n, '不错']]; }],
    [1.5, () => { const w = W(); return [`等着${w}`, [w]]; }],
    [1.2, () => { const t = T(); return [`${t}喝红糖姜茶`, [t, '红糖姜茶']]; }],
    [1, () => ['红糖姜茶好喝', ['红糖姜茶', '好喝']]],
    [0.8, () => ['要喝红糖姜茶吗', ['红糖姜茶']]],
    [0.8, () => ['给你煮红糖姜茶', ['红糖姜茶']]],
    // 谢谢, with whatever follows it
    [3, () => ['谢谢', ['谢谢']]],
    [2, () => ['谢谢你', ['谢谢']]],
    [1.5, () => ['谢谢了', ['谢谢']]],
    [1, () => ['谢谢啦', ['谢谢']]],
    [1.5, () => ['收到 谢谢', ['收到', '谢谢']]],
    [1.5, () => ['谢谢🙏', ['谢谢']]],
    [1, () => { const t = T(); return [`${t}再说`, [t, '再说']]; }],
    // English inside a Chinese sentence, and English sentences
    [2, () => { const t = T(); return [`${t}去 gym 了`, [t, 'gym']]; }],
    [1, () => ['gym tonight?', ['gym', 'tonight']]],
    [0.8, () => ['at the gym', ['gym']]],
    [2, () => { const t = T(); return [`${t}要开 meeting`, [t, '#meeting']]; }],
    [1, () => ['开完 meeting 再说', ['#meeting', '再说']]],
    [1, () => ['too many meetings', ['#meeting']]],
    [0.8, () => ['meeting is over', ['#meeting']]],
    [1.5, () => ['deadline 到了', ['deadline']]],
    [1, () => { const t = T(); return [`the deadline is ${t}`, ['deadline', t]]; }],
    [1.5, () => ['好 tired', ['tired']]],
    [1, () => ['so tired', ['tired']]],
    [0.8, () => ['tired 了', ['tired']]],
    [2.5, () => { const f = rnd() < 0.5 ? 'finished' : rnd() < 0.6 ? 'finish' : 'finishing'; const s = FIN[f][rnd() < 0.5 ? 0 : 1]; return [s, ['#finish', ...finWords[s]]]; }],
    [1.5, () => [`${rnd() < 0.4 ? 'Coffee' : 'coffee'} after lunch`, ['coffee', 'lunch']]],
    [1.2, () => [`${rnd() < 0.4 ? 'Coffee' : 'coffee'} or 奶茶`, ['coffee', '奶茶']]],
    [0.8, () => ['lunch?', ['lunch']]],
    [1.2, () => ['dinner tonight?', ['dinner', 'tonight']]],
    [0.8, () => ['dinner at 7', ['dinner']]],
    [1.2, () => ['movie tonight?', ['movie', 'tonight']]],
    [0.8, () => ['看 movie 吗', ['movie']]],
    [1, () => [`${rnd() < 0.5 ? "don't" : 'dont'} forget the umbrella`, ['forget', 'umbrella']]],
    [0.6, () => [`${rnd() < 0.5 ? "don't" : 'dont'} forget`, ['forget']]],
    [1.5, () => ['ok👍', ['ok']]],
    [1.2, () => ['ok 我知道了', ['ok', '知道']]],
    [1, () => ['ok see you', ['ok', 'see']]],
    [1, () => { const t = T(); return [`see you ${t}`, ['see', t]]; }],
    [0.8, () => ['see you this weekend', ['see', 'weekend']]],
    [0.8, () => ['this weekend?', ['weekend']]],
    [1, () => ['train is late', ['train', 'late']]],
    [0.8, () => ['on the train', ['train']]],
  ];
  const clause = () => {
    let s = 0;
    for (const c of C) s += c[0];
    let u = rnd() * s;
    for (const c of C) { u -= c[0]; if (u <= 0) return c[1](); }
    return C[C.length - 1][1]();
  };
  const LAUGH = ['哈哈哈', '哈哈', 'haha', 'lol'];
  const rows = [];
  const startDay = dayNoOf(2023, 3, 1);
  for (let i = 0; i < total; i++) {
    const dn = startDay + Math.floor(i * 730 / total);
    const dt = new Date(dn * 86400000);
    const d = new Date(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate(), 8 + (i % 14), (i * 7) % 60, i % 60);
    const k = rnd() < 0.6 ? 1 : 2;
    let text = '';
    const keys = new Set();
    for (let j = 0; j < k; j++) {
      const [t, ks] = clause();
      if (j) text += rnd() < 0.5 ? '，' : ' ';
      text += t;
      for (const x of ks) keys.add(x);
    }
    const r = rnd();
    if (r < 0.03) text += ' 跑了5km';
    else if (r < 0.06) text += ' 3点见';
    else if (r < 0.075) text += ' https://maps.example.org/place?id=88';
    else if (r < 0.09) text = (rnd() < 0.5 ? '@Alex Tan ' : '@Mei Ling ') + text;
    if (rnd() < 0.08) text += ' ' + LAUGH[Math.floor(rnd() * LAUGH.length)];
    let who = rnd() < 0.5 ? A : B;
    if (keys.has('阿胖')) who = rnd() < 0.85 ? B : A;
    if (keys.has('宝宝')) who = rnd() < 0.85 ? A : B;
    rows.push({ d, who, text, keys: [...keys] });
  }
  const all = {}, by = { [A]: {}, [B]: {} }, formN = {};
  for (const r of rows) {
    for (const k of r.keys) {
      all[k] = (all[k] || 0) + 1;
      by[r.who][k] = (by[r.who][k] || 0) + 1;
    }
    for (const m of r.text.toLowerCase().match(/[a-z]+/g) || []) formN[m] = (formN[m] || 0) + 1;
  }
  const FAM = { '#finish': ['finished', 'finish', 'finishing'], '#meeting': ['meeting', 'meetings'] };
  const families = {};
  for (const [key, forms] of Object.entries(FAM)) {
    families[key] = { forms, display: forms.slice().sort((x, y) => (formN[y] || 0) - (formN[x] || 0))[0] };
  }
  const shown = k => (families[k] ? families[k].display : k);
  const rank = obj => Object.entries(obj).map(([k, n]) => ({ key: k, word: shown(k), n })).sort((x, y) => y.n - x.n || (x.key < y.key ? -1 : 1));
  rows.sort((x, y) => x.d - y.d);
  return {
    name: 'natural-words',
    text: rows.map(r => fmtLine(r.d, r.who, r.text)).join('\n') + '\n',
    messageCount: rows.length,
    people: [A, B],
    truth: {
      all: rank(all), by: { [A]: rank(by[A]), [B]: rank(by[B]) }, families,
      mustNot: ['我知道', '你知道', '他知道', '我觉得', '你觉得', '你要', '我去', '你在', '我在', '他说', '我问问', '你看看',
        '你试试', '谢谢你', '谢谢了', '晚安胖胖', '好久', '不见', '不好', '意思', '关系', '差不', '不多', '红糖', '姜茶',
        '糖姜', '阿胖说', '胖胖你', 'https', 'example', 'org', 'maps', '5km', 'km', '3点', '点见', 'don', 'dont', "don't"],
      whole: ['好久不见', '不好意思', '没关系', '差不多', '问问', '看看', '想想', '试试', '宝宝', '胖胖', '红糖姜茶', '阿胖'],
      pet: { phrase: '晚安胖胖', parts: ['晚安', '胖胖'] },
    },
  };
}

/* ---- The planted chat (2026-12-15, verifier V1: "memories的engine是最重要的东西") ----
   A Chinese + English pair chat over three years and a five-person group chat where
   every planted item is known exactly: five chapters (four turning points), a Japan
   trip, a 77-day silence, one burst day, four pair phrases, one phrase per person, a
   one-week phrase, the first 我爱你 / love you, an anniversary and a birthday each year.
   addPlantedConcert() adds a second burst with no repeated sentence frame. The same
   construction as the verifier's generator, byte for byte (seeds 20221, 777, 99).
   Template frames (明天一起, 真的不错, still thinking) are the generator's, not findings. */
const plantedRng = seed => {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return { rnd, pick: a => a[Math.floor(rnd() * a.length)] };
};
const P_DAY = 86400000;
const pPad = n => String(n).padStart(2, '0');
const pTs = d => `[${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}, ${pPad(d.getHours())}:${pPad(d.getMinutes())}:${pPad(d.getSeconds())}]`;
const pIso = d => `${d.getFullYear()}-${pPad(d.getMonth() + 1)}-${pPad(d.getDate())}`;
const P_PRON = ['我', '你', '我们'];
const P_PART = ['了', '吗', '吧', '呢', '啊', ''];
const P_FILLER = ['好的', 'ok', '吃饭了吗', 'see you', '晚安', '到家了', '早上好', 'on my way', '好的好的', 'ok ok'];
function pZhClause(R, words) {
  const w = R.pick(words), p = R.pick(P_PRON), q = R.pick(P_PART);
  const forms = [
    () => [p, '今天', w, q], () => [w, '怎么样', '啊'], () => [p, '在', w], () => ['明天', '一起', w, '吧'],
    () => ['刚才', p, '说', w], () => [w, '和', R.pick(words)], () => ['那个', w, '真的', '不错'], () => [p, '想', w, q],
  ];
  return R.pick(forms)();
}
function pEnClause(R, words) {
  const w = R.pick(words);
  const forms = [() => ['the', w, 'was', 'great'], () => ['about', 'the', w], () => [w, 'tomorrow?'], () => ['done', 'with', 'the', w],
    () => ['so', 'much', w, 'today'], () => ['still', 'thinking', 'about', w]];
  return R.pick(forms)();
}
export const PLANTED = {
  A: 'Mei Lin', B: 'Alex Tan',
  CH: [
    { name: 'study', from: '2022-01-01', to: '2022-07-14', active: 0.35, rate: 6,
      zh: ['考试', '图书馆', '作业', '复习', '老师'], en: ['exam', 'library', 'homework', 'lecture', 'professor'] },
    { name: 'job', from: '2022-07-15', to: '2023-01-31', active: 0.95, rate: 15,
      zh: ['面试', '老板', '同事', '加班', '工资'], en: ['offer', 'interview', 'boss', 'deadline', 'meeting'] },
    { name: 'moving', from: '2023-02-01', to: '2023-09-14', active: 0.6, rate: 10,
      zh: ['搬家', '房子', '装修', '家具', '邻居'], en: ['apartment', 'ikea', 'sofa', 'landlord', 'paint'] },
    { name: 'health', from: '2023-09-15', to: '2024-03-31', active: 0.3, rate: 5,
      zh: ['医院', '体检', '感冒', '吃药', '休息'], en: ['doctor', 'clinic', 'medicine', 'fever', 'checkup'] },
    { name: 'cat', from: '2024-04-01', to: '2024-12-31', active: 0.95, rate: 20,
      zh: ['猫粮', '喂猫', '猫砂', '铲屎', '疫苗'], en: ['vet', 'catnip', 'kitten', 'litter', 'scratcher'] },
  ],
  JAPAN: { from: '2023-04-10', to: '2023-04-30', zh: ['新干线', '拉面', '酒店', '京都', '寿司'], en: ['shinkansen', 'kyoto', 'ramen', 'hotel', 'sushi'] },
  SILENCE: { from: '2023-11-01', to: '2024-01-15' },
  BURST: { day: '2023-06-18', n: 80, zh: ['生日派对', '蛋糕', '气球'], en: ['cake', 'party', 'balloons'] },
  PAIR_PHRASES: ['小企鹅晚安', '月亮船长', 'potato squad', 'wobbly penguin'],
  PERSON_PHRASE: { 'Mei Lin': '布丁警报', 'Alex Tan': 'roger potato' },
  WEEK_PHRASE: { text: '台风停电了', from: '2022-09-05', to: '2022-09-11', n: 30 },
  FIRST_LOVE: { zh: { text: '我爱你', day: '2022-08-20', who: 'Alex Tan' }, en: { text: 'love you', day: '2022-08-21', who: 'Mei Lin' } },
  ANNIV: { md: '03-14', zh: '周年快乐', en: 'happy anniversary' },
  BDAY: { md: '10-02', text: '生日快乐', to: 'Mei Lin', by: 'Alex Tan' },
  FIRST_PHOTO: '2022-02-14', FIRST_VOICE: '2022-03-01',
  GROUP: ['Mei Lin', 'Alex Tan', 'Jun Wei', 'Priya Nair', 'Sam Ong'],
  GROUP_PHRASE: { 'Mei Lin': '布丁警报', 'Alex Tan': 'roger potato', 'Jun Wei': '开黑走起', 'Priya Nair': "chai o'clock", 'Sam Ong': '稳如老狗' },
  CONCERT: { day: '2024-08-08', zh: ['演唱会', '门票', '排队'], en: ['concert', 'tickets', 'encore'] },
};
export function generatePlantedPairChat() {
  const R = plantedRng(20221), { rnd, pick } = R;
  const { A, B, CH, JAPAN, SILENCE, BURST, PAIR_PHRASES, PERSON_PHRASE, WEEK_PHRASE, FIRST_LOVE, ANNIV, BDAY, FIRST_PHOTO, FIRST_VOICE } = PLANTED;
  const inRange = (d, r) => pIso(d) >= r.from && pIso(d) <= r.to;
  const chOf = d => CH.find(c => inRange(d, c));
  const mixedClause = (zh, en) => { const p = pick(P_PRON); return rnd() < 0.5 ? [p, '今天', ' ' + pick(en) + ' ', pick(P_PART)] : [pick(zh), ' ' + pick(en)]; };
  const lines = [];
  const truth = {
    people: [A, B], chapters: CH.map(c => ({ name: c.name, from: c.from })), turningPoints: CH.slice(1).map(c => c.from),
    japan: JAPAN, silence: SILENCE, burst: BURST, pairPhrases: {}, personPhrase: {}, weekPhrase: WEEK_PHRASE,
    firstLove: FIRST_LOVE, anniv: [], bday: [], firstPhoto: FIRST_PHOTO, firstVoice: FIRST_VOICE,
    wordsByYear: {}, words: {}, emoji: {}, laughs: { [A]: 0, [B]: 0 }, filler: P_FILLER, msgs: 0,
  };
  const phraseMonths = {}, phraseN = {}, personMonths = {}, personN = {};
  const addWord = (y, w) => { truth.words[w] = (truth.words[w] || 0) + 1; (truth.wordsByYear[y] ||= {}); truth.wordsByYear[y][w] = (truth.wordsByYear[y][w] || 0) + 1; };
  const emit = (d, who, text, contentWords) => {
    lines.push(`${pTs(d)} ${who}: ${text}`);
    truth.msgs++;
    const y = d.getFullYear();
    for (const w of new Set(contentWords)) addWord(y, w);
    for (const e of ['🐧', '😂', '❤️']) if (text.includes(e)) truth.emoji[e] = (truth.emoji[e] || 0) + 1;
    if (/哈哈哈|lol/.test(text)) truth.laughs[who]++;
  };
  const start = new Date(2022, 0, 1), end = new Date(2024, 11, 31);
  let loveSaid = false, loveEnSaid = false;
  for (let t = start.getTime(); t <= end.getTime(); t += P_DAY) {
    const day = new Date(t), dIso = pIso(day), md = dIso.slice(5);
    if (inRange(day, SILENCE)) continue;
    const ch = chOf(day);
    const special = md === ANNIV.md || md === BDAY.md || dIso === BURST.day || dIso === FIRST_PHOTO || dIso === FIRST_VOICE ||
      dIso === FIRST_LOVE.zh.day || dIso === FIRST_LOVE.en.day || (dIso >= WEEK_PHRASE.from && dIso <= WEEK_PHRASE.to);
    if (!special && rnd() > ch.active) continue;
    let n = Math.max(2, Math.round(ch.rate * (0.6 + rnd() * 0.8)));
    const msgs = [];
    const at = k => { const step = Math.floor((14 * 3600) / Math.max(1, n)); return new Date(t + 8 * 3600000 + (k * step + Math.floor(rnd() * Math.max(1, step - 1))) * 1000); };
    for (let k = 0; k < n; k++) {
      const who = rnd() < 0.5 ? A : B;
      const r = rnd();
      const vocabZh = inRange(day, JAPAN) && rnd() < 0.7 ? JAPAN.zh : ch.zh, vocabEn = inRange(day, JAPAN) && rnd() < 0.7 ? JAPAN.en : ch.en;
      let toks;
      if (r < 0.18) toks = [pick(P_FILLER)];
      else if (r < 0.55) toks = pZhClause(R, vocabZh);
      else if (r < 0.8) toks = pEnClause(R, vocabEn);
      else toks = mixedClause(vocabZh, vocabEn);
      let text = toks.join(toks.some(x => /^[a-z?]+$/.test(x)) && toks.every(x => !/\p{Script=Han}/u.test(x)) ? ' ' : '').replace(/\s+/g, ' ').trim();
      const content = toks.map(x => x.trim()).filter(x => vocabZh.includes(x) || vocabEn.includes(x));
      if (rnd() < 0.07) text += '🐧'; else if (rnd() < 0.04) text += ' 😂';
      if (rnd() < 0.05) text += who === A ? ' 哈哈哈' : ' lol';
      msgs.push({ who, text, content });
    }
    const mk = dIso.slice(0, 7);
    for (const p of PAIR_PHRASES) {
      if (rnd() < 0.16) { const who = rnd() < 0.5 ? A : B; const text = rnd() < 0.5 ? p : (/\p{Script=Han}/u.test(p) ? p + '！' : p + '!'); msgs.push({ who, text, content: [] }); (phraseMonths[p] ||= new Set()).add(mk); phraseN[p] = (phraseN[p] || 0) + 1; }
    }
    for (const who of [A, B]) {
      if (rnd() < 0.1) { const p = PERSON_PHRASE[who]; msgs.push({ who, text: p, content: [] }); (personMonths[who] ||= new Set()).add(mk); personN[who] = (personN[who] || 0) + 1; }
    }
    if (dIso >= WEEK_PHRASE.from && dIso <= WEEK_PHRASE.to) {
      const k = dIso === WEEK_PHRASE.to ? WEEK_PHRASE.n - 4 * 6 : 4;
      for (let j = 0; j < k; j++) msgs.push({ who: j % 2 ? A : B, text: j % 3 ? WEEK_PHRASE.text : WEEK_PHRASE.text + '，好热', content: [] });
    }
    if (dIso === FIRST_LOVE.zh.day) msgs.push({ who: FIRST_LOVE.zh.who, text: FIRST_LOVE.zh.text, content: [] }), loveSaid = true;
    if (dIso === FIRST_LOVE.en.day) msgs.push({ who: FIRST_LOVE.en.who, text: FIRST_LOVE.en.text, content: [] }), loveEnSaid = true;
    if (loveSaid && dIso > FIRST_LOVE.zh.day && rnd() < 0.08) msgs.push({ who: B, text: FIRST_LOVE.zh.text, content: [] });
    if (loveEnSaid && dIso > FIRST_LOVE.en.day && rnd() < 0.08) msgs.push({ who: A, text: FIRST_LOVE.en.text + ' too', content: [] });
    if (md === ANNIV.md) { msgs.unshift({ who: B, text: ANNIV.zh + '🐧', content: [] }, { who: A, text: ANNIV.en, content: [] }); truth.anniv.push(dIso); }
    if (md === BDAY.md) { msgs.unshift({ who: BDAY.by, text: BDAY.text + '！', content: [] }); truth.bday.push(dIso); }
    if (dIso === BURST.day) {
      for (let j = 0; j < BURST.n; j++) {
        const zh = rnd() < 0.5, w = zh ? pick(BURST.zh) : pick(BURST.en);
        msgs.push({ who: j % 2 ? A : B, text: zh ? `${pick(P_PRON)}准备${w}${pick(P_PART)}` : `the ${w} is ready`, content: [w] });
      }
    }
    if (dIso === FIRST_PHOTO) msgs.push({ who: A, text: '‎<attached: 00000001-PHOTO-2022-02-14-20-01-02.jpg>', content: [] });
    if (dIso === FIRST_VOICE) msgs.push({ who: B, text: '‎<attached: 00000002-AUDIO-2022-03-01-21-01-02.opus>', content: [] });
    n = msgs.length;
    msgs.forEach((m, k) => emit(at(k), m.who, m.text, m.content));
  }
  for (const p of PAIR_PHRASES) truth.pairPhrases[p] = { months: phraseMonths[p].size, n: phraseN[p] };
  for (const who of [A, B]) truth.personPhrase[who] = { text: PERSON_PHRASE[who], months: personMonths[who].size, n: personN[who] };
  return { name: 'planted-pair', text: lines.join('\n'), people: [A, B], truth };
}
export function generatePlantedGroupChat() {
  const R = plantedRng(777), { rnd, pick } = R;
  const G = PLANTED.GROUP, GP = PLANTED.GROUP_PHRASE;
  const gl = [], gTruth = { people: G, personPhrase: {}, msgs: 0 }, gN = {};
  for (let t = new Date(2023, 0, 1).getTime(); t <= new Date(2023, 11, 31).getTime(); t += P_DAY) {
    if (rnd() > 0.8) continue;
    const n = 6 + Math.floor(rnd() * 10);
    for (let k = 0; k < n; k++) {
      const who = G[Math.floor(rnd() * G.length)];
      const d = new Date(t); d.setHours(9 + Math.floor((k / n) * 12), Math.floor(rnd() * 60), 0);
      let text;
      if (rnd() < 0.09) { text = GP[who]; gN[who] = (gN[who] || 0) + 1; }
      else if (rnd() < 0.2) text = pick(P_FILLER);
      else if (rnd() < 0.55) text = pZhClause(R, ['周末', '火锅', '电影', '爬山', '烧烤']).join('');
      else text = pEnClause(R, ['movie', 'hotpot', 'hiking', 'bbq', 'weekend']).join(' ');
      gl.push(`${pTs(d)} ${who}: ${text}`); gTruth.msgs++;
    }
  }
  for (const p of G) gTruth.personPhrase[p] = { text: GP[p], n: gN[p] || 0 };
  return { name: 'planted-group', text: gl.join('\n'), people: G, truth: gTruth };
}
// A second burst with no single carrier sentence: 2024-08-08, 100 varied messages about a
// concert mixed with the cat chapter's own words. Its topic is 演唱会 / concert / 门票 / 排队.
export function addPlantedConcert(pairText) {
  const { rnd, pick } = plantedRng(99);
  const L = pairText.split('\n');
  const { zh, en } = PLANTED.CONCERT, cat = ['猫粮', '喂猫', '猫砂', 'vet', 'kitten'];
  const zhF = [w => `${w}太好了`, w => `${w}好多人`, w => `今晚${w}`, w => `${w}结束了吗`, w => `终于${w}`, w => `${w}和${pick(cat)}`];
  const enF = [w => `the ${w} was amazing`, w => `got the ${w}`, w => `${w} tonight`, w => `best ${w} ever`, w => `${w} and ${pick(cat)}`];
  const add = [];
  for (let j = 0; j < 100; j++) {
    const s = 79200 + j * 40, hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
    const t = rnd() < 0.5 ? pick(zhF)(pick(zh)) : pick(enF)(pick(en));
    add.push(`[8/8/2024, ${pPad(hh)}:${pPad(mm)}:${pPad(ss)}] ${j % 2 ? 'Mei Lin' : 'Alex Tan'}: ${t}`);
  }
  const at = L.findIndex(l => l.startsWith('[9/8/2024')) >= 0 ? L.findIndex(l => l.startsWith('[9/8/2024')) : L.findIndex(l => /^\[\d+\/(9|1[0-2])\/2024/.test(l));
  L.splice(at, 0, ...add);
  return L.join('\n');
}

/* ---- English words as said (2026-12-15, A2's measurement) ----
   A chat with a known answer for the English side of What you say most:
   a stretched spelling of a word stays that word (goood → good, never god;
   sooon → soon, never son), a plain double at the end folds onto its word
   (pleasee, sorryy, okk) but a double inside a word does not (latte ≠ late);
   irregular forms join their word (give / gave / given, sit / sat); a suffix
   rule joins only what the AGID inflection table allows (teasing ≠ tea;
   earrings → earring, not ear; shoes → shoe, not sho); changed → change; words that only look like forms stay apart (people ≠ person, bit ≠
   bite, left ≠ leave, tires ≠ tired, news ≠ new, glasses ≠ glass); spoken
   contractions are grammar (ima, hes, wont, couldve, tryna, kinda …).
   One planted word per message, each in sentences of its own, so every
   count is exact. ---- */
export const EN_AS_SAID_PLAN = [
  // [form, times, frames]  — {} is where the form goes
  ['good', 8, ['that was so {}', '{} night', '{} morning!', 'looks {}', '{} idea', 'sounds {}', 'really {} food']],
  ['goood', 3, ['{} night', '{} one', 'so {}']],
  ['god', 4, ['oh my {}', 'thank {}', '{} knows', '{} bless']],
  ['soon', 8, ['see you {}', 'coming {}', 'home {}', '{}!']],
  ['sooon', 3, ['see you {}', '{}!!']],
  ['son', 4, ['your {} called', 'the {} of a friend', 'her {} is cute']],
  ['sweet', 8, ['so {}', '{} dreams', 'that is {}', 'how {} of you']],
  ['sweeet', 3, ['{}', '{} dreams']],
  ['swet', 2, ['{} dreams']],
  ['give', 5, ['{} me a sec', '{} it to me', 'dont {} up']],
  ['gave', 3, ['she {} me this', '{} it back']],
  ['given', 3, ['i have {} up', 'they have {} us a day']],
  ['sit', 5, ['{} down', 'lets {} outside', '{} with me']],
  ['sat', 4, ['we {} there', '{} next to him']],
  ['change', 5, ['{} of plan', 'need to {}', '{} clothes']],
  ['changed', 4, ['i {} my mind', '{} the time']],
  ['tea', 6, ['{} time', 'milk {}', 'green {}', 'bubble {}']],
  ['teas', 2, ['two {}', 'the {} here']],
  ['teasing', 4, ['stop {} me', 'just {}', '{} you']],
  ['ear', 4, ['my {} hurts', '{} infection']],
  ['earrings', 4, ['cute {}', 'lost my {}']],
  ['earring', 2, ['lost an {}', 'one {}']],
  ['sho', 4, ['{} bro', 'ya {}']],
  ['shoes', 5, ['my {}', 'those {}', 'running {}']],
  ['shoe', 2, ['one {}', '{} shop']],
  ['people', 6, ['so many {}', '{} are weird', 'the {} there']],
  ['person', 4, ['nice {}', 'in {}', 'a {}']],
  ['bit', 5, ['wait a {}', 'a {} cold', '{} busy']],
  ['bite', 4, ['a {}', '{} me', 'mosquito {}']],
  // never a message ending in "left": the parser takes "Jo Tan: just left" for a member
  // leaving (a parser finding of 2026-12-15, reported separately)
  ['left', 5, ['{} already', 'i {} it there', '{} early']],
  ['leave', 4, ['{} now', 'when do you {}', '{} it']],
  ['tired', 5, ['sooo {}', 'sooo {} today', 'im sooo {}']],
  ['tires', 4, ['car {}', 'flat {}', 'the {}']],
  ['news', 5, ['any {}', 'the {}', 'big {}']],
  ['new', 4, ['{} phone', '{} place', 'something {}']],
  ['glasses', 4, ['my {}', 'lost {}', 'wine {}']],
  ['glass', 4, ['a {} of water', '{} door']],
  ['please', 6, ['{} call', 'yes {}', '{} hurry']],
  ['pleasee', 3, ['{}', '{} hurry']],
  ['sorry', 5, ['so {}', '{} about that', '{}!']],
  ['sorryy', 3, ['{}', '{} my bad']],
  ['ok', 5, ['{}', '{} sure', '{} see u']],
  ['okk', 3, ['{}', '{} noted']],
  ['yesss', 5, ['{}', '{}!!']],
  ['finish', 5, ["I'll {} later", "I'll {} later", "I'll {} it later"]],
  // a stretched word inside a phrase, typed most in its stretched form (V2, 2026-12-15)
  ['partyyy', 4, ['pizza {}', 'pizza {}!!']], ['party', 1, ['pizza {}']],
  ['latte', 4, ['iced {}', 'one {}', '{}?']],
  ['late', 4, ['running {}', 'too {}', '{} again']],
  ['ima', 4, ['{} go', '{} sleep']], ['hes', 4, ['{} here', '{} coming']], ['shes', 4, ['{} here', '{} coming']],
  ['wont', 4, ['i {}', 'it {} work']], ['aint', 4, ['it {} it', 'that {} it']],
  ['couldve', 4, ['you {} said', 'we {} gone']], ['shouldve', 4, ['{} known', 'i {} asked']],
  ['wouldve', 4, ['{} been nice', 'it {} worked']], ['theyll', 4, ['{} come', '{} see']],
  ['weve', 4, ['{} arrived', '{} got time']], ['youve', 4, ['{} got mail', '{} grown']],
  ['tryna', 4, ['{} sleep', 'just {} help']], ['kinda', 4, ['{} hungry', '{} cold']], ['sorta', 4, ['{} works', '{} cold']],
];
const EN_AS_SAID_FILLER = ['where are you', 'on my way', 'lunch?', 'call me', 'what time', 'at home', 'haha',
  'dinner tonight?', 'ya', 'brb', 'meeting at 3', 'traffic jam', 'parking now', 'downstairs', 'nvm'];
export function generateEnglishAsSaid(seed = 2215) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const planted = new Set(EN_AS_SAID_PLAN.map(r => r[0]));
  const bodies = [];
  for (const [form, times, frames] of EN_AS_SAID_PLAN) {
    for (let i = 0; i < times; i++) {
      const body = frames[i % frames.length].replace('{}', form);
      // one planted form per message, so the count of every row is exact
      const others = body.toLowerCase().split(/[^a-z]+/).filter(w => w && w !== form && planted.has(w));
      if (others.length) throw new Error(`EN_AS_SAID frame "${body}" holds another planted form: ${others}`);
      bodies.push(body);
    }
  }
  for (let i = 0; i < 160; i++) bodies.push(EN_AS_SAID_FILLER[Math.floor(rnd() * EN_AS_SAID_FILLER.length)]);
  for (let i = bodies.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [bodies[i], bodies[j]] = [bodies[j], bodies[i]]; }
  const lines = bodies.map((b, i) => {
    const d = new Date(2024, 2, 1, 9, 0, 0); d.setMinutes(d.getMinutes() + i * 173);
    return `[${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}:00] ${i % 2 ? 'Sam Lee' : 'Jo Tan'}: ${b}`;
  });
  const n = f => EN_AS_SAID_PLAN.find(r => r[0] === f)[1];
  return {
    name: 'en-as-said',
    text: lines.join('\n'),
    messageCount: lines.length,
    people: ['Jo Tan', 'Sam Lee'],
    truth: {
      // the row shown (the form said most) and its number of messages
      rows: [
        { head: 'good', n: n('good') + n('goood') }, { head: 'god', n: n('god') },
        { head: 'soon', n: n('soon') + n('sooon') }, { head: 'son', n: n('son') },
        { head: 'give', n: n('give') + n('gave') + n('given') }, { head: 'sit', n: n('sit') + n('sat') },
        { head: 'change', n: n('change') + n('changed') },
        { head: 'tea', n: n('tea') + n('teas') }, { head: 'teasing', n: n('teasing') },
        { head: 'ear', n: n('ear') }, { head: 'earrings', n: n('earrings') + n('earring') },
        { head: 'sho', n: n('sho') }, { head: 'shoes', n: n('shoes') + n('shoe') },
        { head: 'people', n: n('people') }, { head: 'person', n: n('person') },
        { head: 'bit', n: n('bit') }, { head: 'bite', n: n('bite') },
        { head: 'left', n: n('left') }, { head: 'leave', n: n('leave') },
        { head: 'tired', n: n('tired') }, { head: 'tires', n: n('tires') },
        { head: 'news', n: n('news') }, { head: 'new', n: n('new') },
        { head: 'glasses', n: n('glasses') }, { head: 'glass', n: n('glass') },
        { head: 'please', n: n('please') + n('pleasee') }, { head: 'sorry', n: n('sorry') + n('sorryy') },
        { head: 'ok', n: n('ok') + n('okk') },
        { head: 'latte', n: n('latte') }, { head: 'late', n: n('late') }, { head: 'finish', n: n('finish') },
      ],
      // sweet ×8 + sweeet ×3 is one row; the typo swet ×2 may join it
      sweet: { head: 'sweet', min: n('sweet') + n('sweeet'), max: n('sweet') + n('sweeet') + n('swet') },
      // shown as typed (V2, 2026-12-15): the stretched word as typed most (yesss, never yess), a
      // phrase keeps its stretch (pizza partyyy); no head is a doubled spelling nobody typed
      // (yess, soo tired). Case is not kept yet (I'll → i'll): text is lower-cased before tokens.
      shown: { word: 'yesss', notWord: 'yess', phrase: 'pizza partyyy' },
      neverListed: ['goood', 'sooon', 'sweeet', 'gave', 'given', 'sat', 'changed', 'pleasee', 'sorryy', 'okk',
        'ima', 'hes', 'shes', 'wont', 'aint', 'couldve', 'shouldve', 'wouldve', 'theyll', 'weve', 'youve', 'tryna', 'kinda', 'sorta'],
    },
  };
}

/* ---- Chinese with the dictionary (2026-12-15, M24) ----
   The words a plain chat statistic gets wrong and an everyday dictionary knows,
   each in several different sentences, with an exact answer:
     演唱会 / 音乐会 / 运动会 — 会 is also a grammar character (V1 #6: 演唱会 → 演唱);
     问问 / 想想 / 试试 / 看看 — reduplications (再问问他 was 再问 + 问);
     思思 / 王小明 — names;
     好笑 inside 太好笑了 — never 太好 (V2 #3);
     等下 before an English word (等下要开 meeting) — never 等下要开 (V2 #2).
   No target is a part of another sentence's words, so a word's number of
   messages is the number of messages whose text holds it. */
export function generateDictProbeChat(seed = 2412, total = 3000) {
  const rnd = mulberry32(seed);
  const pick = a => a[Math.floor(rnd() * a.length)];
  const HUI_W = ['演唱会', '音乐会', '运动会'];
  const HUI_PRE = ['明天去', '我们一起去', '昨天的', '你想去', '下周有', '那个', '今晚', '', '周末'];
  const HUI_POST = ['吗', '门票买了', '在哪里', '几点开始', '取消了', '太好玩了', '', '要不要一起'];
  const REDUP = {
    问问: ['再问问他', '我去问问', '问问老师', '你问问妈妈'],
    想想: ['让我想想', '你再想想', '想想办法', '我想想吧'],
    试试: ['我试试', '试试这个', '你试试新的', '试试那家店'],
    看看: ['我看看', '去看看', '给我看看', '看看照片'],
  };
  const NAMES = ['思思', '王小明'];
  const N_PRE = ['', '我跟', '今天', '刚才', '叫', '告诉'];
  const N_POST = ['说明天去吃饭', '在加班', '来了吗', '下班了', '请客', '去看电影', '在路上', '还没回'];
  const LAUGH = ['这个太好笑了', '太好笑了吧', '真的太好笑', '他说的太好笑'];
  const DENG = ['等下要开 meeting', '我等下打给你', '等下再说', '等下见', '等下去超市'];
  const FILL = ['今天好累', '明天见', '吃饭了吗', '好的', 'ok', 'see you later', '周末去爬山', '早点睡'];
  const clause = () => {
    const r = rnd();
    if (r < 0.2) return pick(HUI_PRE) + HUI_W[Math.floor(Math.pow(rnd(), 1.3) * HUI_W.length)] + pick(HUI_POST);
    if (r < 0.42) { const k = pick(Object.keys(REDUP)); return pick(REDUP[k]); }
    if (r < 0.56) return pick(N_PRE) + pick(NAMES) + pick(N_POST);
    if (r < 0.66) return pick(LAUGH);
    if (r < 0.76) return pick(DENG);
    return pick(FILL);
  };
  const lines = [], msgs = [];
  const t0 = Date.UTC(2023, 2, 1, 8, 0, 0);
  for (let i = 0; i < total; i++) {
    const parts = [clause()];
    if (rnd() < 0.35) parts.push(clause());
    const body = parts.join('，');
    const d = new Date(t0 + i * 4 * 3600e3 + Math.floor(rnd() * 3600e3));
    const ts = `${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()}, ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:00`;
    lines.push(`[${ts}] ${i % 2 ? 'Alex Tan' : 'Mei Lin'}: ${body}`);
    msgs.push(body);
  }
  const WORDS = [...HUI_W, ...Object.keys(REDUP), ...NAMES, '好笑', '等下'];
  const words = WORDS.map(w => ({ key: w, n: msgs.filter(m => m.includes(w)).length })).sort((a, b) => b.n - a.n);
  return {
    name: 'dict-probe',
    text: lines.join('\n'),
    messageCount: lines.length,
    people: ['Mei Lin', 'Alex Tan'],
    truth: { words, mustNot: ['演唱', '音乐', '运动', '再问', '太好', '等下要开', '下要', '要开', '王小', '小明'] },
  };
}

/* ---- A chat of one day (V2's "day" chat, 2026-12-15): 40 messages, too few Chinese
   characters for the chat's own model, so the dictionary alone cuts it. 红糖姜茶煮好了
   (said 4 times) must give 红糖姜茶 whole, not 红糖 · 姜茶 · 茶煮. ---- */
export function generateOneDayChat() {
  const S = ['早安胖胖', 'good morning', '今天去 gym 了', 'finished my work', '谢谢你🙏', '晚安胖胖', 'coffee later?', '不好意思我迟到了', 'ok', '红糖姜茶煮好了'];
  const lines = [];
  for (let k = 0; k < 40; k++) lines.push(`[14/2/2025, ${pad2(8 + Math.floor(k / 3))}:${pad2((k * 7) % 60)}:00] ${k % 2 ? 'Alex Tan' : 'Mei Lin'}: ${S[k % S.length]}`);
  return {
    name: 'one-day',
    text: lines.join('\n') + '\n',
    messageCount: lines.length,
    people: ['Mei Lin', 'Alex Tan'],
    truth: { words: [{ key: '红糖姜茶', n: 4 }, { key: '胖胖', n: 8 }, { key: '不好意思', n: 4 }], mustNot: ['红糖', '姜茶', '茶煮', '糖姜', '煮好'] },
  };
}

/* ---- The reviewer's two counting findings (2026-12-16, V3). Known answers. ----
   generateFrameCountChat: a frame's count is the number of messages that say it. 200
   messages say two of its members ("still thinking about dinner and still thinking about
   tokyo"), 100 one member, 127 say "still thinking" without "about". Truth: the frame
   "still thinking about" 300 messages, "still thinking" 427 — the frame is no longer than
   427 and does not hide it (300 < 0.8 × 427). Before: the frame read 500 (members summed).
   generateNestedPartChat: who says what with nested phrases. Ann says "good morning babe"
   60 times, "good morning" alone 30 times and "morning" in 40 other sentences; Ben never
   says morning. Truth: Ann's own word "morning" stays (130 − 90 messages of the shortest
   listed phrase that holds it = 40); subtracting both phrases (130 − 90 − 60) dropped it. */
const FILLER_EN = ['see you later', 'wanna grab lunch?', 'running late sorry', 'the ramen was so good', "don't forget the umbrella",
  'sounds good', 'no worries', 'on my way', 'finished the report finally', 'the movie was long', 'traffic is bad', 'ok sure',
  'call you after work', 'the cat is asleep', 'meeting moved to friday', 'bought new shoes', 'the weather is nice', 'pizza tonight?'];
function lineAt(k, who, body) {
  const d = new Date(Date.UTC(2023, 0, 2) + k * 5 * 3600e3);
  return `[${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()}, ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:00] ${who}: ${body}`;
}
export function generateFrameCountChat(seed = 1612) {
  const rnd = mulberry32(seed);
  const tail = ['give me a sec', 'not sure yet', 'tell you later', 'hmm', 'need more time', 'cannot decide'];
  const plan = [];
  for (let i = 0; i < 200; i++) plan.push('still thinking about dinner and still thinking about tokyo');
  for (let i = 0; i < 100; i++) plan.push('still thinking about dinner');
  for (let i = 0; i < 127; i++) plan.push(`still thinking, ${tail[i % tail.length]}`);
  for (let i = 0; i < 900; i++) plan.push(FILLER_EN[Math.floor(rnd() * FILLER_EN.length)]);
  for (let i = plan.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [plan[i], plan[j]] = [plan[j], plan[i]]; }
  const lines = plan.map((b, k) => lineAt(k, k % 2 ? 'Ben Tan' : 'Ann Lee', b));
  return { name: 'frame-count', text: lines.join('\n') + '\n', people: ['Ann Lee', 'Ben Tan'], truth: { frame: 'still thinking about', frameN: 300, inner: 'still thinking', innerN: 427 } };
}
export function generateNestedPartChat(seed = 1613) {
  const rnd = mulberry32(seed);
  const after = ['run', 'traffic', 'meeting', 'jog', 'sun', 'rain', 'call', 'tea', 'bus', 'news', 'walk', 'swim', 'class', 'shift', 'alarm', 'yoga', 'market', 'breeze', 'queue', 'commute'];
  const ann = [], ben = [];
  for (let i = 0; i < 60; i++) ann.push('good morning babe');
  for (let i = 0; i < 30; i++) ann.push('good morning');
  for (let i = 0; i < 40; i++) ann.push(`${i % 2 ? 'that' : 'what a'} morning ${after[i % after.length]}${i >= 20 ? ' again' : ''}`);
  for (let i = 0; i < 520; i++) ann.push(FILLER_EN[Math.floor(rnd() * FILLER_EN.length)]);
  for (let i = 0; i < 650; i++) ben.push(FILLER_EN[Math.floor(rnd() * FILLER_EN.length)]);
  const sh = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  sh(ann); sh(ben);
  const lines = [];
  for (let k = 0; k < 650; k++) { lines.push(lineAt(2 * k, 'Ann Lee', ann[k])); lines.push(lineAt(2 * k + 1, 'Ben Tan', ben[k])); }
  return { name: 'nested-part', text: lines.join('\n') + '\n', people: ['Ann Lee', 'Ben Tan'], truth: { who: 'Ann Lee', word: 'morning' } };
}

/* V2's Chinese + English couple chat (2026-12-15, verifier V2; byte for byte, its names
   prefixed): three years from slot grammars, 14 Feb busy every year. M27 reads its labels:
   a word a month, the busy days' topics, repeats, and the case English heads are typed in.
   Reseeds on every call. */
let cpSeed = 20261215;
const cpRnd = () => (cpSeed = (cpSeed * 16807) % 2147483647) / 2147483647;
const cpPick = a => a[Math.floor(cpRnd() * a.length)];
const cpMaybe = (p, s) => (cpRnd() < p ? s : '');
const CP_A = 'Mei Lin', CP_B = 'Alex Tan';

const CP_TIME = ['今天', '明天', '昨天', '刚才', '周末', '晚上', '下午', '早上', '等一下', '这周'];
const CP_WHO = ['我', '你', '我们', '我们俩'];
const CP_VERB_OBJ = ['去吃饭', '喝咖啡', '去跑步', '上班', '开会', '看电影', '买菜', '做饭', '去健身房', '洗澡', '睡觉', '加班', '打游戏', '逛街', '去超市', '煮红糖姜茶', '喝奶茶', '吃火锅', '吃拉面', '遛狗'];
const CP_PART = ['了', '吗', '吧', '呢', '啊', '哦', '～', '', '', ''];
const CP_ADJ = ['好累', '好开心', '好饿', '好困', '很忙', '还好', '超级好吃', '有点冷', '太热了'];
const CP_PET = ['胖胖', '宝宝', '阿胖'];
const CP_EN = [
  'omw', 'on my way', 'finished my work', 'finishing up now', "I'll finish later", 'just finished the report',
  'did you eat?', 'good night', 'Coffee?', 'coffee later?', 'need coffee', "I don't know", 'dont worry',
  'sooo tired', 'yesss', 'ok', 'okay', 'love you', 'miss you', 'running late', 'ran 5km today', 'running tomorrow morning',
  'cooking dinner', 'cooked pasta', 'I cook tonight', 'the meeting got cancelled', 'two meetings today', 'meeting at 3',
  'home now', 'reached home', 'call me when free', 'calling you later', 'watching a movie', 'watched it already',
];
const CP_CODESWITCH = ['今天去 gym 了', '等下要开 meeting', 'deadline 到了好累', '好 tired 啊', '我在 office', '下班 call 你', '这个 project 好难', '明天 presentation 好紧张', '我 finish 了', '帮我 check 一下'];
const CP_EMOJI = ['😂', '❤️', '🙏', '👍', '😘', '🥺', '😭', ''];

function cpZhLine() {
  const r = cpRnd();
  if (r < 0.06) return cpPick(['晚安胖胖', '晚安胖胖', '晚安胖胖💤', '晚安', '晚安宝宝']);
  if (r < 0.09) return cpPick(['早安胖胖', '早啊', '早安']);
  if (r < 0.11) return cpPick(['好久不见', '好久不见啊', '好久不见了']);
  if (r < 0.15) return `不好意思${cpPick(['我刚看到', '我迟到了', '刚才在忙', '我忘了'])}`;
  if (r < 0.22) return `谢谢${cpPick(['', '你', '你们', '宝宝', '胖胖', '啦', '了'])}${cpMaybe(0.3, '🙏')}`;
  if (r < 0.26) return `${cpPick(CP_PET)}${cpPick(['你在干嘛', '在吗', '吃饭了吗', '你好可爱', '想你了', '睡了吗'])}`;
  if (r < 0.30) return `${cpPick(['我知道了', '你知道吗', '我觉得', '我觉得可以', '你要不要', '我去洗澡了', '你在哪'])}${cpPick(CP_PART)}`;
  if (r < 0.34) return `${cpPick(['再问问', '我看看', '你想想', '试试看', '等等我'])}${cpPick(CP_PART)}`;
  if (r < 0.37) return `红糖姜茶${cpPick(['煮好了', '喝了吗', '好暖', '我帮你煮'])}`;
  if (r < 0.40) return cpPick(['没关系', '差不多了', '没问题', '好的好的', '哈哈哈哈', '哈哈哈', '嗯嗯']);
  if (r < 0.48) return cpPick(CP_CODESWITCH);
  if (r < 0.62) return `${cpPick(CP_TIME)}${cpPick(CP_WHO)}${cpPick(CP_VERB_OBJ)}${cpPick(CP_PART)}`;
  if (r < 0.70) return `${cpPick(CP_TIME)}${cpPick(CP_ADJ)}${cpPick(CP_PART)}`;
  if (r < 0.75) return `记得${cpPick(['喝水', '吃药', '带伞', '吃早餐', '早点睡'])}${cpPick(CP_PART)}`;
  if (r < 0.78) return `${cpPick(['3点', '5km', '十点', '7点半'])}${cpPick(['见', '出发', '开会'])}`;
  return null;
}
const cpMedia = [];
function cpLine() {
  const r = cpRnd();
  if (r < 0.03) { const nm = `${String(1000 + cpMedia.length).padStart(8, '0')}-PHOTO-2024-01-01-10-00-00.jpg`; cpMedia.push(nm); return `‎<attached: ${nm}>`; }
  if (r < 0.04) return cpPick(['‎Voice call, ‎12 min', '‎Missed voice call', '‎Video call, ‎3 min']);
  if (r < 0.05) return '‎This message was deleted.';
  if (r < 0.055) return `https://example.com/${Math.floor(cpRnd() * 999)}`;
  if (r < 0.40) return cpPick(CP_EN) + cpMaybe(0.25, ' ' + cpPick(CP_EMOJI));
  return (cpZhLine() || cpPick(CP_EN)) + cpMaybe(0.15, cpPick(CP_EMOJI));
}
export function generateCoupleChat() {
  cpSeed = 20261215; cpMedia.length = 0;
  const out = [];
  const start = new Date(2023, 9, 1, 8, 0, 0), end = new Date(2026, 9, 1, 8, 0, 0);
  for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) {
    const n = cpRnd() < 0.08 ? 0 : 2 + Math.floor(cpRnd() * 9) + (d.getMonth() === 1 && d.getDate() === 14 ? 60 : 0);
    for (let k = 0; k < n; k++) {
      const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 8 + Math.floor((k / Math.max(1, n)) * 15), Math.floor(cpRnd() * 60), Math.floor(cpRnd() * 60));
      const ts = `${t.getDate()}/${t.getMonth() + 1}/${t.getFullYear()}, ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}:${String(t.getSeconds()).padStart(2, '0')}`;
      out.push(`[${ts}] ${cpRnd() < 0.5 ? CP_A : CP_B}: ${cpLine()}`);
    }
  }
  return { name: 'couple-zh-en', text: out.join('\n') + '\n', messageCount: out.length, media: cpMedia.slice() };
}

/* Casing (M27, 2026-12-16): heads keep the case people type. "I'll" / "I'm" are typed capital
   (and "i'll" a few times); "coffee" is lower case inside sentences although many messages
   open with "Coffee?"; "Marina Bay" is typed capital inside sentences (a place; 5 × lower). */
export function generateCaseChat(seed = 2616) {
  const rnd = mulberry32(seed);
  const pool = [
    ...Array(40).fill("I'll call you later"), ...Array(6).fill("i'll call you later"),
    ...Array(30).fill("ok I'm home now"), ...Array(30).fill('Coffee? need coffee now'),
    ...Array(45).fill('want some coffee later'), ...Array(35).fill('meet at Marina Bay tonight'),
    ...Array(5).fill('marina bay again'),
  ];
  const lines = [];
  for (let k = 0; k < 600; k++) lines.push(lineAt(k, k % 2 ? 'Ann Lee' : 'Ben Tan', k < pool.length * 2 && k % 2 ? pool[(k - 1) / 2 % pool.length] : FILLER_EN[Math.floor(rnd() * FILLER_EN.length)]));
  return { name: 'case-chat', text: lines.join('\n') + '\n', truth: { phrase: "ok I'm home now", word: 'coffee', place: ['Marina', 'Bay'] } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const g = generatePrimaryGold();
  console.log(`Generated ${g.name}: ${g.messageCount} messages, ${(g.text.length / 1024).toFixed(1)} KB`);
  for (const [z, e] of [[90, 10], [70, 30], [50, 50], [25, 75]]) {
    const r = generateRatioGold(z, e);
    console.log(`Generated ${r.name}: ${r.messageCount} messages, ${(r.text.length / 1024).toFixed(1)} KB`);
  }
}
