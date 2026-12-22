#!/usr/bin/env node
/* ============================================================
   Memories engine under stress (2026-12-16, Lai: "把engine在各种Edge cases
   都要考虑一遍" · "各种各样不同的对话，包括不同长度以及各种千奇百怪的对话，
   来进行压力测试"). Real Chromium, the real pipeline (parser → memModel →
   MemCore Worker → view), on every chat shape of tests/gen-stress-chats.mjs.

   On EVERY chat (S1–S8):
     S1 it runs: no exception, no page error, every view query answers
     S2 deterministic: a second build from scratch gives the same output
     S3 lists in count order (all, 中文, English, each person, each year, phrases)
     S4 honest counts: a word's count ≤ the messages whose engine tokens hold it,
        and that number is the engine's own (dfW = a pass over msgTok); an
        ASCII word never counts more messages than say one of its spellings
     S5 never listed: notice / media wording, link parts, units, numbers,
        grammar words, single characters
     S6 no piece of a whole word (演唱 of 演唱会, 红糖 of 红糖姜茶) unless said apart
     S7 whole characters in every output string (no lone surrogate, no
        string that starts or ends inside an emoji sequence)
     S8 time grows about linearly: per message at 100k ≤ 2× per message at 10k
   Metamorphic, on chosen chats (S9–S12):
     S9  a person renamed: the same words, the same counts
     S10 the chat said twice (30 years later): every listed word counts twice
     S11 one day with one message hidden: its words go down by exactly one,
         nothing else moves
     S12 other kept chats on the device (backgrounds) never change What you
         say most (a fresh browser vs the shared one)
   Through the pages (S13–S14, a representative subset):
     S13 every Memories page and year opens; every jump (data-mem-go /
         data-mem-keep) points at a message someone said, not a notice, a
         deleted message or a hidden day
     S14 text that looks like HTML stays text (nothing runs)

   Usage:
     node tests/e2e/memstress.mjs            # every shape but 500k (~5 min)
     node tests/e2e/memstress.mjs --full     # also 500k messages
     node tests/e2e/memstress.mjs --only a,b # just these shapes (no S8/S12)
   ============================================================ */
import { openViewer, dropFiles, waitForChat, settle, makeChecker } from './harness.mjs';
import { STRESS_SHAPES, buildShape, render, renameIn, twice } from '../gen-stress-chats.mjs';

const FULL = process.argv.includes('--full');
const onlyArg = process.argv.indexOf('--only');
const ONLY = onlyArg >= 0 ? new Set(process.argv[onlyArg + 1].split(',')) : null;
const { results, check } = makeChecker();
const WALK = new Set(['mixed-1k', 'media-and-words', 'events-and-words', 'group-40', 'all-odd', 'html', 'one', 'events-only', 'emoji-only', 'one-day', '25-years']);

