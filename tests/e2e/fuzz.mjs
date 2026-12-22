#!/usr/bin/env node
/* ============================================================
   test:fuzz — broken and strange exports, in real Chromium.

   Every case from tests/fuzz-exports.mjs is dropped onto a fresh page
   (the user's own path: a drop) and must end in a chat, "which chat?", or
   a plain message in the reader's language — never a page error, a hang,
   a network request, or "undefined" / "NaN" / "[object Object]" /
   "Invalid Date" / half a character on the screen. Whatever opens must
   build its Memories, and every Memories page must render.

     node tests/e2e/fuzz.mjs            ~70 cases (≤ 5 min)
     node tests/e2e/fuzz.mjs --long     bigger sizes, more seeds, a 1 GB bomb
     node tests/e2e/fuzz.mjs --only zip: run the cases whose name starts so
   ============================================================ */
import { openViewer, dropFiles, settle, VIEWER } from './harness.mjs';
import { pathToFileURL } from 'node:url';
import { buildCases } from '../fuzz-exports.mjs';

const LONG = process.argv.includes('--long');
const onlyAt = process.argv.indexOf('--only');
const ONLY = onlyAt > 0 ? process.argv[onlyAt + 1] : null;
// --only keeps the base chats too: other cases compare their counts with them.
const cases = buildCases({ long: LONG }).filter(c => !ONLY || c.name.startsWith(ONLY) || c.name.startsWith('base:'));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? '  — ' + String(detail).slice(0, 400) : ''}`);
};

const { browser, page, net, errors } = await openViewer();
// Long main-thread blocks, from the page's own observer (survives every reload).
await page.addInitScript(() => {
  window.__maxTask = 0;
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__maxTask = Math.max(window.__maxTask, e.duration); }).observe({ entryTypes: ['longtask'] }); } catch (_) { /* no longtask API */ }
});

const BAD = /\bundefined\b|\bNaN\b|\[object Object\]|Invalid Date|Infinity/;
const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const NEG = /(^|[^\w.-])-\d[\d,]*\s*(messages?|days?|times|photos?|words?|条|天|次|张|个)/;
const counts = {};
const t0all = Date.now();

for (const c of cases) {
  const lang = c.lang || (results.length % 2 ? 'zh' : 'en');
  const rawText = c.files.map(f => f.data.subarray(0, 1 << 20).toString('latin1')).join('');
  const budget = c.budgetMs || 20000;
  await page.goto(pathToFileURL(VIEWER).href);
  await page.evaluate(l => setLanguage(l), lang);
  errors.length = 0;
  const net0 = net.length, t0 = Date.now();
  await dropFiles(page, c.files);
  let outcome = 'timeout';
  try {
    const h = await page.waitForFunction(() => {
      if (document.querySelector('#chat-chooser.open')) return 'chooser';
      const le = document.querySelector('.load-error');
      if (le && le.textContent.trim()) return le.tagName === 'H2' ? 'notchat' : 'error';
      const toast = document.querySelector('#corr-toast.open');
      if (toast && !state.messages.length) return 'error';
      if (state.messages.length && document.querySelector('#chat-area .msg-row') && !document.getElementById('loading')) return 'chat';
      return false;
    }, null, { timeout: budget, polling: 100 });
    outcome = await h.jsonValue();
  } catch (_) { /* timeout: reported below */ }
  const ms = Date.now() - t0;
  const fails = [];
  const want = c.expect;
  if (outcome === 'timeout') fails.push(`no result within ${budget} ms`);
  else if (want === 'chat' && outcome !== 'chat') fails.push(`expected a chat, got ${outcome}`);
  else if (want === 'error' && outcome !== 'error' && outcome !== 'notchat') fails.push(`expected a message, got ${outcome}`);
  else if (want === 'chooser' && outcome !== 'chooser') fails.push(`expected "which chat?", got ${outcome}`);

  let info = {};
  if (outcome === 'error' || outcome === 'notchat') {
    const msg = await page.evaluate(() => { const e = document.querySelector('.load-error') || document.querySelector('#corr-toast'); return e ? e.textContent.trim() : ''; });
    info.msg = msg.slice(0, 120);
    if (!msg) fails.push('an empty message');
    if (lang === 'zh' && !/[一-鿿]/.test(msg)) fails.push('message not in Chinese: ' + msg.slice(0, 80));
    if (lang === 'en' && /[一-鿿]/.test(msg.replace(/“[^”]*”/g, ''))) fails.push('message not in English: ' + msg.slice(0, 80));
    if (c.msgKey) { const want = await page.evaluate(k => t(k), c.msgKey); if (msg !== want) fails.push(`message is not ${c.msgKey}: ${msg.slice(0, 80)}`); }
  }
  if (outcome === 'chat') {
    await settle(page, 200);
    const n = await page.evaluate(() => state.messages.length);
    counts[c.name] = n; info.n = n;
    if (c.sameAs && counts[c.sameAs] !== undefined && n !== counts[c.sameAs]) fails.push(`${n} messages, ${c.sameAs} had ${counts[c.sameAs]}`);
    if (c.minCount && n < c.minCount) fails.push(`${n} messages < ${c.minCount}`);
    // Memories: the engine builds, the lists hold whole positive counts, every page renders.
    const mem = await page.evaluate(async ({ allPages, budget }) => {
      const out = { ok: false, texts: [], bad: [] };
      const v = await Promise.race([memCore(), new Promise(r => setTimeout(() => r('timeout'), budget))]);
      if (v === 'timeout') { out.err = 'memCore timeout'; return out; }
      if (!v) { out.err = 'memCore gave nothing'; return out; }
      for (const w of v.words({ k: 50 }) || []) {
        const nn = w.count !== undefined ? w.count : w.n;
        if (!(Number.isFinite(nn) && nn > 0)) out.bad.push(['word', w.text || w.head || w.key, nn]);
      }
      for (const p of v.phrases({ k: 30 }) || []) {
        const nn = p.count !== undefined ? p.count : p.n;
        if (!(Number.isFinite(nn) && nn > 0)) out.bad.push(['phrase', p.text || p.head || p.key, nn]);
      }
      openAnalytics('today');
      await new Promise(r => setTimeout(r, 120));
      const pages = allPages ? memPages() : ['today', 'words', 'numbers'].filter(p => memPages().includes(p));
      for (const p of pages) {
        memShowPage(p);
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        await new Promise(r => setTimeout(r, 60));
        out.texts.push([p, document.getElementById('analytics').innerText]);
      }
      closeAnalytics();
      out.ok = true;
      return out;
    }, { allPages: !!c.memPages || n < 2000, budget: Math.max(30000, budget) });
    if (!mem.ok) fails.push('Memories: ' + mem.err);
    if (mem.bad && mem.bad.length) fails.push('Memories counts: ' + JSON.stringify(mem.bad.slice(0, 3)));
    for (const [p, txt] of mem.texts || []) {
      const b = BAD.exec(txt); if (b && !rawText.includes(b[0])) fails.push(`Memories ${p}: "${txt.slice(Math.max(0, b.index - 40), b.index + 40).replace(/\s+/g, ' ')}"`);
      const l = LONE.exec(txt); if (l) fails.push(`Memories ${p}: half a character at ${l.index}: "${txt.slice(Math.max(0, l.index - 20), l.index + 5)}"`);
      const g = NEG.exec(txt); if (g) fails.push(`Memories ${p}: a negative count "${g[0]}"`);
    }
  }
  if (outcome !== 'timeout') {
    const vis = await page.evaluate(() => document.body.innerText);
    const b = BAD.exec(vis); if (b && !rawText.includes(b[0])) fails.push(`screen: "${vis.slice(Math.max(0, b.index - 40), b.index + 40).replace(/\s+/g, ' ')}"`);
    const l = LONE.exec(vis); if (l) fails.push(`screen: half a character "${vis.slice(Math.max(0, l.index - 20), l.index + 5)}"`);
  }
  const maxTask = await page.evaluate(() => window.__maxTask || 0).catch(() => 0);
  if (maxTask > (c.maxTaskMs || 5000)) fails.push(`main thread blocked ${Math.round(maxTask)} ms (at most ${c.maxTaskMs || 5000})`);
  if (errors.length) fails.push('page errors: ' + errors.slice(0, 2).join(' | '));
  if (net.length > net0) fails.push('network: ' + net.slice(net0).join(', '));
  check(`${c.name} → ${outcome} (${ms} ms${maxTask > 200 ? `, longest task ${Math.round(maxTask)} ms` : ''})`, fails.length === 0, fails.join('; ') || JSON.stringify(info));
}

await browser.close();
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed in ${Math.round((Date.now() - t0all) / 1000)} s`);
process.exit(failed.length ? 1 : 0);
