#!/usr/bin/env node
/* ============================================================
   MemCore gold-standard evaluation & regression suite (real Chromium).

   Measures every metric from GEMINI_MEMORY_ENGINE.md §6 against synthetic
   gold chats from tests/gen-memory-gold.mjs:
     M1  Planted signature phrases in top 15 of "Our words" (precision@15, ZH & EN ≥ 0.85)
     M2  Junk in Words / Phrases (laughs, cries, filler, single letters, repeats = 0)
     M3  Generic language phrases ranked above planted signature phrases (≤ 1 in top 15)
     M4  Our words: English share of top 15 when English is 30% of word tokens (20%–40%);
         Numbers → words: in count order at 90/10, 70/30, 50/50, 25/75 (2026-12-14: no quota)
     M5  Spelling variants merged (≥ 90%)
     M6  Planted chapter boundaries found within ±3 days (≥ 80%)
     M7  Determinism: same input → identical output (100%)
     M8  ✕ hide propagation across every surface (100%) & re-rank < 100 ms
     M9  Performance on 123k messages (optional --perf): build ≤ 1.5 s, max main-thread frame ≤ 50 ms
     M10 Zero network requests, zero page errors
     M11–M14 (2026-12-12 review): units / numbers, a failed Worker, Chinese
             moments by meaning, the language pill on Our words only
     M15 Picks 2–5 of a month's moments are typical of it (percentile ≤ 50)
     M16 topics() names a word the engine learnt (红糖姜茶, after 2024's chapter words)
     M17 "Why" lines: no multiple above 100, no phrase "more than everyday"
     M3h Ten everyday phrases outside the hand list: alone (reported), and
         with another of the reader's chats kept on the device (gated)
     M18 Twenty-five years: ≥ 8 chapters, cuts near the planted shifts
     M19 What you say most (2026-12-14): one list, Chinese and English together,
         in count order (messages), 3–4-character words whole, no pieces, no
         grammar words / single characters / laughs / numbers, English forms as
         one word, the pills only filter, per person; M19g on the gold chat:
         no verb + 了, no pieces of planted words
     M20 The 31-sentence chat Lai was shown (2026-12-15): every word with its exact
         number of messages, none hidden for living inside a longer sentence
         (觉得, 咖啡, 晚安 …), no pieces (谢你, 马拉, 好久), no pronoun + verb
         (我知道, 你要), 好久不见 and 红糖姜茶 whole
     M21 A chat that reads like a real one, with a known answer: top 30 right
         (≥ 90 %), counts ±3 %, no pieces / pronoun + verb / link parts / units,
         set words and reduplications whole, a pet phrase's parts counted in
         full, both languages in the top 20
     M22 English words as said (2026-12-15): a stretched word stays its word
         (goood → good ≠ god), plain end doubles fold (pleasee, okk) but not inner
         ones (latte ≠ late), irregular forms join (given, sat), the AGID table
         checks the suffix rules (teasing ≠ tea, earrings ≠ ear, shoes ≠ sho),
         look-alikes apart (people, bit, left, tires), contractions never listed
     M23 The planted chat (2026-12-15, verifier V1): who says what without pieces or
         chance items, chapter words in one unit, important days (no steps, no lone
         busy days), no pronoun + 今天 phrases, burst titles, both halves of a year,
         "mostly X" in groups, no phrase beside its own longer frame
     M24 Chinese with the embedded dictionary (2026-12-15): 演唱会 / 音乐会 /
         运动会 whole, reduplications (问问 …) and names whole with exact counts,
         太好笑 ≠ 太好, 等下要开 meeting = 等下 + 要 + 开, a one-day chat cut by
         the dictionary alone (红糖姜茶 whole), 你在干嘛 whole in Our words
     M25 The reviewer's counting findings (2026-12-16, V3): a phrase frame counts
         messages (not its members summed), so it never hides a shorter phrase said
         more; who says what takes away only the shortest listed phrases holding a word
     M26 The dictionary only where there is Chinese, decoded in the Worker (2026-12-16, R1 + V3)
     M27 Labels (2026-12-16, R3): no time word / reply as a month's word or a day's topic, no
         compound cut into two labels, no 等下要开, no doubled particle, heads as typed.

   Usage:
     node tests/e2e/memcore.mjs                # strict gate (exits 1 on any failure)
     node tests/e2e/memcore.mjs --baseline     # record Phase 0 baseline without failing
     node tests/e2e/memcore.mjs --perf         # also run 123k Worker/frame-budget check
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openViewer, dropFiles, loadFixture, waitForChat, settle, makeChecker } from './harness.mjs';
import { generatePrimaryGold, generateRatioGold, generateHeldOutGold, generateOtherChat, generateLongGold, generateWordTruth, generateTemplateChat, generateNaturalWordChat, generatePlantedPairChat, generatePlantedGroupChat, addPlantedConcert, PLANTED, GOLD_TRUTH, HELD_OUT, WORD_TRUTH_GRAMMAR, generateEnglishAsSaid, generateDictProbeChat, generateOneDayChat, generateFrameCountChat, generateNestedPartChat, generateCoupleChat, generateCaseChat } from '../gen-memory-gold.mjs';

const BASELINE = process.argv.includes('--baseline');
const WITH_PERF = process.argv.includes('--perf');
const CORE_ONLY = process.argv.includes('--core-only');
const { results, check } = makeChecker();

const isZh = s => /\p{Script=Han}/u.test(s);
const isEn = s => /[a-z]/i.test(s) && !isZh(s);

function matchesAny(text, list) {
  const low = String(text || '').toLowerCase().trim();
  return list.some(g => {
    const gl = g.toLowerCase();
    return low === gl || low.includes(gl) || (gl.length >= 3 && gl.includes(low) && low.length >= Math.min(3, gl.length));
  });
}

function isJunkText(text) {
  const s = String(text || '').trim().toLowerCase();
  if (!s) return true;
  if (/^[a-z]$/.test(s)) return true;
  return GOLD_TRUTH.junkPatterns.some(re => re.test(s));
}

function dayDiff(isoA, isoB) {
  const a = Date.parse(isoA + 'T00:00:00Z');
  const b = Date.parse(isoB + 'T00:00:00Z');
  return Math.round(Math.abs(a - b) / 86400000);
}

async function openText(page, text) {
  await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(text, 'utf8') }]);
  await waitForChat(page, { timeout: 60000 });
  await settle(page, 200);
}

async function runEngines(page) {
  return page.evaluate(async coreOnly => {
    const t0 = performance.now();
    let mc = null;
    if (typeof memCore === 'function') mc = await memCore();
    const w = (coreOnly && mc) ? mc.toMemWords() : await memWords();
    const ws = (coreOnly && mc) ? mc.toWordStats() : await wordStats();
    const ch = (coreOnly && mc) ? mc.chapters() : memChapters();
    const model = memModel();
    const ms = Math.round(performance.now() - t0);
    // Extract variant resolution map (works for both old _mem.wsRaw and MemCore)
    let variantInfo = null;
    if (mc && typeof mc.canonicalOf === 'function') {
      variantInfo = { mode: 'memcore', langTokens: mc.langTokens };
    } else if (_mem.wsRaw) {
      variantInfo = { mode: 'legacy' };
    }
    return {
      ms,
      hasMemCore: !!mc,
      recurring: (w && w.recurring ? w.recurring : []).map(x => ({ text: x.text, count: x.count, months: x.months, why: x.why || '' })),
      recurringZh: mc ? mc.phrases({ mode: 'salient', lang: 'zh', k: 15 }).map(x => x.text) : (w && w.recurring ? w.recurring.filter(x => /\p{Script=Han}/u.test(x.text)).map(x => x.text) : []),
      recurringEn: mc ? mc.phrases({ mode: 'salient', lang: 'en', k: 15 }).map(x => x.text) : (w && w.recurring ? w.recurring.filter(x => /[a-z]/i.test(x.text) && !/\p{Script=Han}/u.test(x.text)).map(x => x.text) : []),
      parts: (w && w.parts ? w.parts : []).map(p => ({ kind: p.kind, label: p.label, items: p.items.map(i => i.text) })),
      monthWords: w && w.monthWord ? [...w.monthWord.values()] : [],
      wsWords: (ws && ws.all ? ws.all.words : []).map(x => ({ text: x[0], n: x[1], vars: x[2] && x[2].vars ? x[2].vars.map(v => v[0]) : [] })),
      wsPhrases: (ws && ws.all ? ws.all.phrases : []).map(x => ({ text: x[0], n: x[1], vars: x[2] && x[2].vars ? x[2].vars.map(v => v[0]) : [] })),
      wsSent: (ws && ws.all ? ws.all.sent : []).map(x => x[0]),
      chapters: ch.map(c => ({ from: _memIso(c.from), to: _memIso(c.to), rhythm: c.rhythm, words: c.words })),
      burstTopics: model.bursts.flatMap(b => b.topics || []),
      variantInfo,
    };
  }, CORE_ONLY);
}

async function checkVariants(page, groups) {
  return page.evaluate(groups => {
    const out = [];
    const hasCore = typeof memCoreReady === 'function' && !!memCoreReady();
    const core = hasCore ? memCoreReady() : null;
    const raw = _mem.wsRaw;
    for (const g of groups) {
      const roots = [];
      let merged = false;
      if (core && typeof core.canonicalOf === 'function') {
        for (const f of g.forms) roots.push(core.canonicalOf(f));
        merged = roots.every(r => r && r === roots[0]);
      } else if (raw && raw.ids) {
        for (const f of g.forms) {
          const k = typeof _wsKeyOfWord === 'function' ? _wsKeyOfWord(f) : f.toLowerCase();
          const id = raw.ids.get(k);
          roots.push(id !== undefined ? raw.words[raw.up[id]] : null);
        }
        // Special check for two-word forms like 'wah lau'
        if (!roots.every(Boolean)) {
          const ws = wordStatsReady();
          const hit = ws && ws.all.words.find(x => x[0] === g.canonical || (x[2] && x[2].key === g.canonical));
          const vars = hit && hit[2] && hit[2].vars ? hit[2].vars.map(v => v[0]) : [];
          merged = !!hit && g.forms.filter(f => f !== g.canonical).every(f => vars.includes(f));
        } else {
          merged = roots.every(r => r === roots[0]);
        }
      }
      out.push({ canonical: g.canonical, forms: g.forms, roots, merged });
    }
    return out;
  }, groups);
}

const summary = {};
const { browser, page, net, errors } = await openViewer();
await page.clock.setSystemTime(new Date(2025, 7, 1, 10, 0, 0));

console.log(`\n=== MemCore Gold Evaluation${BASELINE ? ' (PHASE 0 BASELINE)' : ''} ===`);
const gold = generatePrimaryGold();
await openText(page, gold.text);
const res1 = await runEngines(page);

/* ---- M1: Precision@15 for planted signature phrases (ZH & EN) ---- */
// Measure precision over top K where K = min(15, planted.length) per language,
// plus combined precision@15 over Our words (16 planted signatures total).
const kZh = Math.min(15, gold.truth.sigZh.length);
const kEn = Math.min(15, gold.truth.sigEn.length);
const topZh = res1.recurringZh.slice(0, 15);
const topEn = res1.recurringEn.slice(0, 15);
const topAll = res1.recurring.slice(0, 15).map(x => x.text);
const zhHitsTopK = topZh.slice(0, kZh).filter(t => matchesAny(t, gold.truth.sigZh));
const enHitsTopK = topEn.slice(0, kEn).filter(t => matchesAny(t, gold.truth.sigEn));
const zhUniqueRecall = gold.truth.sigZh.filter(g => topZh.some(t => matchesAny(t, [g]))).length / gold.truth.sigZh.length;
const enUniqueRecall = gold.truth.sigEn.filter(g => topEn.some(t => matchesAny(t, [g]))).length / gold.truth.sigEn.length;
const precZh = kZh ? zhHitsTopK.length / kZh : 0;
const precEn = kEn ? enHitsTopK.length / kEn : 0;
const allSigHits = topAll.filter(t => matchesAny(t, gold.truth.sigZh) || matchesAny(t, gold.truth.sigEn));
const precAll15 = topAll.length ? allSigHits.length / Math.min(15, topAll.length) : 0;

