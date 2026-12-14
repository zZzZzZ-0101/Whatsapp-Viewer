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

if (import.meta.url === `file://${process.argv[1]}`) {
  const g = generatePrimaryGold();
  console.log(`Generated ${g.name}: ${g.messageCount} messages, ${(g.text.length / 1024).toFixed(1)} KB`);
  for (const [z, e] of [[90, 10], [70, 30], [50, 50], [25, 75]]) {
    const r = generateRatioGold(z, e);
    console.log(`Generated ${r.name}: ${r.messageCount} messages, ${(r.text.length / 1024).toFixed(1)} KB`);
  }
}