/* ---- in the page: everything the engine says about the open chat -------- */
async function snapshot(page) {
  return page.evaluate(async () => {
    const t0 = performance.now();
    const mc = await memCore();
    const ms = Math.round(performance.now() - t0);
    const said = state.messages.filter(m => _memSaid(m) && !m.isDeleted && !_MC_SKIP_KINDS.has(m.kind) && memOwnText(m)).length;
    if (!mc) return { none: true, ms, said, N: state.messages.length };
    const raw = _mc.raw;
    const row = w => ({ id: w.id, h: w.head, k: w.key, n: w.count, dfW: w.dfW ? w.dfW[0] : null, lang: w.lang, vars: (w.vars || []).map(v => [v[0], v[2] || v[1]]) });
    const W = mc.words({ k: 400 }).map(row);
    const Wzh = mc.words({ lang: 'zh', k: 400 }).map(x => ({ h: x.head, n: x.count }));
    const Wen = mc.words({ lang: 'en', k: 400 }).map(x => ({ h: x.head, n: x.count }));
    const per = (mc.shownNames || []).map((_, g) => mc.words({ person: g, k: 200 }).map(x => ({ h: x.head, n: x.count })));
    const years = (raw.yearsList || []).map(y => ({ y, w: mc.words({ year: y, k: 100 }).map(x => ({ h: x.text || x.head, n: x.n !== undefined ? x.n : x.count })) }));
    const PF = mc.phrases({ mode: 'frequent', k: 60 }).map(p => ({ h: p.text || p.head, n: p.count }));
    const PS = mc.phrases({ mode: 'salient', k: 30 }).map(p => ({ h: p.text || p.head, n: p.count, why: p.why || '' }));
    const mw = mc.toMemWords('all');
    const ch = mc.chapters().map(c => ({ from: c.from, to: c.to, words: c.words }));
    let topics = [];
    if (ch.length) topics = mc.topics([ch[0].from, ch[ch.length - 1].to], 5, memModel()).map(x => (x && (x.text || x.word || x.head)) || String(x));
    // S4: messages whose engine tokens hold each listed word (one pass over msgTok)
    const off = raw.msgTokOff, tok = raw.msgTok, M = raw.msgIdx.length;
    const want = new Map(W.filter(w => w.id >= 0).map(w => [w.id, 0]));
    const last = new Map();
    for (let q = 0; q < M; q++) for (let x = off[q]; x < off[q + 1]; x++) { const v = tok[x]; if (want.has(v) && last.get(v) !== q) { last.set(v, q); want.set(v, want.get(v) + 1); } }
    // S4/S6: the said texts, for brute-force counts in Node
    const texts = [];
    for (let q = 0; q < M; q++) { const m = state.messages[raw.msgIdx[q]]; texts.push(memOwnText(m)); }
    // every output string, for S7
    const strings = [].concat(W.map(w => w.h), PF.map(p => p.h), PS.map(p => p.h), PS.map(p => p.why),
      (mw.recurring || []).map(x => x.text), (mw.parts || []).flatMap(p => p.items.map(i => i.text)), ch.flatMap(c => c.words || []), topics,
      ...years.map(y => y.w.map(x => x.h)), ...per.map(p => p.map(x => x.h)));
    return {
      ms, said, N: state.messages.length, M, W, Wzh, Wen, per, years, PF, PS, ch, topics, strings,
      tokMsgs: Object.fromEntries(want), texts,
      parts: (mw.parts || []).map(p => ({ l: p.label, items: p.items.map(i => i.text) })),
      recurring: (mw.recurring || []).map(x => x.text),
      grammar: [...wordGrammarSet('en'), ...wordGrammarSet('zh')],
    };
  });
}
async function rebuild(page) {
  await page.evaluate(() => resetMemCore());
  return snapshot(page);
}
async function openText(page, text) {
  await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(text, 'utf8') }]);
  await waitForChat(page, { timeout: 240000 });
  await settle(page, 150);
}
const fp = s => JSON.stringify({ W: s.W, PF: s.PF, PS: s.PS, ch: s.ch, parts: s.parts, recurring: s.recurring, years: s.years, per: s.per });