summary.m1_sig_zh = { precTopK: +precZh.toFixed(3), recallAt15: +zhUniqueRecall.toFixed(3), hits: zhHitsTopK.length, k: kZh, sample: topZh.slice(0, 10) };
summary.m1_sig_en = { precTopK: +precEn.toFixed(3), recallAt15: +enUniqueRecall.toFixed(3), hits: enHitsTopK.length, k: kEn, sample: topEn.slice(0, 10) };
summary.m1_all_top15 = { prec15: +precAll15.toFixed(3), hits: allSigHits.length, returned: topAll.length, sample: topAll.slice(0, 15) };

if (!BASELINE) {
  check('M1 ZH planted signatures in top 15 (precision ≥ 0.85)', precZh >= 0.85 && zhUniqueRecall >= 0.85, JSON.stringify(summary.m1_sig_zh));
  check('M1 EN planted signatures in top 15 (precision ≥ 0.85)', precEn >= 0.85 && enUniqueRecall >= 0.85, JSON.stringify(summary.m1_sig_en));
  check('M1 Combined Our words top 15 precision ≥ 0.85', precAll15 >= 0.85, JSON.stringify(summary.m1_all_top15));
}

/* ---- M2: Zero junk in Words / Phrases ---- */
const allWordsAndPhrases = [
  ...res1.recurring.map(x => ({ src: 'ourWords.rec', text: x.text })),
  ...res1.parts.flatMap(p => p.items.map(text => ({ src: `ourWords.${p.kind}:${p.label}`, text }))),
  ...res1.wsWords.slice(0, 50).map(x => ({ src: 'numbers.words', text: x.text })),
  ...res1.wsPhrases.map(x => ({ src: 'numbers.phrases', text: x.text })),
];
const junkFound = allWordsAndPhrases.filter(x => isJunkText(x.text));
summary.m2_junk = { count: junkFound.length, items: junkFound.slice(0, 10) };
if (!BASELINE) {
  check('M2 zero junk in Words / Phrases', junkFound.length === 0, JSON.stringify(summary.m2_junk));
  // M19g (2026-12-14): a verb with 了 is not a word (查了 = 查 + 了), and a
  // planted word is never shown in pieces (马拉 / 拉松, 红糖 / 姜茶, 胖胖)
  const VERB_LE = ['聊了', '看了', '查了', '记了', '问了', '去了', '买了', '吃了', '换了', '找了', '带了', '忘了', '洗了'];
  const PIECES = ['马拉', '拉松', '红糖', '姜茶', '糖姜', '红糖姜', '糖姜茶', '晚安胖', '安胖', '胖胖', '新干', '干线', '面店', '凌晨改', '楼下猫'];
  const w60 = res1.wsWords.slice(0, 60).map(x => x.text);
  summary.m19g_gold = { verbLe: w60.filter(w => VERB_LE.includes(w)), pieces: w60.filter(w => PIECES.includes(w)), ordered: res1.wsWords.every((x, i) => i === 0 || x.n <= res1.wsWords[i - 1].n), top: res1.wsWords.slice(0, 20).map(x => `${x.text} ${x.n}`) };
  check('M19g gold chat: no verb + 了 and no pieces of words in the top 60, in count order', !summary.m19g_gold.verbLe.length && !summary.m19g_gold.pieces.length && summary.m19g_gold.ordered, JSON.stringify(summary.m19g_gold));
}

/* ---- M3: Generic language phrases ranked above planted signature phrases (≤ 1 in top 15) ---- */
const allGenerics = [...gold.truth.genericZh, ...gold.truth.genericEn];
const genericInTop15 = topAll.filter(t => matchesAny(t, allGenerics));
let lastSigPos = -1;
topAll.forEach((t, i) => { if (matchesAny(t, gold.truth.sigZh) || matchesAny(t, gold.truth.sigEn)) lastSigPos = i; });
const genericAboveSig = topAll.filter((t, i) => (lastSigPos < 0 || i < lastSigPos) && matchesAny(t, allGenerics));
summary.m3_generic_above_sig = { genericInTop15: genericInTop15.length, genericAboveSig: genericAboveSig.length, items: genericInTop15 };
if (!BASELINE) {
  check('M3 generic language phrases ranked above signatures ≤ 1 in top 15', genericInTop15.length <= 1 && genericAboveSig.length <= 1, JSON.stringify(summary.m3_generic_above_sig));
}

/* ---- M5: Spelling variants merged (≥ 90%) ---- */
const varRes = await checkVariants(page, gold.truth.variantGroups);
const varMerged = varRes.filter(x => x.merged).length;
const varRate = varMerged / varRes.length;
summary.m5_variants = { merged: varMerged, total: varRes.length, rate: +varRate.toFixed(3), failed: varRes.filter(x => !x.merged).map(x => x.canonical) };
if (!BASELINE) {
  check('M5 spelling variants merged ≥ 90%', varRate >= 0.9, JSON.stringify(summary.m5_variants));
}

/* ---- M6: Planted chapter boundaries found within ±3 days (≥ 80%) ---- */
const detectedBounds = res1.chapters.slice(1).map(c => c.from);
const chMatches = gold.truth.chapterBoundaries.map(want => {
  let bestDiff = Infinity, bestFound = null;
  for (const f of detectedBounds) {
    const d = dayDiff(want, f);
    if (d < bestDiff) { bestDiff = d; bestFound = f; }
  }
  return { want, found: bestFound, diffDays: bestDiff, ok: bestDiff <= 3 };
});
const chRate = chMatches.filter(x => x.ok).length / chMatches.length;
summary.m6_chapters = { matched: chMatches.filter(x => x.ok).length, total: chMatches.length, rate: +chRate.toFixed(3), detected: detectedBounds, details: chMatches };
if (!BASELINE) {
  check('M6 planted chapter boundaries found within ±3 days ≥ 80%', chRate >= 0.8, JSON.stringify(summary.m6_chapters));
}

/* ---- M7: Determinism (100%) ---- */
await openText(page, gold.text);
const res2 = await runEngines(page);
const detPayload = r => JSON.stringify({
  recurring: r.recurring,
  recurringZh: r.recurringZh,
  recurringEn: r.recurringEn,
  parts: r.parts,
  wsWords: r.wsWords.slice(0, 30),
  wsPhrases: r.wsPhrases.slice(0, 15),
  chapters: r.chapters,
});
const deterministic = detPayload(res1) === detPayload(res2);
summary.m7_determinism = deterministic;
if (!BASELINE) {
  check('M7 determinism: identical output across runs', deterministic);
}

/* ---- M15: Story and Today's picks after the first are typical moments of
   the month, not its outliers (2026-12-12 review: MMR added a centrality of
   about 1/60 to a similarity of 0–1, so from the second pick on it chose what
   was least like the rest — picks 3–5 sat at the 56th / 74th / 90th
   percentile). Judged by the test's own measure, independent of the engine:
   TF-IDF over the browser's word segmenter, a message's typicality = the mean
   of its three highest cosines to the other candidates of that month. ---- */
const typicality = await page.evaluate(async () => {
  const mc = await memCore();
  const model = memModel();
  const seg = new Intl.Segmenter('zh', { granularity: 'word' });
  const toks = s => { const out = []; for (const g of seg.segment(String(s || '').toLowerCase())) if (g.isWordLike) out.push(g.segment); return out; };
  const months = [];
  for (const y of model.years) for (const mon of y.months) if (mon.quotePool && mon.quotePool.length > 5) months.push(mon.quotePool);
  const df = new Map();
  let nDocs = 0;
  for (const pool of months) for (const i of pool) { nDocs++; for (const w of new Set(toks(state.messages[i].text))) df.set(w, (df.get(w) || 0) + 1); }
  const vec = i => {
    const tf = new Map();
    for (const w of toks(state.messages[i].text)) tf.set(w, (tf.get(w) || 0) + 1);
    let n = 0;
    for (const [w, c] of tf) { const v = c * Math.log(1 + nDocs / (df.get(w) || 1)); tf.set(w, v); n += v * v; }
    n = Math.sqrt(n) || 1;
    for (const [w, v] of tf) tf.set(w, v / n);
    return tf;
  };
  const cos = (a, b) => { let s = 0; for (const [w, v] of a) { const u = b.get(w); if (u) s += v * u; } return s; };
  const pcts = [];
  for (const pool of months) {
    const vs = pool.map(vec);
    const typ = vs.map((v, i) => { const sims = vs.map((u, j) => (i === j ? -1 : cos(v, u))).sort((a, b) => b - a); return (sims[0] + sims[1] + sims[2]) / 3; });
    const order = typ.map((t, i) => i).sort((a, b) => typ[b] - typ[a]);
    const pct = i => 100 * order.indexOf(i) / Math.max(1, pool.length - 1);
    const picks = mc.salientMoments(pool, 5);
    picks.slice(1).forEach(ix => pcts.push(pct(pool.indexOf(ix))));
  }
  return { months: months.length, picks: pcts.length, meanPct: +(pcts.reduce((s, x) => s + x, 0) / Math.max(1, pcts.length)).toFixed(1) };
});
summary.m15_moments = typicality;
if (!BASELINE) {
  check('M15 picks 2–5 are typical moments of their month (mean typicality percentile ≤ 50)', typicality.picks > 0 && typicality.meanPct <= 50, JSON.stringify(typicality));
}

