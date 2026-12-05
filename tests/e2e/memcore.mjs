#!/usr/bin/env node
/* ============================================================
   MemCore gold-standard evaluation & regression suite (real Chromium).

   Measures every metric from GEMINI_MEMORY_ENGINE.md §6 against synthetic
   gold chats from tests/gen-memory-gold.mjs:
     M1  Planted signature phrases in top 15 of "Our words" (precision@15, ZH & EN ≥ 0.85)
     M2  Junk in Words / Phrases (laughs, cries, filler, single letters, repeats = 0)
     M3  Generic language phrases ranked above planted signature phrases (≤ 1 in top 15)
     M4  English share of top 30 when English is 30% of word tokens (20%–40%; also reports 90/10, 50/50, 25/75)
     M5  Spelling variants merged (≥ 90%)
     M6  Planted chapter boundaries found within ±3 days (≥ 80%)
     M7  Determinism: same input → identical output (100%)
     M8  ✕ hide propagation across every surface (100%) & re-rank < 100 ms
     M9  Performance on 123k messages (optional --perf): build ≤ 1.5 s, max main-thread frame ≤ 50 ms
     M10 Zero network requests, zero page errors

   Usage:
     node tests/e2e/memcore.mjs                # strict gate (exits 1 on any failure)
     node tests/e2e/memcore.mjs --baseline     # record Phase 0 baseline without failing
     node tests/e2e/memcore.mjs --perf         # also run 123k Worker/frame-budget check
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openViewer, dropFiles, loadFixture, waitForChat, settle, makeChecker } from './harness.mjs';
import { generatePrimaryGold, generateRatioGold, GOLD_TRUTH } from '../gen-memory-gold.mjs';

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
      variantInfo = { mode: 'memcore', emotionProbe: mc.emotionProbe, langTokens: mc.langTokens, similarExample: mc.similar('ramen', 5) };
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
  summary.m4_ratios[`${zhPct}/${enPct}`] = {
    wordsTop30Count: top30Words.length,
    enInWords30,
    enShareWords30: +enShareWords30.toFixed(3),
    recTop15Count: top15Rec.length,
    enInRec15,
    enShareRec15: +enShareRec15.toFixed(3),
  };
  if (!BASELINE && zhPct === 70 && enPct === 30) {
    check('M4 English share in top 30 words at 70/30 is 20%–40%', enShareWords30 >= 0.20 && enShareWords30 <= 0.40, JSON.stringify(summary.m4_ratios['70/30']));
    check('M4 English share in top 15 Our words at 70/30 is 20%–40%', enShareRec15 >= 0.20 && enShareRec15 <= 0.40, JSON.stringify(summary.m4_ratios['70/30']));
  }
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