/* ---- checks that need only the snapshot (Node side) --------------------- */
const fold = s => String(s).normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'");
const ordered = arr => arr.every((x, i) => i === 0 || x.n <= arr[i - 1].n);
const HAN = /\p{Script=Han}/u;
const BROKEN = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|^[‍️⃣]|^\p{M}|^\u{1F3FB}|^[\u{1F3FB}-\u{1F3FF}]|‍$/u;
function staticChecks(sh, s) {
  const bad = [];
  // S3
  const lists = { all: s.W, zh: s.Wzh, en: s.Wen, phrases: s.PF };
  s.per.forEach((p, g) => { lists['person' + g] = p; });
  s.years.forEach(y => { lists['year' + y.y] = y.w; });
  const disorder = Object.entries(lists).filter(([, l]) => !ordered(l)).map(([k, l]) => `${k}: ${l.slice(0, 6).map(x => x.h + ' ' + x.n).join(', ')}`);
  // S4
  const over = [], notOwn = [];
  for (const w of s.W) {
    if (w.dfW != null && w.n > w.dfW) over.push(`${w.h} ${w.n} > dfW ${w.dfW}`);
    if (w.id >= 0 && w.dfW != null && !w.vars.some(v => v[1] === 'M') && s.tokMsgs[w.id] !== w.dfW) notOwn.push(`${w.h} dfW ${w.dfW} ≠ tokens ${s.tokMsgs[w.id]}`);
  }
  const textOver = [];
  // words apart from Han characters (好的ok → 好的 ok) and from quotes ('''const → const)
  const ftexts = s.texts.map(t => ' ' + fold(t).replace(/(\p{Script=Han})(?=[a-z0-9])|([a-z0-9])(?=\p{Script=Han})/gu, '$1$2 ')
    .replace(/[^\p{L}\p{N}']+/gu, ' ').replace(/(^| )'+|'+(?= |$)/g, ' ') + ' ');
  for (const w of s.W.slice(0, 120)) {
    if (!/^[a-z][a-z']*$/.test(fold(w.h))) continue;
    const forms = new Set([fold(w.h), fold(w.k), ...w.vars.map(v => fold(v[0]))].filter(f => /^[a-z][a-z' ]*$/.test(f)));
    if (w.vars.length) continue;   // a family (tmr / tomorrow, stretched, merged) is checked by S4's token count
    let c = 0;
    for (const t of ftexts) for (const f of forms) if (t.includes(' ' + f + ' ') || t.includes(' ' + f + "'s ")) { c++; break; }
    if (w.n > c) textOver.push(`${w.h} ${w.n} > ${c} messages that say it`);
  }
  // S5
  const gram = new Set(s.grammar);
  const never = new Set(sh.meta.mustNot.map(fold));
  const listedBad = s.W.filter(w => {
    const h = fold(w.h);
    return never.has(h) || gram.has(h) || [...w.h].length < 2 || /^[\d.,:%$¥+\-/]+$/.test(h);
  }).map(w => `${w.h} ${w.n}`);
  // S6: a listed word inside a whole word the chat says, never said apart from it
  const pieces = [];
  const wholeSaid = sh.meta.whole.filter(x => s.texts.some(t => t.includes(x)));
  const longer = s.W.map(w => w.h).filter(h => HAN.test(h));
  for (const w of s.W) {
    if (!HAN.test(w.h)) continue;
    const holders = [...wholeSaid, ...longer].filter(x => x !== w.h && x.includes(w.h));
    if (!holders.length) continue;
    let apart = 0;
    for (const t of s.texts) {
      if (!t.includes(w.h)) continue;
      let r = t;
      for (const x of holders.sort((a, b) => b.length - a.length)) r = r.split(x).join('\u0000');
      if (r.includes(w.h)) apart++;
    }
    if (apart === 0) pieces.push(`${w.h} ${w.n} (only inside ${holders.slice(0, 3).join(' / ')})`);
  }
  // S7
  const broken = s.strings.filter(x => typeof x === 'string' && BROKEN.test(x)).map(x => JSON.stringify(x));
  return { disorder, over, notOwn, textOver, listedBad, pieces, broken, bad };
}

/* ---- run ----------------------------------------------------------------- */
const shapes = STRESS_SHAPES.filter(s => (ONLY ? ONLY.has(s.id) : (FULL || !s.full)));
const v = await openViewer();
const page = v.page;
const report = {};
const snaps = {};
for (const sh of shapes) {
  const c = buildShape(sh.id);
  const t0 = Date.now();
  let s, s2, err = null;
  try {
    await openText(page, c.text);
    const loadMs = Date.now() - t0;
    s = await snapshot(page);
    s.loadMs = loadMs;
    s2 = sh.big || sh.full ? null : await rebuild(page);
  } catch (e) { err = String(e && e.message || e).slice(0, 300); }
  const errs = v.errors.splice(0);
  const r = { messages: c.messages, err, pageErrors: errs };
  if (s) {
    r.loadMs = s.loadMs; r.ms = s.ms; r.M = s.M; r.said = s.said;
    r.top = (s.W || []).slice(0, 8).map(w => `${w.h} ${w.n}`);
    if (!s.none) Object.assign(r, staticChecks({ ...sh, meta: c.meta }, s));
    r.deterministic = !s2 || fp(s) === fp(s2);
    snaps[sh.id] = { W: s.W, ms: s.ms, M: s.M };
  }
  report[sh.id] = r;
  const fails = ['disorder', 'over', 'notOwn', 'textOver', 'listedBad', 'pieces', 'broken'].filter(k => r[k] && r[k].length);
  console.log(`${sh.id.padEnd(20)} ${String(c.messages).padStart(7)} msgs  load ${String(r.loadMs).padStart(6)} ms  engine ${String(r.ms).padStart(6)} ms  ${r.err ? 'ERROR ' + r.err : ''}${errs.length ? ' PAGE ' + errs.join(' | ').slice(0, 200) : ''}${!r.deterministic ? ' NONDETERMINISTIC' : ''}${fails.length ? ' ✗ ' + fails.map(k => `${k}: ${r[k].slice(0, 4).join(' · ')}`).join(' ; ') : ''}`);
}

const ids = Object.keys(report);
const pick = k => ids.filter(id => report[id][k] && report[id][k].length).map(id => `${id}: ${report[id][k].slice(0, 5).join(' · ')}`);
check('S1 every chat runs: no exception, no page error', ids.every(id => !report[id].err && !report[id].pageErrors.length), ids.filter(id => report[id].err || report[id].pageErrors.length).map(id => `${id}: ${report[id].err || report[id].pageErrors[0]}`).join(' | '));
check('S1 a chat with speech has an engine; one without has none and no error', ids.every(id => report[id].err || report[id].said === 0 || report[id].M > 0), ids.filter(id => report[id].said > 0 && !(report[id].M > 0)).join(', '));
check('S2 deterministic: the same chat built twice gives the same output', ids.every(id => report[id].deterministic !== false), ids.filter(id => report[id].deterministic === false).join(', '));
check('S3 every list in count order (all, 中文, English, people, years, phrases)', pick('disorder').length === 0, pick('disorder').join(' | '));
check('S4 a word\'s count is never above the messages whose engine tokens hold it', pick('over').length === 0, pick('over').join(' | '));
check('S4 those messages are the engine\'s own count (dfW = a pass over msgTok)', pick('notOwn').length === 0, pick('notOwn').join(' | '));
check('S4 an English word never counts more messages than say one of its spellings', pick('textOver').length === 0, pick('textOver').join(' | '));
check('S5 never listed: notice / media wording, link parts, units, numbers, grammar words, single characters', pick('listedBad').length === 0, pick('listedBad').join(' | '));
check('S6 no piece of a whole word unless it is said apart', pick('pieces').length === 0, pick('pieces').join(' | '));
check('S7 whole characters in every output string', pick('broken').length === 0, pick('broken').join(' | '));

/* S8: about linear. */
if (!ONLY && snaps['mixed-10k'] && snaps['mixed-100k']) {
  const a = snaps['mixed-10k'], b = snaps['mixed-100k'];
  const ratio = (b.ms / b.M) / Math.max(1e-9, a.ms / a.M);
  report.linear = { perMsg10k: +(a.ms / a.M).toFixed(4), perMsg100k: +(b.ms / b.M).toFixed(4), ratio: +ratio.toFixed(2) };
  check('S8 per message, 100k costs ≤ 2× what 10k costs', ratio <= 2, JSON.stringify(report.linear));
}

/* ---- metamorphic ----------------------------------------------------------- */
const wordMap = W => new Map(W.map(w => [w.h, w.n]));
const META_ON = id => !ONLY || ONLY.has(id);
// S9 renamed
for (const id of ['renamed', 'mixed-1k']) {
  if (!META_ON(id)) continue;
  const c = buildShape(id);
  const from = c.meta.people[c.meta.people.length - 1];
  await openText(page, c.text);
  const a = await snapshot(page);
  await openText(page, render(renameIn(c.events, from, 'Zed Quill'), c.fmt));
  const b = await snapshot(page);
  const diff = a.W.filter((w, i) => !b.W[i] || b.W[i].h !== w.h || b.W[i].n !== w.n).slice(0, 5).map(w => `${w.h} ${w.n} → ${(b.W.find(x => x.h === w.h) || { n: 'gone' }).n}`);
  check(`S9 ${id}: renaming ${from} changes no word and no count`, diff.length === 0 && a.W.length === b.W.length, diff.join(' · '));
}
// S10 twice
for (const id of ['mixed-1k', 'all-odd', 'tokens', 'media-and-words']) {
  if (!META_ON(id)) continue;
  const c = buildShape(id);
  await openText(page, c.text);
  const a = await snapshot(page);
  await openText(page, render(twice(c.events, 30), c.fmt));
  const b = await snapshot(page);
  const bm = wordMap(b.W);
  // With twice the text the chat's own model can learn a longer word (早安 4 + 宝宝 4 →
  // 早安宝宝 8): a word gone into a newly listed longer word that holds it is learning,
  // not miscounting; it is reported, not failed.
  const learnt = [];
  const wrong = a.W.filter(w => {
    if (bm.get(w.h) === 2 * w.n) return false;
    const into = !bm.has(w.h) && b.W.find(x => x.h !== w.h && x.h.includes(w.h) && !a.W.some(y => y.h === x.h) && x.n >= 2 * w.n * 0.5);
    if (into) { learnt.push(`${w.h} ${w.n} → ${into.h} ${into.n}`); return false; }
    return true;
  }).slice(0, 6).map(w => `${w.h} ${w.n} → ${bm.has(w.h) ? bm.get(w.h) : 'gone'}`);
  if (learnt.length) console.log(`  (S10 ${id}: learnt longer words: ${learnt.slice(0, 6).join(' · ')})`);
  const both = new Set(a.W.map(w => w.h).filter(h => bm.has(h)));
  const reordered = a.W.map(w => w.h).filter(h => both.has(h)).join('|') !== b.W.map(w => w.h).filter(h => both.has(h)).join('|');
  check(`S10 ${id}: said twice, every listed word counts twice, in the same order`, wrong.length === 0 && !reordered, wrong.join(' · '));
}
// S11 one day hidden
for (const sh of shapes.filter(s => s.lonely)) {
  if (!META_ON(sh.id)) continue;
  const c = buildShape(sh.id);
  await openText(page, c.text);
  const a = await snapshot(page);
  const day = c.meta.lonely.day;
  await page.evaluate(day => changeCorrections(cc => { cc.periods.push({ from: day, to: day, at: Date.now() }); }), day);
  await settle(page, 200);
  const b = await snapshot(page);
  await page.evaluate(() => changeCorrections(cc => { cc.periods.length = 0; }));
  const bm = wordMap(b.W);
  const moved = a.W.filter(w => bm.has(w.h) && bm.get(w.h) !== w.n).map(w => ({ h: w.h, d: w.n - bm.get(w.h) }));
  const bad = moved.filter(x => x.d !== 1).map(x => `${x.h} −${x.d}`);
  const lone = fold(c.meta.lonely.text);
  const strange = moved.filter(x => !lone.includes(fold(x.h)) && !(a.W.find(w => w.h === x.h).vars || []).some(v => lone.includes(fold(v[0])))).map(x => x.h);
  check(`S11 ${sh.id}: hiding the day of one message lowers exactly its words by one`, bad.length === 0 && strange.length === 0 && moved.length >= 2 && b.M === a.M - 1, JSON.stringify({ moved, bad, strange, M: [a.M, b.M] }));
}
// S12 backgrounds
if (!ONLY) {
  for (const id of ['mixed-1k', 'all-odd']) {
    const fresh = await openViewer();
    await openText(fresh.page, buildShape(id).text);
    const a = await snapshot(fresh.page);
    await fresh.browser.close();
    const shared = snaps[id];
    const diff = shared ? a.W.filter((w, i) => !shared.W[i] || shared.W[i].h !== w.h || shared.W[i].n !== w.n).slice(0, 5).map(w => w.h) : ['not run'];
    check(`S12 ${id}: other chats kept on the device never change What you say most`, diff.length === 0, diff.join(' · '));
  }
}

/* ---- through the pages ---------------------------------------------------- */
async function memOpen(p, name) {
  await p.evaluate(n => openAnalytics(n), name);
  await p.waitForFunction(n => document.getElementById('an-body').dataset.page === n && !document.getElementById('mem-progress'), name, { timeout: 120000 });
  await settle(p, 120);
}
for (const sh of shapes.filter(s => WALK.has(s.id))) {
  const c = buildShape(sh.id);
  await openText(page, c.text);
  if (c.meta.lonely) await page.evaluate(day => changeCorrections(cc => { cc.periods.push({ from: day, to: day, at: Date.now() }); }), c.meta.lonely.day);
  await page.evaluate(() => { window.__inj = undefined; });
  const pages = await page.evaluate(() => { openAnalytics('today'); return null; })
    .then(() => page.waitForFunction(() => document.getElementById('an-body').dataset.page === 'today', null, { timeout: 120000 }))
    .then(() => page.evaluate(() => [...document.querySelectorAll('#mem-nav [data-mem-page]')].map(b => b.dataset.memPage)));
  const badGo = [], txtBad = [];
  for (const p of pages) {
    await memOpen(page, p);
    if (p === 'numbers') await page.evaluate(async () => { await wordStats(); for (const tab of ['words', 'phrases', 'sent', 'emoji', 'expr']) { const b = document.querySelector(`[data-st-tab="${tab}"]`); if (b) b.click(); } });
    const r = await page.evaluate(() => {
      const ok = i => {
        // A first call / photo / location is a memory too (FIRST_KEYS), and a deleted
        // message was sent (the longest conversation may start with one). A notice only
        // as the first line of its day (a "go to that day" jump: Story's month without a
        // quote). Never a hidden copy, a hidden day or a message hidden from Memories.
        const m = state.messages[i];
        const model = memModel(), k = model.msgDay[i] - model.d0;
        if (!m || m._isReactionRecord || m.hiddenCopy) return false;
        if (m.isSystem && !(k >= 0 && k < model.D && model.first[k] === i)) return false;
        return !(k >= 0 && k < model.D && model.hid[k]) && !isRewindHidden(i);
      };
      const out = [];
      for (const el of document.querySelectorAll('#an-body [data-mem-go], #an-body [data-mem-keep]')) {
        const i = Number(el.dataset.memGo !== undefined ? el.dataset.memGo : el.dataset.memKeep);
        if (Number.isInteger(i) && i >= 0 && !ok(i)) out.push(`${i}: ${(state.messages[i] || {}).kind || '?'} "${String((state.messages[i] || {}).text || '').slice(0, 30)}"`);
      }
      const txt = document.getElementById('an-body').innerText;
      return { out, bad: (txt.match(/undefined|NaN|\[object|Invalid Date/) || [])[0] || '' };
    });
    if (r.out.length) badGo.push(`${p}: ${r.out.slice(0, 3).join(' · ')}`);
    if (r.bad) txtBad.push(`${p}: ${r.bad}`);
  }
  const years = await page.evaluate(() => memReviewYears());
  for (const y of years.slice(0, 3)) {
    const t = await page.evaluate(y => { yrOpen(y); const o = []; if (_yr.el) { for (let i = 0; i < _yr.cards.length; i++) { yrShow(i); o.push(document.getElementById('yr-card').innerText); } yrClose(true); } return o.join('\n'); }, y);
    const m = t.match(/undefined|NaN|\[object|Invalid Date/);
    if (m) txtBad.push(`year ${y}: ${m[0]}`);
  }
  await page.evaluate(() => closeAnalytics());
  await page.evaluate(() => changeCorrections(cc => { cc.periods.length = 0; }));
  const inj = await page.evaluate(() => window.__inj);
  const errs = v.errors.splice(0);
  check(`S13 ${sh.id}: every page opens, no broken text, every jump is to a message someone said`, badGo.length === 0 && txtBad.length === 0 && errs.length === 0, [...badGo, ...txtBad, ...errs].slice(0, 5).join(' | '));
  if (c.meta.html) check('S14 text that looks like HTML stays text on every Memories page', inj === undefined, String(inj));
}

check('no network request', v.net.length === 0, v.net.join(', '));
await v.browser.close();
console.log(JSON.stringify({ linear: report.linear }, null, 0));
const failed = results.filter(r => !r.ok);
console.log(`\nmemstress: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