/* ---- M16: one tokeniser — topics() reads the words MemCore learnt (2026-12-12
   review: topics() and salientMoments() re-cut Chinese with the browser's
   segmenter, which splits 红糖姜茶 into 红糖|姜|茶, so a burst title or a
   moment's meaning could never use 24 of the engine's top 200 Chinese words).
   2024 has extra 红糖姜茶 (planted). 2026-12-15 (verifier V1 #5): that 红糖姜茶 came FIRST
   for 2024 was the weak prior (α0 = 200) at work — it crushed every word said only in the
   range, and 2024 holds the apartment chapter (书架 137 messages there, 0 elsewhere, against
   红糖姜茶 93 / 37). Every sound measure (α0 = 1000, α0 = the whole chat, G²) ranks the
   chapter first, so the check now asks the true order: 2024's top 5 are planted chapter words,
   and the first word that is no chapter's is 红糖姜茶, whole (no 红糖 / 姜茶 / 姜 / 茶 anywhere). ---- */
const topics2024 = await page.evaluate(async () => {
  const mc = await memCore();
  return mc.topics([_memDayNo(2024, 0, 1), _memDayNo(2024, 11, 31)], 12);
});
summary.m16_topics = topics2024;
if (!BASELINE) {
  const chWords = new Set(GOLD_TRUTH.chapters.flatMap(c => [...c.zh, ...c.en]));
  const top5 = topics2024.slice(0, 5), firstOther = topics2024.find(w => !chWords.has(w));
  const pieces = topics2024.filter(w => ['红糖', '姜茶', '姜', '茶'].includes(w));
  check('M16 topics() names a word the engine learnt (红糖姜茶 in 2024, after the year\'s chapter words)',
    top5.length === 5 && top5.every(w => chWords.has(w)) && firstOther === '红糖姜茶' && pieces.length === 0,
    JSON.stringify(topics2024));
}

/* ---- M17: the "why" lines say only what was measured (2026-12-12 review:
   "我先走了 — 7,088× more than everyday Chinese", "updated — 22,347×": a
   per-message rate over a per-word one, and a floor for every word outside
   the prior's 5,000). No shown multiple above 100; no phrase compared with
   "everyday" language (no measured rate exists for phrases). ---- */
async function whyLines() {
  return page.evaluate(async () => {
    const mc = await memCore();
    const ow = mc.toMemWords('all'), ws = mc.toWordStats('all');
    const out = [];
    for (const r of ow.recurring) out.push({ src: 'rec', text: r.text, why: r.why || '' });
    for (const p of ow.parts) for (const it of p.items) out.push({ src: p.kind, text: it.text, why: it.why || '' });
    for (const w of ws.all.words) out.push({ src: 'words', text: w[0], why: (w[2] && w[2].why) || '' });
    for (const w of ws.all.phrases) out.push({ src: 'phrases', text: w[0], why: (w[2] && w[2].why) || '' });
    return out;
  });
}
function whyFindings(lines) {
  const big = [];
  for (const l of lines) for (const m of String(l.why).matchAll(/([\d,]+(?:\.\d+)?)×|([\d,]+(?:\.\d+)?) 倍/g)) {
    const x = parseFloat((m[1] || m[2]).replace(/,/g, ''));
    if (x > 100) big.push(`${l.text}: ${l.why}`);
  }
  const phraseVsLang = lines.filter(l => (l.src === 'rec' || l.src === 'phrases') && /everyday|日常/.test(l.why)).map(l => `${l.text}: ${l.why}`);
  return { lines: lines.length, big: big.slice(0, 6), bigN: big.length, phraseVsLang: phraseVsLang.slice(0, 6), phraseVsLangN: phraseVsLang.length };
}
const whyGold = whyFindings(await whyLines());
summary.m17_why_gold = whyGold;
if (!BASELINE) {
  check('M17 why lines: no multiple above 100, no phrase "more than everyday" (gold)', whyGold.bigN === 0 && whyGold.phraseVsLangN === 0, JSON.stringify(whyGold));
}

/* ---- M3h: everyday phrases the hand list does not know (2026-12-12 review).
   Alone, the language prior cannot tell 我先走了 from a nickname: reported,
   not gated (the honest state). With another of the reader's chats kept on
   the device (R4, at the end of this file) it is gated. ---- */
const heldOut = generateHeldOutGold();
await openText(page, heldOut.text);
const resH = await runEngines(page);
const heldList = [...HELD_OUT.genericZh, ...HELD_OUT.genericEn];
const topH = resH.recurring.slice(0, 15).map(x => x.text);
summary.m3h_alone = {
  genericInTop15: topH.filter(t => matchesAny(t, heldList)),
  sigInTop15: topH.filter(t => matchesAny(t, gold.truth.sigZh) || matchesAny(t, gold.truth.sigEn)).length,
};
const whyHeld = whyFindings(await whyLines());
summary.m17_why_heldout = whyHeld;
if (!BASELINE) {
  check('M17 why lines: no multiple above 100, no phrase "more than everyday" (held-out)', whyHeld.bigN === 0 && whyHeld.phraseVsLangN === 0, JSON.stringify(whyHeld));
}
await openText(page, gold.text);
await runEngines(page);

/* ---- M8: ✕ hide propagation across EVERY surface (< 100 ms re-rank) ---- */
const hideTargets = ['old library', '老地方见', '阿胖'];
const hideRes = await page.evaluate(async ([targets, coreOnly]) => {
  // Warm Memories surfaces before clicking ✕ so rerankMs measures re-rank latency, not cold session/lunar init
  if (!coreOnly) {
    memYearMore(memYearData(2024));
    memDailyCandidates(memModel(), new Date(2025, 7, 1));
  }
  const t0 = performance.now();
  await changeCorrections(c => {
    for (const w of targets) c.words[w.toLowerCase()] = Date.now();
  });
  // Measure re-rank time (should be < 100 ms without rebuilding Worker)
  const t1 = performance.now();
  let w, ws, ch, yr, daily;
  if (coreOnly && typeof memCore === 'function') {
    const mc = await memCore();
    w = mc.toMemWords();
    ws = mc.toWordStats();
    ch = mc.chapters();
    yr = { words: mc.words({ year: 2024, k: 10 }), months: [] };
    daily = { said: [] };
  } else {
    w = await memWords();
    ws = await wordStats();
    ch = memChapters();
    yr = memYearMore(memYearData(2024));
    daily = memDailyCandidates(memModel(), new Date(2025, 7, 1));
  }
  const rerankMs = +(performance.now() - t1).toFixed(1);
  const totalMs = +(performance.now() - t0).toFixed(1);
  const model = memModel();
  const hasAny = list => list.some(s => targets.some(t => String(s || '').toLowerCase().includes(t.toLowerCase())));
  const leaks = [];
  if (hasAny((w.recurring || []).map(x => x.text))) leaks.push('ourWords.recurring');
  if (hasAny((w.parts || []).flatMap(p => p.items.map(i => i.text)))) leaks.push('ourWords.parts');
  if (hasAny(w.monthWord ? [...w.monthWord.values()] : [])) leaks.push('story.monthWord');
  if (hasAny((ws.all.words || []).map(x => x[0]))) leaks.push('numbers.words');
  if (hasAny((ws.all.phrases || []).map(x => x[0]))) leaks.push('numbers.phrases');
  if (hasAny(ch.flatMap(c => c.words || []))) leaks.push('chapters.words');
  if (!coreOnly && hasAny(model.bursts.flatMap(b => b.topics || []))) leaks.push('bursts.topics');
  if (hasAny((yr.words || []).map(x => x.text))) leaks.push('yearReview.words');
  if (hasAny((yr.months || []).map(x => x.word))) leaks.push('yearReview.months');
  if (hasAny((daily.said || []).map(x => x.phrase))) leaks.push('daily.said');
  return { rerankMs, totalMs, leaks };
}, [hideTargets, CORE_ONLY]);
summary.m8_hide = hideRes;
if (!BASELINE) {
  check('M8 ✕ hides word/phrase from EVERY surface', hideRes.leaks.length === 0, JSON.stringify(hideRes));
  check('M8 ✕ re-ranks in < 100 ms without full rebuild', hideRes.rerankMs < 100, `${hideRes.rerankMs} ms`);
}

/* ---- M4: Mixed-language ratios (90/10, 70/30, 50/50, 25/75) ---- */
summary.m4_ratios = {};
for (const [zhPct, enPct] of [[90, 10], [70, 30], [50, 50], [25, 75]]) {
  const rg = generateRatioGold(zhPct, enPct);
  await openText(page, rg.text);
  const rr = await runEngines(page);
  const top30Words = rr.wsWords.slice(0, 30).map(x => x.text);
  const enInWords30 = top30Words.filter(isEn).length;
  const enShareWords30 = top30Words.length ? enInWords30 / top30Words.length : 0;
  const top15Rec = rr.recurring.slice(0, 15).map(x => x.text);
  const enInRec15 = top15Rec.filter(isEn).length;
  const enShareRec15 = top15Rec.length ? enInRec15 / top15Rec.length : 0;
  const ordered = rr.wsWords.every((x, i) => i === 0 || x.n <= rr.wsWords[i - 1].n);
  if (!BASELINE) check(`M4 words in count order at ${zhPct}/${enPct} (whatever the language)`, ordered && top30Words.length >= 20, JSON.stringify(rr.wsWords.slice(0, 12).map(x => `${x.text} ${x.n}`)));
  summary.m4_ratios[`${zhPct}/${enPct}`] = {
    ordered,
    wordsTop30Count: top30Words.length,
    enInWords30,
    enShareWords30: +enShareWords30.toFixed(3),
    recTop15Count: top15Rec.length,
    enInRec15,
    enShareRec15: +enShareRec15.toFixed(3),
  };
  if (!BASELINE && zhPct === 70 && enPct === 30) {
    check('M4 English share in top 15 Our words at 70/30 is 20%–40%', enShareRec15 >= 0.20 && enShareRec15 <= 0.40, JSON.stringify(summary.m4_ratios['70/30']));
  }
}

/* ---- M11: a unit after a number, and a number said as a word, are not words
   of the chat (2026-12-12: the README chat's Numbers board showed "min" and
   "two" in its top 15 after MemCore dropped the hand stop list). The unit is
   found by behaviour — nearly always right after a number — not by a list. ---- */
