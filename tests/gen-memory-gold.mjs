#!/usr/bin/env node
/* ============================================================
   Synthetic gold-standard chat generator for MemCore (Phase 0).

   Generates deterministic bilingual (EN + ZH) WhatsApp chat exports with
   exact, known ground truth to measure every metric in GEMINI_MEMORY_ENGINE §6:
     - primary gold chat (70% ZH / 30% EN, ~2.5 years, ~5,500 messages):
         • 8 ZH + 8 EN planted signature phrases & nicknames (recurring across months,
           some person-specific, some year-specific)
         • 10 ZH + 10 EN generic everyday phrases at realistic high rates (often MORE
           frequent than individual signature phrases — tests L4 background model!)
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
       (~75 unique words per language) so neither language starves Top 30.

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

  const ZH_CH_FRAMES = [
    (a, b) => `今天看了${a}，顺便整理${b}`,
    (a, b) => `刚刚搞定${a}，明天弄${b}`,
    (a, b) => `这次${a}挺顺利，${b}也要跟进`,
    (a, b) => `早上查了${a}资料，下午问${b}`,
    (a, b) => `最近都在忙${a}还有${b}`,
    (a, b) => `昨晚研究${a}，觉得${b}不错`,
    (a, b) => `先把${a}安排上，再看${b}`,
    (a, b) => `记一下${a}清单和${b}时间`,
  ];
  const EN_CH_FRAMES = [
    (a, b) => `checked ${a} notes and ${b} details`,
    (a, b) => `booked the ${a} slot before ${b}`,
    (a, b) => `reading about ${a} plus ${b} tips`,
    (a, b) => `sorted out ${a} and ${b} early`,
    (a, b) => `updated our ${a} list with ${b}`,
    (a, b) => `finished ${a} stuff then tried ${b}`,
  ];
  const ZH_MISC = [
    '刚下班', '在地铁上', '外面下雨', '风有点大', '买杯冰美式', '中午吃面', '快递到了',
    '冰箱有葡萄', '今晚早睡', '走了八千步', '手机快没电', '楼下好安静', '阳台晒太阳',
    '刚洗完澡', '路过便利店', '买了吐司', '耳机忘带了', '电脑刚重启', '天气挺舒服', '喝口温水',
  ];
  const EN_MISC = [
    'traffic cleared up', 'grabbed iced tea', 'rain stopped outside', 'battery almost flat',
    'walked past bakery', 'train arrived early', 'forgot my umbrella', 'breeze feels cool',
    'package came today', 'finished dinner early', 'quiet evening here', 'bought fresh oranges',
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
  const ZH_SIG_CTX = ['今晚', '明天', '周末', '刚才', '下周', '回头', '记得', '打算'];
  const EN_SIG_CTX = ['visited', 'remember', 'brought', 'missed', 'enjoyed', 'spotted', 'kept', 'found'];

  for (let dn = startDay; dn <= endDay; dn++) {
    const dt = new Date(dn * 86400000);
    const y = dt.getUTCFullYear(), mo = dt.getUTCMonth() + 1, da = dt.getUTCDate();
    const chIdx = chapterOf(dn);
    const ch = GOLD_TRUTH.chapters[chIdx];
    const mkTime = (h, mi) => new Date(y, mo - 1, da, h, mi, Math.floor(rnd() * 60));

    // Chapter topic messages (varied frames; steady volume across ch 0, 1, 2; +2/day in ch 3)
    const zhW1 = pick(ch.zh), zhW2 = pick(ch.zh.filter(x => x !== zhW1));
    const enW1 = pick(ch.en), enW2 = pick(ch.en.filter(x => x !== enW1));
    push(mkTime(9, 10), rnd() < 0.5 ? A : B, pick(ZH_CH_FRAMES)(zhW1, zhW2));
    push(mkTime(12, 20), rnd() < 0.5 ? A : B, pick(ZH_CH_FRAMES)(zhW2, pick(ch.zh)));
    push(mkTime(15, 30), rnd() < 0.5 ? A : B, pick(EN_CH_FRAMES)(enW1, enW2));
    if (chIdx === 3) {
      push(mkTime(16, 40), A, pick(ZH_CH_FRAMES)(pick(ch.zh), pick(ch.zh)));
      push(mkTime(17, 45), B, pick(EN_CH_FRAMES)(pick(ch.en), pick(ch.en)));
    }

    // Generic everyday phrases at high conversational frequency (~60-90x each across 2.5 years!)
    push(mkTime(11, 5), rnd() < 0.5 ? A : B, `${pick(GOLD_TRUTH.genericZh)}，${pick(ZH_MISC)}`);
    if (dn % 2 === 0) {
      push(mkTime(14, 15), rnd() < 0.5 ? A : B, `${pick(GOLD_TRUTH.genericEn)}, ${pick(EN_MISC)}`);
    }

    // Planted signature phrases (~35-45x each across 25+ months)
    {
      const idxZh = dn % GOLD_TRUTH.sigZh.length;
      if (dn % 3 !== 2) {
        const phrase = GOLD_TRUTH.sigZh[idxZh];
        const who = phrase === '凌晨改代码' ? B : phrase === '周末去爬山' ? A : (rnd() < 0.5 ? A : B);
        push(mkTime(19, 10), who, phrase === '晚安胖胖' ? `${pick(ZH_SIG_CTX)}早点睡，晚安胖胖` : `${pick(ZH_SIG_CTX)}${phrase}，${pick(ZH_MISC)}`);
      }
      const idxEn = dn % GOLD_TRUTH.sigEn.length;
      if (dn % 3 === 0) {
        const phrase = GOLD_TRUTH.sigEn[idxEn];
        const who = phrase === 'old library' || phrase === 'coffee thermos' ? A
          : phrase === 'balcony cactus' || phrase === 'vinyl shelf' ? B
          : (rnd() < 0.5 ? A : B);
        push(mkTime(20, 25), who, `${pick(EN_SIG_CTX)} the ${phrase}, ${pick(EN_MISC)}`);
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

/* Rich Zipfian bilingual ratio chat (~60 distinct nouns/phrases per language).
   At 70/30 ZH/EN, Chinese naturally dominates raw frequency of Top 30 unless
   the engine balances languages properly! */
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

export function generateRatioGold(zhPct, enPct, seed = 1000) {
  const rnd = mulberry32(seed + zhPct * 31 + enPct);
  const zipfPick = arr => {
    // Mild Zipfian skew so top words in each language have realistic frequency curves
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
      const w1 = zipfPick(ZH_VOCAB), w2 = zipfPick(ZH_VOCAB);
      rows.push({ d, who, text: `记得${w1}顺便带${w2}` });
    } else {
      const w1 = zipfPick(EN_VOCAB), w2 = zipfPick(EN_VOCAB);
      rows.push({ d, who, text: `bring ${w1} near ${w2}` });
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

if (import.meta.url === `file://${process.argv[1]}`) {
  const g = generatePrimaryGold();
  console.log(`Generated ${g.name}: ${g.messageCount} messages, ${(g.text.length / 1024).toFixed(1)} KB`);
  for (const [z, e] of [[90, 10], [70, 30], [50, 50], [25, 75]]) {
    const r = generateRatioGold(z, e);
    console.log(`Generated ${r.name}: ${r.messageCount} messages, ${(r.text.length / 1024).toFixed(1)} KB`);
  }
}