if (!BASELINE) {
  const lines = [];
  const units = ['min', 'mins', 'pm', 'km', 'kg'];
  const nums = ['two', 'three', 'five', 'ten'];
  for (let d = 0; d < 120; d++) {
    const dt = new Date(Date.UTC(2025, 0, 1 + d, 9));
    const ts = `[${dt.getUTCDate()}/${dt.getUTCMonth() + 1}/${dt.getUTCFullYear()}, 09:${String(d % 60).padStart(2, '0')}:00]`;
    const u = units[d % units.length], n = nums[d % nums.length];
    lines.push(`${ts} Ann: leaving in ${5 + (d % 20)} ${u}, ${n} stops before the bakery`);
    lines.push(`${ts} Bo: ok the croissant queue is ${3 + (d % 9)} ${u} long`);
  }
  await openText(page, lines.join('\n') + '\n');
  const ur = await runEngines(page);
  const top = ur.wsWords.slice(0, 15).map(x => x.text.toLowerCase());
  const leaked = top.filter(w => units.includes(w) || nums.includes(w));
  summary.m11_units = { top, leaked };
  check('M11 units after numbers and number words are not top words', leaked.length === 0 && top.includes('croissant'), JSON.stringify(summary.m11_units));
}

/* ---- M12: when the Worker fails after it was started (script error, out of
   memory), the main-thread fallback still has the chat to work on (2026-12-12
   review: the arrays had been transferred to the Worker, so the fallback ran
   on empty data and every Memories page stayed empty for the session). ---- */
if (!BASELINE) {
  await page.evaluate(() => {
    window.__realWorker = window.Worker;
    window.Worker = class {
      postMessage(data, xfer) {
        // A real postMessage with a transfer list detaches those buffers here.
        try { structuredClone(data, { transfer: xfer || [] }); } catch (_) { /* nothing to detach */ }
        setTimeout(() => { if (this.onerror) this.onerror(new Event('error')); }, 0);
      }
      terminate() {}
    };
  });
  const lines = [];
  for (let d = 0; d < 60; d++) {
    const dt = new Date(Date.UTC(2025, 2, 1 + d, 10));
    const ts = `[${dt.getUTCDate()}/${dt.getUTCMonth() + 1}/${dt.getUTCFullYear()}, 10:00:00]`;
    lines.push(`${ts} Ann: the lighthouse walk again tomorrow?`);
    lines.push(`${ts} Bo: lighthouse walk yes, bring the thermos`);
  }
  await openText(page, lines.join('\n') + '\n');
  const fr = await runEngines(page);
  await page.evaluate(() => { window.Worker = window.__realWorker; });
  const fw = fr.wsWords.map(x => x.text.toLowerCase());
  summary.m12_fallback = { words: fw.slice(0, 8), recurring: fr.recurring.length };
  check('M12 a failed Worker falls back to the whole chat, not an empty one', fw.includes('lighthouse') && fw.includes('thermos'), JSON.stringify(summary.m12_fallback));
}

/* ---- M13: Story and Today choose a day's central Chinese message by its
   meaning, as they do for English (2026-12-12 review: salientMoments read a
   whole run of Han characters as one token, found no vector for it, and fell
   back to the order the messages came in). ---- */
if (!BASELINE) {
  const food = ['今晚去吃火锅吧', '火锅店排队好久', '想吃火锅了', '周末火锅约起来', '那家火锅很辣', '火锅配啤酒最好'];
  const study = ['明天考试复习了吗', '复习资料发我一下', '考试太难了'];
  const lines = [];
  for (let d = 0; d < 120; d++) {
    const dt = new Date(Date.UTC(2025, 0, 1 + d, 12));
    const ts = `[${dt.getUTCDate()}/${dt.getUTCMonth() + 1}/${dt.getUTCFullYear()}, 12:00:00]`;
    lines.push(`${ts} Ann: ${food[d % food.length]}`);
    lines.push(`${ts} Bo: ${study[d % study.length]}`);
    lines.push(`${ts} Ann: ${food[(d + 3) % food.length]}`);
  }
  await openText(page, lines.join('\n') + '\n');
  const pick = await page.evaluate(async ({ food, study }) => {
    const mc = await memCore();
    const msgs = state.messages;
    const idx = t => msgs.findIndex(m => m.text === t);
    // Two study messages first, then five about hot pot: the centre is hot pot.
    const cand = [idx(study[0]), idx(study[1]), ...food.slice(0, 5).map(idx)];
    const got = mc.salientMoments(cand, 2).map(i => msgs[i].text);
    return { got, dim: mc.vecDim || null };
  }, { food, study });
  summary.m13_zh_moments = pick;
  // The first pick is the centre; the second is meant to differ (MMR keeps the
  // day from being three of the same), so only the first is asserted.
  check('M13 Chinese moments chosen by meaning (the centre, not the first in line)', pick.got.length === 2 && food.includes(pick.got[0]), JSON.stringify(pick));
}

/* ---- M14: the English / 中文 pill on Our words filters that page only
   (2026-12-12 review: it replaced the shared word list, so Today's "first
   time you said" lens drew only English phrases for the rest of the day). ---- */
if (!BASELINE) {
  const rg = generateRatioGold(70, 30);
  await openText(page, rg.text);
  await runEngines(page);
  await page.evaluate(() => openAnalytics('words'));
  const pill = page.locator('[data-mem-words-lang="en"]');
  await pill.waitFor({ timeout: 30000 });
  await pill.click();
  await settle(page, 200);
  const leak = await page.evaluate(() => {
    const shared = memWordsReady();
    const shown = [...document.querySelectorAll('#an-body .mem-wrow, #an-body .mem-wtop')].map(e => e.textContent).join(' ');
    return {
      sharedHasZh: !!(shared && shared.recurring.some(x => /\p{Script=Han}/u.test(x.text))),
      pageHasZh: /\p{Script=Han}/u.test(shown),
      pageRows: document.querySelectorAll('#an-body .mem-wrow').length,
    };
  });
  await page.evaluate(() => { if (typeof closeAnalytics === 'function') closeAnalytics(); });
  summary.m14_lang_pill = leak;
  check('M14 the English pill filters Our words only; the shared list keeps Chinese', leak.sharedHasZh && !leak.pageHasZh && leak.pageRows > 0, JSON.stringify(leak));
}

/* ---- M3h (gated): with another of Mei Ling's chats kept on this device —
   the same everyday phrases, with someone else — those phrases are her
   language, not this chat's: at most one in the top 15 of Our words, and the
   signatures stay (R4: "your other chats" as background, Monroe et al. 2008
   between this chat and the others). The ✕ hides of M8 are undone first. ---- */
if (!BASELINE) {
  await page.evaluate(async targets => {
    await changeCorrections(c => { for (const w of targets) delete c.words[w.toLowerCase()]; });
  }, hideTargets);
  const other = generateOtherChat();
  await openText(page, other.text);
  await runEngines(page);
  const otherId = await page.evaluate(() => state.chatId);
  const kept = await page.evaluate(async () => {
    if (typeof _chatCountsKept !== 'function') return false;
    for (let i = 0; i < 50 && !(await _chatCountsKept(state.chatId)); i++) await new Promise(r => setTimeout(r, 100));
    return _chatCountsKept(state.chatId);
  });
  await openText(page, heldOut.text);
  const resB = await runEngines(page);
  const bgB = await page.evaluate(async () => (await memCore()).toMemWords().bg);
  const topB = resB.recurring.slice(0, 15).map(x => x.text);
  const whyB = resB.recurring.slice(0, 15).map(x => `${x.text}: ${x.why}`);
  summary.m3h_with_other_chat = {
    kept, bg: bgB,
    genericInTop15: topB.filter(t => matchesAny(t, heldList)),
    sigInTop15: topB.filter(t => matchesAny(t, gold.truth.sigZh) || matchesAny(t, gold.truth.sigEn)).length,
    top15: whyB,
  };
  const m3h = summary.m3h_with_other_chat;
  check('M3h the other kept chat is used as background (and Our words says so)', !!(bgB && bgB.used && bgB.chats >= 1), JSON.stringify(bgB));
  check('M3h held-out everyday phrases ≤ 1 in top 15 with another kept chat as background', m3h.genericInTop15.length <= 1, JSON.stringify(m3h));
  check('M3h signatures stay (≥ 12 of top 15) with another kept chat as background', m3h.sigInTop15 >= 12, JSON.stringify(m3h));
  // What the manual promises: removing a chat from the list (✕) removes its
  // counts with its text, and it is no longer anyone's background.
  const gone = await page.evaluate(async id => {
    await forgetChatText(id);
    const rec = await _txRun('readonly', (st, done) => { st.get(id).onsuccess = e => done(e.target.result || null); }, 'counts');
    const others = await otherChatCounts(state.chatId, _mcPeopleKey(), 300);
    return { countsLeft: !!rec, stillBackground: others.some(r => r.chatId === id) };
  }, otherId);
  summary.m3h_forget = gone;
  check('M3h ✕ on a kept chat removes its counts too (no longer a background)', !gone.countsLeft && !gone.stillBackground, JSON.stringify(gone));
}

/* ---- M18: chapters of 25 years (2026-12-12 review: "≤ 9 cuts" was reached by
   raising the penalty until the optimal partition collapsed — 39 planted
   topic shifts gave 1 cut, a first chapter of 24 years, and 645 ms). Now:
   PELT once, then the best ≤ 10 chapters over PELT's cut points (segment
   neighbourhood DP). At least 8 chapters, ≥ 80 % of the cuts within ±7 days
   of a planted shift. ---- */
if (!BASELINE) {
  const long = generateLongGold();
  await openText(page, long.text);
  const lr = await runEngines(page);
  const cuts = lr.chapters.slice(1).map(c => c.from);
  const near = cuts.filter(f => long.bounds.some(b => dayDiff(b, f) <= 7));
  const lt = await page.evaluate(() => (_mc.raw && _mc.raw.timings) || null);
  summary.m18_long = { chapters: lr.chapters.length, cuts, near: near.length, timings: lt };
  check('M18 25 years: ≥ 8 chapters, ≥ 80 % of cuts within ±7 days of a planted shift', lr.chapters.length >= 8 && near.length >= 0.8 * cuts.length, JSON.stringify(summary.m18_long));
}

/* ---- M19: "What you say most" (2026-12-14, Lai: one list, Chinese and English
   together, strictly by how many messages say each word; 3- and 4-character
   words whole; no pieces of words, no grammar words, no single characters;
   English forms as one word). A chat put together from known pieces, so the
   right list is exactly known (tests/gen-memory-gold.mjs generateWordTruth). ---- */
if (!BASELINE) {
  const wt = generateWordTruth();
  await openText(page, wt.text);
  const got = await page.evaluate(async people => {
    const mc = await memCore();
    const ws = await wordStats();
    const row = w => ({ w: w.head, n: w.count, lang: w.lang });
    const gi = people.map(p => mc.shownNames.indexOf(p));
    return {
      all: mc.words({ k: 60 }).map(row),
      zh: mc.words({ lang: 'zh', k: 60 }).map(row),
      en: mc.words({ lang: 'en', k: 60 }).map(row),
      board: ws.all.words.map(x => ({ w: x[0], n: x[1] })),
      by: gi.map(g => (g >= 0 ? mc.words({ person: g, k: 15 }).map(row) : [])),
    };
  }, wt.people);
  const T = wt.truth;
  const famOf = w => Object.entries(T.families).find(([, f]) => f.forms.includes(String(w).toLowerCase()));
  const keyOf = w => { const f = famOf(w); return f ? f[0] : w; };
  const truthN = new Map(T.all.map(x => [x.key, x.n]));
  const nonIncreasing = arr => arr.every((x, i) => i === 0 || x.n <= arr[i - 1].n);
  const G = WORD_TRUTH_GRAMMAR;
  const junkSet = new Set([...G.zh, ...G.en, ...G.chars, ...G.laughs, ...G.numbers.flatMap(s => s.split(' ')), '点', 'km']);
  const top20 = got.all.slice(0, 20).map(x => keyOf(x.w));
  const truth20 = T.all.slice(0, 20).map(x => x.key);
  const p20 = top20.filter(k => truth20.includes(k)).length / 20;
  const countErr = got.all.slice(0, 40).filter(x => truthN.has(keyOf(x.w))).map(x => ({ w: x.w, got: x.n, truth: truthN.get(keyOf(x.w)) }))
    .filter(x => Math.abs(x.got - x.truth) > Math.max(2, 0.03 * x.truth));
  const frags = got.all.filter(x => T.fragments.includes(x.w)).map(x => x.w);
  const junk = got.all.filter(x => junkSet.has(String(x.w).toLowerCase()) || [...String(x.w)].length < 2).map(x => x.w);
  const famRows = Object.entries(T.families).map(([k, f]) => ({ k, rows: got.all.filter(x => keyOf(x.w) === k).map(x => x.w), display: f.display }));
  const famOk = famRows.every(f => f.rows.length === 1 && f.rows[0].toLowerCase() === f.display);
  const zhOnly = got.all.filter(x => /\p{Script=Han}/u.test(x.w)).map(x => x.w);
  const enOnly = got.all.filter(x => !/\p{Script=Han}/u.test(x.w)).map(x => x.w);
  const pillOk = JSON.stringify(got.zh.map(x => x.w).slice(0, zhOnly.length)) === JSON.stringify(zhOnly.slice(0, got.zh.length))
    && JSON.stringify(got.en.map(x => x.w).slice(0, enOnly.length)) === JSON.stringify(enOnly.slice(0, got.en.length));
  const perPerson = wt.people.map((p, i) => {
    const tr = T.by[p].slice(0, 10).map(x => x.key);
    const g10 = (got.by[i] || []).slice(0, 10).map(x => keyOf(x.w));
    return { p, prec10: g10.filter(k => tr.includes(k)).length / 10, ordered: nonIncreasing(got.by[i] || []), top: (got.by[i] || []).slice(0, 6).map(x => `${x.w} ${x.n}`) };
  });
  summary.m19_most_said = {
    top: got.all.slice(0, 24).map(x => `${x.w} ${x.n}`), truth: T.all.slice(0, 24).map(x => `${x.word} ${x.n}`),
    p20, countErr, frags, junk, famRows, pillOk, perPerson,
  };
  check('M19 most said: the list is in count order (engine and Numbers board)', nonIncreasing(got.all) && nonIncreasing(got.board) && got.all.length >= 30, JSON.stringify(summary.m19_most_said.top));
  check('M19 most said: Chinese and English in one list, the right top 20 (≥ 90 %)', p20 >= 0.9 && zhOnly.length >= 8 && enOnly.length >= 8, JSON.stringify({ p20, top: summary.m19_most_said.top, truth: summary.m19_most_said.truth }));
  check('M19 most said: each count is the number of messages (±3 %)', countErr.length === 0, JSON.stringify(countErr));
  check('M19 most said: 3- and 4-character words whole, no pieces of them', frags.length === 0 && ['马拉松', '红糖姜茶', '晚安胖胖', '小土豆'].every(w => got.all.some(x => x.w === w)), JSON.stringify(frags));
  check('M19 most said: no grammar words, single characters, laughs or numbers', junk.length === 0, JSON.stringify(junk));
  check('M19 most said: English forms are one word, shown as said most', famOk, JSON.stringify(famRows));
  check('M19 most said: the 中文 / English pills only filter the same list', pillOk, JSON.stringify({ zh: got.zh.slice(0, 8).map(x => x.w), en: got.en.slice(0, 8).map(x => x.w) }));
  check('M19 most said: each person\'s list is theirs, in count order (≥ 90 % of the top 10)', perPerson.every(p => p.ordered && p.prec10 >= 0.9), JSON.stringify(perPerson));
}

/* ---- M20: the 31-sentence chat Lai was shown (2026-12-15). Lai: "谢谢 is said
   together, so it is a word however complex the sentence; 谢谢了 is 谢谢 + 了".
   The plain count of every 2–4-character run lists 谢你 / 马拉 / 拉松; the engine of
   2026-12-14 hid 27 real words because they mostly lived inside one sentence.
   Every word here must be listed with its exact number of messages. ---- */
if (!BASELINE) {
  const tc = generateTemplateChat();
  await openText(page, tc.text);
  const got = await page.evaluate(async () => {
    const mc = await memCore();
    return mc.words({ k: 200 }).map(w => ({ w: w.head, n: w.count }));
  });
  const T = tc.truth;
  const at = new Map(got.map(x => [x.w.toLowerCase(), x.n]));
  const nonIncreasing = arr => arr.every((x, i) => i === 0 || x.n <= arr[i - 1].n);
  const wrong = T.words.filter(x => at.get(x.key) !== x.n).map(x => ({ w: x.key, got: at.has(x.key) ? at.get(x.key) : 'missing', truth: x.n }));
  const bad = got.filter(x => T.mustNot.includes(x.w)).map(x => `${x.w} ${x.n}`);
  const wholeOk = ['好久不见', '红糖姜茶'].every(w => at.get(w) === T.words.find(x => x.key === w).n);
  summary.m20_template = { top: got.slice(0, 40).map(x => `${x.w} ${x.n}`), wrong, bad };
  check('M20 the 31-sentence chat: every word listed with its exact number of messages (觉得, 咖啡, 晚安 … not hidden)', wrong.length === 0, JSON.stringify(wrong));
  check('M20 the 31-sentence chat: no pieces (谢你, 马拉, 好久 …) and no pronoun + verb (我知道, 你要 …)', bad.length === 0, JSON.stringify(bad));
  check('M20 the 31-sentence chat: 好久不见 and 红糖姜茶 whole, with their counts', wholeOk, JSON.stringify({ 好久不见: at.get('好久不见'), 红糖姜茶: at.get('红糖姜茶'), 好久: at.get('好久'), 红糖: at.get('红糖') }));
  check('M20 the 31-sentence chat: in count order', nonIncreasing(got), JSON.stringify(summary.m20_template.top));
}

/* ---- M21: what you say most on a chat that reads like a real one (2026-12-15).
   Every word in many sentences, with a pet phrase, pronoun + verb, set words,
   reduplications, particles, the chat's own words, English inside Chinese,
   English forms, contractions, Coffee / coffee, emoji after words, @mentions,
   links, units and laughs; the answer is known exactly. ---- */
if (!BASELINE) {
  const nc = generateNaturalWordChat();
  await openText(page, nc.text);
  const got = await page.evaluate(async () => {
    const mc = await memCore();
    return mc.words({ k: 200 }).map(w => ({ w: w.head, n: w.count }));
  });
  const T = nc.truth;
  const famOf = w => Object.entries(T.families).find(([, f]) => f.forms.includes(w));
  const keyOf = w => { const l = String(w).toLowerCase(); const f = famOf(l); return f ? f[0] : l; };
  const truthN = new Map(T.all.map(x => [x.key, x.n]));
  const nonIncreasing = arr => arr.every((x, i) => i === 0 || x.n <= arr[i - 1].n);
  const cut30 = T.all[29].n;   // ties at the 30th place count as right
  const top30 = got.slice(0, 30);
  const p30 = top30.filter(x => (truthN.get(keyOf(x.w)) || 0) >= cut30).length / 30;
  const countErr = got.slice(0, 40).filter(x => truthN.has(keyOf(x.w))).map(x => ({ w: x.w, got: x.n, truth: truthN.get(keyOf(x.w)) }))
    .filter(x => Math.abs(x.got - x.truth) > Math.max(2, 0.03 * x.truth));
  const bad = got.filter(x => T.mustNot.includes(String(x.w).toLowerCase())).map(x => `${x.w} ${x.n}`);
  const byKey = new Map(got.map(x => [keyOf(x.w), x.n]));
  const near = (w) => byKey.has(w) && Math.abs(byKey.get(w) - truthN.get(w)) <= Math.max(2, 0.03 * truthN.get(w));
  const wholeMiss = T.whole.filter(w => !near(w)).map(w => ({ w, got: byKey.has(w) ? byKey.get(w) : 'missing', truth: truthN.get(w) }));
  const petMiss = T.pet.parts.filter(w => !near(w)).map(w => ({ w, got: byKey.has(w) ? byKey.get(w) : 'missing', truth: truthN.get(w) }));
  const top20 = got.slice(0, 20);
  const zh20 = top20.filter(x => isZh(x.w)).length, en20 = top20.filter(x => isEn(x.w)).length;
  const missed30 = T.all.slice(0, 30).filter(x => !top30.some(g => keyOf(g.w) === x.key)).map(x => `${x.word} ${x.n}`);
  summary.m21_natural = {
    top: got.slice(0, 40).map(x => `${x.w} ${x.n}`), truth: T.all.slice(0, 40).map(x => `${x.word} ${x.n}`),
    p30, missed30, countErr, bad, wholeMiss, petMiss, zh20, en20,
  };
  check('M21 a chat like a real one: the right top 30 (≥ 90 %)', p30 >= 0.9, JSON.stringify({ p30, missed30, top: summary.m21_natural.top.slice(0, 30) }));
  check('M21 a chat like a real one: each count is the number of messages (±3 %, top 40)', countErr.length === 0, JSON.stringify(countErr));
  check('M21 a chat like a real one: no pieces, pronoun + verb, link parts or units', bad.length === 0, JSON.stringify(bad));
  check('M21 a chat like a real one: set words, reduplications and the chat\'s own words whole', wholeMiss.length === 0, JSON.stringify(wholeMiss));
  check('M21 a chat like a real one: a pet phrase\'s parts (晚安, 胖胖) listed with their full counts', petMiss.length === 0, JSON.stringify(petMiss));
  check('M21 a chat like a real one: Chinese and English both in the top 20, in count order', zh20 >= 3 && en20 >= 3 && nonIncreasing(got), JSON.stringify({ zh20, en20, top20: top20.map(x => `${x.w} ${x.n}`) }));
}

/* ---- M22: English words as said (2026-12-15, A2's measurement). A stretched
   word stays its word (good 8 + goood 3 + god 4 was "god 15"; soon → son;
   sweet → swet); a plain double at the end folds (pleasee, sorryy, okk), one
   inside a word does not (latte ≠ late); give / gave / given and sit / sat
   are one word; changed → change; the AGID inflection table checks the
   suffix rules (teasing ≠ tea; earrings → earring, not ear; shoes → shoe,
   not sho); people ≠ person, bit ≠ bite, left ≠ leave, tires ≠ tired,
   news ≠ new, glasses ≠ glass; spoken contractions (ima, hes, wont, couldve,
   tryna, kinda …) are grammar, never listed. Every count is exact. A head is
   a spelling the chat typed, the one typed most (yesss, pizza partyyy;
   never yess or soo tired). ---- */
if (!BASELINE) {
  const es = generateEnglishAsSaid();
  await openText(page, es.text);
  const got = await page.evaluate(async () => {
    const mc = await memCore();
    return mc.words({ k: 300 }).map(w => ({ w: String(w.head).toLowerCase(), n: w.count }));
  });
  const T = es.truth;
  const at = new Map(got.map(x => [x.w, x.n]));
  const rowWrong = T.rows.filter(r => at.get(r.head) !== r.n).map(r => ({ w: r.head, got: at.has(r.head) ? at.get(r.head) : 'missing', truth: r.n }));
  const sw = at.get(T.sweet.head);
  const sweetOk = sw >= T.sweet.min && sw <= T.sweet.max && !(at.get('swet') >= T.sweet.min);
  const listed = got.filter(x => T.neverListed.includes(x.w)).map(x => `${x.w} ${x.n}`);
  summary.m22_en_as_said = { top: got.slice(0, 50).map(x => `${x.w} ${x.n}`), rowWrong, sweet: { sweet: sw, swet: at.get('swet') }, listed };
  check('M22 English as said: stretched words stay their word (good ≠ god, soon ≠ son, sweet), plain end doubles fold (pleasee, sorryy, okk), latte ≠ late', !rowWrong.some(r => ['good', 'god', 'soon', 'son', 'please', 'sorry', 'ok', 'latte', 'late'].includes(r.w)) && sweetOk, JSON.stringify({ rowWrong, sweet: summary.m22_en_as_said.sweet }));
  check('M22 English as said: irregular forms and the AGID-checked suffix rules (give/gave/given, sit/sat, changed → change, teasing ≠ tea, earrings ≠ ear, shoes ≠ sho)', !rowWrong.some(r => ['give', 'sit', 'change', 'tea', 'teasing', 'ear', 'earrings', 'sho', 'shoes'].includes(r.w)), JSON.stringify(rowWrong));
  check('M22 English as said: look-alikes stay apart (people, bit, left, tires, news, glasses)', !rowWrong.some(r => ['people', 'person', 'bit', 'bite', 'left', 'leave', 'tired', 'tires', 'news', 'new', 'glasses', 'glass'].includes(r.w)), JSON.stringify(rowWrong));
  check('M22 English as said: no stretched or irregular form and no spoken contraction is a row of its own (ima, hes, wont, couldve, tryna, kinda …)', listed.length === 0, JSON.stringify(listed));
  // Shown as typed (V2, 2026-12-15): a head is a spelling the chat typed, the one typed most —
  // yesss (never "yess"), "pizza partyyy"; no word or phrase head holds a doubled spelling
  // nobody typed ("soo tired"). Case is compared lower-cased (not kept by the engine yet).
  const heads = await page.evaluate(async () => {
    const mc = await memCore();
    const ph = [...mc.phrases({ mode: 'frequent', k: 300 }), ...mc.phrases({ mode: 'salient', k: 300 })];
    return { words: mc.words({ k: 300 }).map(w => String(w.head)), phrases: ph.map(p => String(p.head)) };
  });
  const typed = new Set(es.text.split('\n').map(l => l.replace(/^\[[^\]]*\] [^:]*: /, '')).join(' ').toLowerCase().match(/[a-z']+/g));
  const untyped = [...heads.words, ...heads.phrases].filter(h => h.toLowerCase().split(/\s+/).some(t => /([a-z])\1/.test(t) && !typed.has(t)));
  const wl = heads.words.map(h => h.toLowerCase()), pl = heads.phrases.map(h => h.toLowerCase());
  const shownOk = wl.includes(T.shown.word) && !wl.includes(T.shown.notWord) && pl.includes(T.shown.phrase) && !untyped.length;
  summary.m22_en_as_said.shown = { yes: wl.filter(h => /^ye/.test(h)), pizza: pl.filter(h => h.includes('pizza')), untyped: [...new Set(untyped)] };
  check('M22 English as said: shown as typed — yesss (not yess), "pizza partyyy", no head with a doubled spelling nobody typed', shownOk, JSON.stringify(summary.m22_en_as_said.shown));
}

/* ---- M23: the planted chat (2026-12-15, verifier V1: "memories的engine是最重要的东西").
   A Chinese + English pair chat over three years and a five-person group with every
   planted item known (tests/gen-memory-gold.mjs generatePlantedPairChat / GroupChat /
   addPlantedConcert). One check per wrong output V1 found: who says what (pieces and
   chance items), chapter words in one unit, important days (steps and lone busy days
   are not bursts), pronoun + 今天 is not a phrase, burst titles name the stretch, a
   year's own words show both halves of 2022, "mostly X" in groups, a phrase beside its
   own longer frame. ---- */
if (!BASELINE) {
  const PL = PLANTED;
  const pair = generatePlantedPairChat(), group = generatePlantedGroupChat();
  const readPlanted = async text => {
    await openText(page, text);
    return page.evaluate(async () => {
      const mc = await memCore(); const model = memModel();
      const dn = s => { const [y, m, d] = s.split('-').map(Number); return _memDayNo(y, m - 1, d); };
      const mw = mc.toMemWords('all');
      memLabelBursts(model);
      return {
        parts: mw.parts.map(p => ({ kind: p.kind, label: p.label, items: p.items.map(it => ({ t: it.text, n: it.count })) })),
        recurring: mw.recurring.map(x => ({ t: x.text, n: x.count, why: x.why })),
        freq: mc.phrases({ mode: 'frequent', k: 15 }).map(p => ({ t: p.text || p.head, n: p.count })),
        chapters: mc.chapters().map(c => ({ from: _memIso(c.from), words: c.words })),
        bursts: model.bursts.map(b => ({ from: _memIso(b.from), to: _memIso(b.to), msgs: b.msgs, ratio: b.ratio })),
        yearBurst: Object.fromEntries(model.years.map(y => { const d = memYearData(y.y); return [y.y, d && d.burst ? _memIso(d.burst.from) : null]; })),
        japan: mc.topics([dn('2023-04-10'), dn('2023-04-30')], 5, model),
        concert: mc.topics([dn('2024-08-08'), dn('2024-08-08')], 2, model),
      };
    });
  };
  const rp = await readPlanted(pair.text);
  const rg = await readPlanted(group.text);
  const rc = await readPlanted(addPlantedConcert(pair.text));
  const toks = s => String(s).toLowerCase().split(/\s+/).filter(Boolean);
  // #1 who says what
  const allowed = {
    [PL.A]: [PL.PERSON_PHRASE[PL.A], 'love you too', 'love you', 'happy anniversary', '哈哈哈'],
    [PL.B]: [PL.PERSON_PHRASE[PL.B], '我爱你', '周年快乐', '生日快乐', 'lol'],
  };
  const CHANCE = ['see you', 'party', 'apartment', 'deadline', 'so much boss today', '铲屎', '我们今天火锅', '我在周末'];
  const whoRows = [];
  for (const [r, own] of [[rp, allowed], [rg, Object.fromEntries(PL.GROUP.map(p => [p, [PL.GROUP_PHRASE[p]]]))]]) {
    for (const pt of r.parts.filter(p => p.kind === 'person')) {
      const items = pt.items.map(x => x.t);
      const pieces = items.filter(t => toks(t).length === 1 && items.some(o => o !== t && toks(o).length > 1 && toks(o).includes(t.toLowerCase())));
      const outside = items.filter(t => !(own[pt.label] || []).includes(t));
      whoRows.push({ who: pt.label, items, own: (own[pt.label] || [])[0], hasOwn: items.includes((own[pt.label] || [])[0]), pieces, chance: items.filter(t => CHANCE.includes(t)), outside });
    }
  }
  // #2 chapter words
  const vocabOf = name => { const c = PL.CH.find(x => x.name === name); return [...c.zh, ...c.en]; };
  const chOf = from => rp.chapters.find(c => c.from === from) || rp.chapters.reduce((b, c) => (Math.abs(Date.parse(c.from) - Date.parse(from)) < Math.abs(Date.parse(b.from) - Date.parse(from)) ? c : b));
  const jinTian = rp.chapters.filter(c => c.words.includes('今天')).map(c => c.from);
  const chOwn = ['job', 'moving', 'cat'].map(n => { const c = chOf(PL.CH.find(x => x.name === n).from); return { n, words: c.words, own: c.words.filter(w => vocabOf(n).includes(w)).length }; });
  // #3 important days
  const inB = (b, d) => b.from <= d && d <= b.to;
  const planted = rp.bursts.filter(b => inB(b, PL.BURST.day));
  const otherB = rp.bursts.filter(b => !inB(b, PL.BURST.day));
  const concertB = rc.bursts.filter(b => !inB(b, PL.BURST.day) && !inB(b, PL.CONCERT.day));
  const yearOk = rp.yearBurst[2022] === null && rp.yearBurst[2024] === null && rp.yearBurst[2023] && rp.yearBurst[2023] <= PL.BURST.day;
  // #4 pronoun + 今天
  const PRON_DAY = ['我们今天', '你今天', '我今天'];
  const pronDay = [...rp.recurring, ...rp.freq].filter(x => PRON_DAY.includes(x.t)).map(x => `${x.t} ${x.n}`);
  // #5 burst titles
  const jw = [...PL.JAPAN.zh, ...PL.JAPAN.en], cw = [...PL.CONCERT.zh, ...PL.CONCERT.en, '演唱'];
  // #7 a year's own words: both halves of 2022
  const y22 = (rp.parts.find(p => p.kind === 'year' && p.label === '2022') || { items: [] }).items.slice(0, 5).map(x => x.t);
  const study = vocabOf('study'), job = vocabOf('job');
  // #9 "mostly X" in a group
  const mostly = PL.GROUP.map(p => { const it = rg.recurring.find(x => x.t === PL.GROUP_PHRASE[p]); return { p, phrase: PL.GROUP_PHRASE[p], shown: !!it, why: it ? it.why : null, ok: !it || String(it.why).includes(p) }; });
  // #11 a phrase beside its own longer frame
  const contains = (big, small) => { const B = toks(big), S = toks(small); if (S.length >= B.length) return false; for (let i = 0; i + S.length <= B.length; i++) if (S.every((w, j) => B[i + j] === w)) return true; return big.includes(small) && /\p{Script=Han}/u.test(small); };
  const sideBySide = [];
  for (const x of rp.freq) for (const y of rp.freq) if (x !== y && contains(y.t, x.t) && x.n <= 1.25 * y.n) sideBySide.push(`${x.t} ${x.n} ⊂ ${y.t} ${y.n}`);
  const frame = rp.freq.find(x => x.t === 'still thinking about');
  const frameTruth = pair.text.split('\n').filter(l => /still thinking about/.test(l)).length;
  summary.m23_planted = { who: whoRows, jinTian, chOwn, bursts: rp.bursts.map(b => `${b.from}…${b.to} ${b.msgs} ×${b.ratio.toFixed(1)}`), concert: rc.bursts.map(b => `${b.from} ×${b.ratio.toFixed(1)}`), yearBurst: rp.yearBurst, pronDay, japan: rp.japan, concertTitle: rc.concert, y22, mostly, sideBySide, frame: frame ? frame.n : null, frameTruth };
  check('M23 who says what: each person\'s own phrase, never in pieces (roger · potato · roger potato)', whoRows.every(r => r.hasOwn && r.pieces.length === 0), JSON.stringify(whoRows.map(r => ({ who: r.who, hasOwn: r.hasOwn, pieces: r.pieces }))));
  check('M23 who says what: no chance items (see you ×1.5, party 11 vs 3, 我们今天火锅) — at most one item beyond what is planted', whoRows.every(r => r.chance.length === 0 && r.outside.length <= 1), JSON.stringify(whoRows.map(r => ({ who: r.who, outside: r.outside }))));
  check('M23 chapters: a word said at the same rate everywhere (今天) is no chapter\'s word; each chapter shows its own', jinTian.length === 0 && chOwn.every(c => c.own >= 2), JSON.stringify({ jinTian, chOwn }));
  check('M23 important days: the planted day (×5 or more) and no other — no step up in rhythm, no lone busy day', planted.length === 1 && planted[0].ratio >= 5 && otherB.length === 0 && concertB.length === 0 && rc.bursts.some(b => inB(b, PL.CONCERT.day)) && yearOk, JSON.stringify(summary.m23_planted.bursts.concat(['concert:'], summary.m23_planted.concert, [JSON.stringify(rp.yearBurst)])));
  check('M23 phrases: a pronoun + 今天 (我们今天, 你今天, 我今天) is not a phrase', pronDay.length === 0, JSON.stringify(pronDay));
  check('M23 burst titles: the Japan days are titled by Japan words (not 装修); the concert by the concert', rp.japan.length >= 3 && rp.japan.every(w => jw.includes(w)) && rc.concert.length > 0 && rc.concert.every(w => cw.includes(w)), JSON.stringify({ japan: rp.japan, concert: rc.concert }));
  check('M23 a year\'s own words: 2022 shows its study half (考试 …) and its job half', y22.some(w => study.includes(w)) && y22.some(w => job.includes(w)), JSON.stringify(y22));
  check('M23 groups: "mostly X" for a phrase only one person says, whoever they are (5 people)', mostly.filter(m => m.shown).length >= 4 && mostly.every(m => m.ok), JSON.stringify(mostly));
  check('M23 Numbers → phrases: no phrase beside its own longer frame; a frame counts every message (±3 %)', sideBySide.length === 0 && (!frame || Math.abs(frame.n - frameTruth) <= Math.max(2, 0.03 * frameTruth)), JSON.stringify({ sideBySide, frame: frame ? frame.n : null, frameTruth }));
}

/* ---- M24: Chinese with the dictionary (2026-12-15). The words a chat statistic
   alone gets wrong and an everyday dictionary (jieba, MIT, embedded) knows:
   演唱会 (会 is also a grammar character — V1 #6), reduplications (再问问他),
   names, 太好笑 (never 太好 — V2 #3), 等下 before an English word (never
   等下要开 — V2 #2); a one-day chat cut by the dictionary alone (红糖姜茶 whole,
   no 茶煮 — V2 #4); and 你在干嘛 kept whole in the 25-year chat's Our words
   (V2 #1: the pronoun split had left 你在干). ---- */
if (!BASELINE) {
  const listOf = async () => page.evaluate(async () => {
    const mc = await memCore();
    return mc.words({ k: 300 }).map(w => ({ w: w.head, n: w.count }));
  });
  const judge = (got, T) => {
    const at = new Map(got.map(x => [x.w, x.n]));
    return {
      wrong: T.words.filter(x => at.get(x.key) !== x.n).map(x => ({ w: x.key, got: at.has(x.key) ? at.get(x.key) : 'missing', truth: x.n })),
      bad: got.filter(x => T.mustNot.includes(x.w)).map(x => `${x.w} ${x.n}`),
    };
  };
  const dp = generateDictProbeChat();
  await openText(page, dp.text);
  const a = judge(await listOf(), dp.truth);
  const pick = ws => a.wrong.filter(x => ws.includes(x.w));
  const od = generateOneDayChat();
  await openText(page, od.text);
  const b = judge(await listOf(), od.truth);
  const lg = generateLongGold();
  await openText(page, lg.text);
  // Every Memories surface that shows phrases (Our words, its parts, frequent and salient
  // phrases) and the word list. 2026-12-15: after V1 #1 (who says what without chance items)
  // 你在干嘛 — said as often by both people — is rightly no longer one person's own phrase,
  // so the check reads every surface: 你在干嘛 whole where it shows, 你在干 nowhere, 干嘛 a word.
  const ours = await page.evaluate(async () => {
    const mc = await memCore();
    const flat = JSON.stringify([await memWords(), mc.phrases({ mode: 'frequent', k: 120 }), mc.phrases({ mode: 'salient', k: 60 })]);
    const shown = [...new Set((flat.match(/"(?:text|head)":"[^"]*你在[^"]*"/g) || []).map(x => x.replace(/^"[a-z]+":"/, '').slice(0, -1)))];
    return { shown, ganma: mc.words({ k: 400 }).some(w => w.head === '干嘛') };
  });
  summary.m24_dictionary = { wrong: a.wrong, bad: a.bad, oneDay: b, ours };
  check('M24 dictionary: 演唱会 / 音乐会 / 运动会 whole with their exact counts (not 演唱)', pick(['演唱会', '音乐会', '运动会']).length === 0 && !a.bad.some(x => /^(演唱|音乐|运动) /.test(x)), JSON.stringify({ wrong: pick(['演唱会', '音乐会', '运动会']), bad: a.bad }));
  check('M24 dictionary: 问问 / 想想 / 试试 / 看看 whole with their exact counts (再问问他 is 再 + 问问 + 他)', pick(['问问', '想想', '试试', '看看']).length === 0 && !a.bad.some(x => /^再问 /.test(x)), JSON.stringify({ wrong: pick(['问问', '想想', '试试', '看看']), bad: a.bad }));
  check('M24 dictionary: names whole (思思, 王小明)', pick(['思思', '王小明']).length === 0 && !a.bad.some(x => /^(王小|小明) /.test(x)), JSON.stringify({ wrong: pick(['思思', '王小明']), bad: a.bad }));
  check('M24 dictionary: 太好笑 is 太 + 好笑 (no 太好); 等下要开 meeting is 等下 + 要 + 开', pick(['好笑', '等下']).length === 0 && !a.bad.some(x => /^(太好|等下要开|下要|要开) /.test(x)), JSON.stringify({ wrong: pick(['好笑', '等下']), bad: a.bad }));
  check('M24 dictionary: a one-day chat (dictionary alone) keeps 红糖姜茶 whole — no 红糖 / 姜茶 / 茶煮', b.wrong.length === 0 && b.bad.length === 0, JSON.stringify(b));
  check('M24 dictionary: 你在干嘛 whole on the 25-year chat\'s Memories (never 你在干; 干嘛 a word)', ours.shown.includes('你在干嘛') && !ours.shown.includes('你在干') && ours.ganma, JSON.stringify(ours));
}

/* ---- M25: the reviewer's two counting findings (2026-12-16, V3). A phrase frame
   counts messages, not its members summed (a message saying two members is one);
   who says what takes away only the shortest listed phrases that hold a word
   ("good morning" holds "good morning babe"'s messages already). ---- */
if (!BASELINE) {
  const fc = generateFrameCountChat();
  await openText(page, fc.text);
  const fr = await page.evaluate(async () => (await memCore()).phrases({ mode: 'frequent', k: 20 }).map(p => ({ t: p.text || p.head, n: p.count })));
  const fT = fc.truth, frame = fr.find(x => x.t === fT.frame), inner = fr.find(x => x.t === fT.inner);
  summary.m25_frame = { top: fr.slice(0, 6).map(x => `${x.t} ${x.n}`) };
  check('M25 a phrase frame counts messages: "still thinking about" 300, not its members summed (500)', !!frame && frame.n === fT.frameN, JSON.stringify(summary.m25_frame));
  check('M25 …and so "still thinking" (427, said without "about" 127 times) is not hidden as its piece', !!inner && inner.n === fT.innerN, JSON.stringify(summary.m25_frame));
  const np = generateNestedPartChat();
  await openText(page, np.text);
  const pt = await page.evaluate(async who => { await memCore(); const p = _mc.raw.parts.find(x => x.kind === 'person' && x.label === who); return p ? p.items.map(i => i.text) : []; }, np.truth.who);
  summary.m25_nested = { [np.truth.who]: pt };
  check('M25 who says what: "morning" said apart as well stays beside "good morning" and "good morning babe"', pt.includes(np.truth.word) && pt.includes('good morning') && !pt.includes('babe'), JSON.stringify(summary.m25_nested));
}

/* ---- M26: the dictionary only where there is Chinese, decoded off the main thread
   (2026-12-16, R1 + V3). Emoji variation selectors (❤️ = U+2764 U+FE0F), Hangul,
   full-width punctuation and private-use characters are not Chinese: an English chat
   with them sends no dictionary and builds no Chinese model. Compatibility ideographs
   (朗 written as U+F929) are cut after NFC, so the dictionary keeps their words (朗读).
   A chat whose only Chinese is outside the BMP (𠀀, Ext B) still counts as Chinese.
   The main thread never keeps the inflated dictionary (≈ 2.6 MB of text). ---- */
if (!BASELINE) {
  const line = (d, who, s) => `[${d}/3/2025, 9:${String(10 + (d % 40)).padStart(2, '0')}:00 am] ${who}: ${s}`;
  const chat = rows => rows.join('\n') + '\n';
  const probe = () => page.evaluate(async () => {
    const mc = await memCore();
    const raw = _mc.raw || {};
    return {
      sent: _mc.dictIn, zd: raw.zd || null, heldOnMain: typeof _mcZhDictText === 'string' && _mcZhDictText.length > 0,
      words: mc.words({ k: 200 }).map(w => `${w.head.normalize('NFC')} ${w.count}`),
    };
  });
  const en = [];
  for (let d = 1; d <= 24; d++) {
    en.push(line(d, 'Ann Lee', 'see you tonight ❤️ 사랑해 ok！  coffee'));
    en.push(line(d, 'Jo Tan', 'good morning ❤️ coffee later？ 고마워'));
  }
  await openText(page, chat(en));
  const e1 = await probe();
  const compat = [];
  for (let d = 1; d <= 4; d++) {
    compat.push(line(d, 'Ann Lee', d % 2 ? '明天要朗读' : '我们朗读吧'));     // 明天要朗读 / 我们朗读吧 (朗读课文 is one jieba word)
    compat.push(line(d, 'Jo Tan', d % 2 ? '天气明朗' : '心情很明朗'));             // 天气明朗 / 心情很明朗
    compat.push(line(d, 'Ann Lee', '我在读书'));                                                     // 我在读书
  }
  await openText(page, chat(compat));
  const e2 = await probe();
  const extB = [];
  for (let d = 1; d <= 6; d++) extB.push(line(d, 'Ann Lee', 'see you at \u{20000}\u{20001} tonight'));
  await openText(page, chat(extB));
  const e3 = await probe();
  summary.m26_dict_gate = { english: { sent: e1.sent, zd: e1.zd, heldOnMain: e1.heldOnMain }, compat: { sent: e2.sent, zd: e2.zd, words: e2.words.slice(0, 12), heldOnMain: e2.heldOnMain }, extB: { sent: e3.sent, zd: e3.zd } };
  check('M26 dictionary: an English chat with ❤️ (U+FE0F), Hangul, full-width ！？ and a private-use character sends no dictionary and builds no Chinese model', e1.sent === 0 && !!e1.zd && e1.zd.dict === false && e1.zd.words === 0 && e1.zd.model === false, JSON.stringify(summary.m26_dict_gate.english));
  check('M26 dictionary: a compatibility ideograph (朗 as U+F929) keeps its dictionary words after NFC — 朗读 4, 明朗 4', e2.words.includes('朗读 4') && e2.words.includes('明朗 4'), JSON.stringify(summary.m26_dict_gate.compat));
  check('M26 dictionary: a chat whose only Chinese is outside the BMP (Ext B) counts as Chinese', e3.sent > 0 && !!e3.zd && e3.zd.dict === true, JSON.stringify(summary.m26_dict_gate.extB));
  check('M26 dictionary: the main thread never keeps the inflated dictionary (decoded in the Worker)', !e1.heldOnMain && !e2.heldOnMain, JSON.stringify({ e1: e1.heldOnMain, e2: e2.heldOnMain }));
}

/* ---- M27: labels say what a day or a month was about (2026-12-16, R3's walk-through).
   On V2's couple chat: no time word (刚才, 下午, 晚上 …) or reply (好了, ok) as a month's word
   or a busy day's topic; a compound the list shows whole is never two labels (红糖 · 姜茶);
   a run the chat repeats with a grammar word inside (等下要开 meeting) is no word; a doubled
   particle (太热了了) is no "said again and again"; heads in the case people type. ---- */
if (!BASELINE) {
  const NOT_TOPIC = ['今天', '明天', '昨天', '刚才', '刚刚', '现在', '下午', '晚上', '早上', '上午', '中午', '凌晨', '傍晚', '等一下', '等下', '待会',
    'today', 'tomorrow', 'tonight', 'yesterday', 'now', 'later', 'morning', 'evening', 'afternoon', '好了', '好的', '好吧', 'ok', 'okay', '嗯嗯', 'yes', 'yeah'];
  const cp = generateCoupleChat();
  await openText(page, cp.text);
  const lab = await page.evaluate(async () => {
    const mc = await memCore(); const model = memModel();
    const words = mc.words({ k: 2000 }).map(w => w.head);
    const years = [...new Set(model.months.map(m => m.y))];
    const months = years.map(y => [y, mc.monthWords(y, model).map(x => x.word)]);
    const days = [];
    for (const b of model.bursts || []) days.push([`burst ${b.from}`, mc.topics([b.from, b.to], 3, model)]);
    for (const y of years) { const d = Math.floor(Date.UTC(y, 1, 14) / 864e5); days.push([`${y}-02-14`, mc.topics([d, d], 3, model)]); }
    const ex = mc.expressions();
    return { words, months, days, repeats: ex.repeats.map(r => r[0]), phrases: mc.phrases({ k: 60 }).map(p => p.head || p.text) };
  });
  const allLabels = [...lab.months.flatMap(m => m[1]), ...lab.days.flatMap(d => d[1])];
  const weak = allLabels.filter(w => NOT_TOPIC.includes(String(w).toLowerCase()));
  const lw = new Set(lab.words);
  const split = lab.days.filter(([, ts]) => ts.some(a => ts.some(b => a !== b && lw.has(a + b))));
  const pieces = allLabels.filter(w => ['红糖', '姜茶'].includes(w));
  summary.m27_labels = { months: lab.months, days: lab.days, repeats: lab.repeats };
  check('M27 labels: no time word or reply (刚才 / 下午 / 晚上 / 好了 …) is a month\'s word or a busy day\'s topic', weak.length === 0, JSON.stringify({ weak, months: lab.months, days: lab.days }));
  check('M27 labels: a compound the list shows whole is never cut into two labels (红糖 · 姜茶)', split.length === 0 && pieces.length === 0 && lw.has('红糖姜茶'), JSON.stringify({ split, pieces }));
  check('M27 a run the chat repeats with a grammar word inside is no word: 等下要开 (meeting) is 等下 + 要 + 开', !lw.has('等下要开') && !allLabels.includes('等下要开'), JSON.stringify({ inList: lw.has('等下要开'), months: lab.months }));
  check('M27 a doubled particle (太热了了) is no expression said again and again; 好的 好的 stays', !lab.repeats.some(r => /^(\S) \1$/.test(r) && '了的着过地得吗呢吧'.includes(r[0])) && lab.repeats.includes('好的 好的'), JSON.stringify(lab.repeats));
  check('M27 heads in the case people type: "I\'ll finish later", "I cook tonight" (not i\'ll / i)', lab.phrases.includes("I'll finish later") && lab.phrases.includes('I cook tonight') && !lab.phrases.some(p => /^i('ll)? /.test(p)), JSON.stringify(lab.phrases.slice(0, 30)));
  const cc = generateCaseChat();
  await openText(page, cc.text);
  const cs = await page.evaluate(async () => {
    const mc = await memCore();
    return { words: mc.words({ k: 200 }).map(w => w.head), phrases: mc.phrases({ k: 40 }).map(p => p.head || p.text) };
  });
  summary.m27_case = cs;
  check('M27 case: "ok I\'m home now" as typed; "coffee" lower case although 30 messages open with "Coffee?"', cs.phrases.includes("ok I'm home now") && !cs.phrases.some(p => /\bi'(m|ll)\b/.test(p)) && cs.words.includes('coffee') && !cs.words.includes('Coffee'), JSON.stringify(cs));
  check('M27 case: a place typed capital inside sentences keeps it (Marina, Bay: 35 × capital, 5 × lower case)', cs.words.includes('Marina') && cs.words.includes('Bay') && !cs.words.includes('marina'), JSON.stringify(cs));
}

summary.m10_net = net.length;
summary.m10_errors = errors.length;
if (!BASELINE) {
  check('M10 zero network requests', net.length === 0, net.join(', '));
  check('M10 zero page errors', errors.length === 0, errors.join(' | '));
}

await browser.close();

/* ---- M9: 123k Performance (optional --perf, fresh unmocked clock) ---- */
if (WITH_PERF) {
  const dir = 'tests/out/fx-bench-123000';
  if (!fs.existsSync(dir + '/_chat.txt')) {
    execFileSync('node', ['tests/gen-fixture.mjs', '--out', dir, '--messages', '123000', '--media', '0'], { stdio: 'inherit' });
  }
  const pb = await openViewer();
  await loadFixture(pb.page, dir, { timeout: 120000 });
  await settle(pb.page, 300);
  const perfRes = await pb.page.evaluate(async () => {
    let maxGap = 0, last = performance.now(), running = true, longTasks = 0, maxLong = 0;
    let obs = null;
    try {
      obs = new PerformanceObserver(list => {
        for (const e of list.getEntries()) {
          longTasks++;
          if (e.duration > maxLong) maxLong = e.duration;
        }
      });
      obs.observe({ entryTypes: ['longtask'] });
    } catch (_) { /* ignore */ }
    const tick = () => {
      const now = performance.now();
      const gap = now - last;
      if (gap > maxGap) maxGap = gap;
      last = now;
      if (running) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const t0 = performance.now();
    let mcRes = null;
    if (typeof memCore === 'function') {
      mcRes = await memCore();
    } else {
      await memWords();
      await wordStats();
    }
    const buildMs = Math.round(performance.now() - t0);
    running = false;
    if (obs) obs.disconnect();
    const heapMB = performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null;
    return { buildMs, maxFrameGapMs: Math.round(maxGap), maxLongTaskMs: Math.round(maxLong), longTasks, heapMB, timings: mcRes && mcRes.timings };
  });
  summary.m9_perf_123k = perfRes;
  if (!BASELINE) {
    check('M9 123k build time ≤ 1500 ms', perfRes.buildMs <= 1500, JSON.stringify(perfRes));
    check('M9 123k main-thread longest frame ≤ 50 ms', perfRes.maxLongTaskMs <= 50 && perfRes.maxFrameGapMs <= 65, JSON.stringify(perfRes));
  }
  if (pb.net.length) summary.m10_net += pb.net.length;
  if (pb.errors.length) summary.m10_errors += pb.errors.length;
  await pb.browser.close();
}

console.log('\n--- Summary JSON ---');
console.log(JSON.stringify(summary, null, 2));

if (!BASELINE) {
  const passed = results.filter(r => r.ok).length;
  console.log(`\n${passed}/${results.length} passed`);
  if (passed !== results.length) process.exit(1);
}
