#!/usr/bin/env node
/* ============================================================
   Scrubber stress suite (real Chromium) — the heaviest test we run.

   Lai (2026-10-12): "drag it vigorously, do all kinds of things like
   searching, or jumping into another page and returning back to drag the
   scrubber, and see whether it freezes". On the 123k-message chat, a seeded
   random sequence of REAL input (Playwright mouse/keyboard on the actual
   controls, no shortcuts into the code where a user could not go):

     drag      press on the timeline, 20–80 moves at 0–6 ms apart, back
               and forth across the whole range, release
     redrag    a new drag the instant the last one is released (no wait)
     fling     20–80 mouse-wheel flicks of ±3,000 px, 8 ms apart
     search    type a query, press Enter several times (next match), maybe
               click a result card in the side panel, maybe clear
     date      pick a random date in the date picker
     memories  open Memories → Days → click a day → "Open this day" → "Back to Memories"
               → close → drag at once;  or Today → a Rewind card → drag
     gallery   open the media gallery → a photo → Esc → Esc → drag
     panel     bookmarks panel open/close, settings open/close
     correct   hide/show a memory (a correction: re-applies and rebuilds
               the window through the DOM queue) while dragging
     theme     switch theme / language; resize desktop ↔ phone
     refresh   soft refresh

   After every step (most steps also skip waiting, so operations pile up):
     • the page answers within 5 s (no freeze),
     • the DOM queue drains within 20 s (nothing stuck),
     • render-window invariant (L-03) and rows in memory bounded,
     • the chat is never blank once settled.
   Throughout: a 50 ms heartbeat and a long-task observer record the
   longest main-thread stall; heap is compared at the start and the end.
   At the end the oldest and newest messages must both be reachable.

   Usage: node tests/e2e/stress.mjs [--ops 500] [--seed 7] [--messages 500000]
   Exit 1 on any failure. Takes ~10 minutes at 500 operations.
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openViewer, loadFixture, windowState, settle, makeChecker } from './harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OPS = +arg('ops', '500'), N = arg('messages', '500000');
let seed = +arg('seed', '7');
const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const dir = `tests/out/fx-bench-${N}`;
if (!fs.existsSync(dir + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', dir, '--messages', N, '--media', '12000'], { stdio: 'inherit' });

const { results, check } = makeChecker();
const { browser, page, errors, net } = await openViewer();
const t0 = Date.now();
await loadFixture(page, dir, { timeout: 600000 });
console.log(`loaded ${N} messages in ${Date.now() - t0} ms; running ${OPS} operations (seed ${arg('seed', '7')})`);
// The first-open "Which one are you?" banner is answered like a reader would.
await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });

/* Freeze monitor: heartbeat gaps + long tasks, inside the page. */
await page.evaluate(() => {
  const m = window.__stress = { maxGap: 0, gapAt: '', long: 0, longMax: 0, longOver500: 0, last: performance.now(), label: '', ours: false, from: 0 };
  setInterval(() => { const now = performance.now(), g = m.ours ? 0 : now - m.last; if (g > m.maxGap) { m.maxGap = g; m.gapAt = m.label; } m.last = now; }, 50);
  try {
    new PerformanceObserver(l => { for (const e of l.getEntries()) { if (e.startTime < m.from) continue; m.long++; if (e.duration > m.longMax) m.longMax = e.duration; if (e.duration > 500) m.longOver500++; } })
      .observe({ type: 'longtask', buffered: false });
  } catch (_) { /* no long-task API */ }
});
/* What is really held: a full collection through the browser, twice. The page's own gc() left up to
   110 MB of garbage in the number (2026-12-22: 234 "MB" for 123 held), and where that number started
   depended on how far the idle work had come, so X8 failed or passed by chance at the same product.
   Everything that is built once and kept (Memories, the search index) is opened before the start,
   so from there on only a leak can make it grow. The heartbeat rests during a collection: that
   stall is ours, not the viewer's. */
const cdp = await page.context().newCDPSession(page);
const heap = async () => {
  await page.evaluate(() => { window.__stress.ours = true; });
  for (let k = 0; k < 2; k++) await cdp.send('HeapProfiler.collectGarbage');
  const mb = (await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576;
  await page.evaluate(() => new Promise(done => setTimeout(() => { window.__stress.last = performance.now(); window.__stress.ours = false; done(); }, 60)));
  return mb;
};
for (const p of ['today', 'numbers', 'story', 'words', 'days', 'collections', 'keepsake']) {
  await page.evaluate(p => openAnalytics(p), p);
  await page.waitForFunction(p => document.getElementById('an-body').dataset.page === p && !document.getElementById('mem-progress'), p, { timeout: 60000 });
  await page.waitForTimeout(p === 'today' ? 6000 : 500);
}
await page.keyboard.press('Escape');
await page.fill('#search-input', 'needle42'); await page.waitForTimeout(2500); await page.fill('#search-input', '');
await settle(page, 1000);
const heap0 = await heap();
await page.evaluate(() => { const m = window.__stress; m.maxGap = 0; m.long = m.longMax = m.longOver500 = 0; m.from = performance.now(); });   // stalls are counted from here

const ROW_CAP = 5500;
const answer = async (ms = 5000) => {
  const t = Date.now();
  const ok = await Promise.race([page.evaluate(() => 1).then(() => true), new Promise(r => setTimeout(() => r(false), ms))]);
  return ok ? Date.now() - t : -1;
};
const drained = () => page.waitForFunction(() => { try { return !isDomBusy(); } catch (_) { return true; } }, null, { timeout: 20000 }).then(() => true).catch(() => false);
const overlayOpen = () => page.evaluate(() => ['analytics', 'gallery', 'bookmarks', 'settings-modal', 'lightbox', 'corr-modal'].some(id => { const e = document.getElementById(id); return e && e.classList.contains('open'); }));
const closeAll = async () => { for (let k = 0; k < 4 && await overlayOpen(); k++) { await page.keyboard.press('Escape'); await page.waitForTimeout(60); } };
const slider = async () => page.locator('#tl-slider').boundingBox();
const label = l => page.evaluate(l => { window.__stress.label = l; }, l);

async function drag(moves = 20 + Math.floor(rnd() * 60)) {
  const b = await slider();
  if (!b) return;
  const y = b.y + b.height / 2, x = f => b.x + 4 + f * (b.width - 8);
  await page.mouse.move(x(rnd()), y);
  await page.mouse.down();
  for (let k = 0; k < moves; k++) {
    // vigorous: big jumps across the range, sometimes tiny wiggles
    const f = rnd() < 0.7 ? rnd() : Math.min(1, Math.max(0, rnd() * 0.05 + (k % 2 ? 0.9 : 0.05)));
    await page.mouse.move(x(f), y, { steps: rnd() < 0.3 ? 3 : 1 });
    const w = Math.floor(rnd() * 7);
    if (w) await page.waitForTimeout(w);
  }
  await page.mouse.up();
}
async function fling() {
  const b = await page.locator('#chat-area').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  const dirn = rnd() < 0.5 ? -1 : 1, n = 20 + Math.floor(rnd() * 60);
  for (let k = 0; k < n; k++) { await page.mouse.wheel(0, dirn * 3000); await page.waitForTimeout(8); }
}
const WORDS = ['needle1', 'needle42', 'needle99', 'ok', 'see you', 'lunch', 'slider bug', '好的', 'zzzz-nothing'];
async function search() {
  await page.click('#search-input');
  await page.fill('#search-input', pick(WORDS));
  await page.waitForTimeout(120 + Math.floor(rnd() * 300));
  for (let k = Math.floor(rnd() * 5); k > 0; k--) { await page.keyboard.press(rnd() < 0.8 ? 'Enter' : 'Shift+Enter'); await page.waitForTimeout(Math.floor(rnd() * 80)); }
  if (rnd() < 0.5) {
    const cards = await page.$$('.sp-result');
    if (cards.length) await cards[Math.floor(rnd() * Math.min(cards.length, 8))].click().catch(() => {});
  }
  if (rnd() < 0.4) await page.fill('#search-input', '');
}
async function datePick() {
  const v = await page.evaluate(r => { const p = document.getElementById('date-picker'); const a = Date.parse(p.min), b = Date.parse(p.max); return new Date(a + r * (b - a)).toISOString().slice(0, 10); }, rnd());
  await page.evaluate(v => { const p = document.getElementById('date-picker'); p.value = v; p.dispatchEvent(new Event('change', { bubbles: true })); }, v);
}
async function memories() {
  await page.click('#analytics-btn');
  await page.waitForSelector('#an-body .an-card, #an-body .mem-empty', { timeout: 30000 });
  if (rnd() < 0.5) {
    await page.click('[data-mem-page="days"]');
    await page.waitForSelector('.mem-cal-svg', { timeout: 30000 });
    // A day opens beside the calendar first, then in the chat (since 2026-12-04; this looked for the
    // old cells until 2026-12-22 and never got as far as the chat).
    const cells = await page.$$('rect[data-mem-peek]');
    await cells[Math.floor(rnd() * cells.length)].click();
    await page.click('#mem-peek [data-mem-day]');
  } else {
    await page.click('[data-mem-page="today"]');
    await page.waitForSelector('.an-rewind-card', { timeout: 30000 });
    await page.click('.an-rewind-card >> nth=0');
  }
  if (rnd() < 0.6) await drag(10 + Math.floor(rnd() * 20));       // drag before the jump has landed
  if (rnd() < 0.5 && await page.isVisible('#chat-back-pill')) {
    await page.click('#chat-back-pill');                             // back to Memories…
    await page.waitForTimeout(100 + Math.floor(rnd() * 200));
    await closeAll();                                                // …and out again
  }
  await drag();
}
async function gallery() {
  if (!(await page.isVisible('#gallery-btn'))) return;
  await page.click('#gallery-btn');
  await page.waitForTimeout(300);
  const items = await page.$$('#gal-body .gal-clickable');
  if (items.length) { await items[Math.floor(rnd() * Math.min(items.length, 30))].click().catch(() => {}); await page.waitForTimeout(200); }
  await closeAll();
  await drag();
}
async function panels() {
  const id = pick(['#bookmarks-btn', '#refresh-menu-btn']);
  if (await page.isVisible(id)) { await page.click(id); await page.waitForTimeout(150); }
  await closeAll();
}
async function correct() {
  const idx = await page.evaluate(() => { const rows = state.chatArea.querySelectorAll('.msg-row[data-msg-idx]'); return rows.length ? +rows[Math.floor(rows.length / 2)].dataset.msgIdx : -1; });
  if (idx < 0) return;
  const p = page.evaluate(i => setRewindHidden(i, !isRewindHidden(i)), idx);
  await drag(15);                                                    // drag while the correction re-renders
  await p;
}
async function theme() {
  const r = rnd();
  if (r < 0.4) await page.evaluate(t => { settings.theme = t; applySettings(settings); }, pick(['bright', 'dark', 'light', 'clean']));
  else if (r < 0.6) await page.evaluate(() => setLanguage(CURRENT_LANG === 'zh' ? 'en' : 'zh'));
  else await page.setViewportSize(rnd() < 0.5 ? { width: 390, height: 844 } : { width: 1280, height: 860 });
}
const OPS_LIST = [
  ['drag', drag, 30], ['redrag', async () => { await drag(); await drag(); await drag(); }, 10], ['fling', fling, 12],
  ['search', search, 12], ['date', datePick, 8], ['memories', memories, 8], ['gallery', gallery, 4],
  ['panel', panels, 3], ['correct', correct, 4], ['theme', theme, 4], ['refresh', () => page.evaluate(() => softRefreshChat()), 3],
  ['top', () => page.evaluate(() => { state.chatArea.scrollTop = 0; }), 1], ['bottom', () => page.evaluate(() => { state.chatArea.scrollTop = state.chatArea.scrollHeight; }), 1],
];
const total = OPS_LIST.reduce((s, o) => s + o[2], 0);
const chooseOp = () => { let r = rnd() * total; for (const o of OPS_LIST) { if ((r -= o[2]) < 0) return o; } return OPS_LIST[0]; };

let worstAnswer = 0, stuck = 0, frozen = 0, badInv = 0, blank = 0, maxRows = 0, firstFail = '';
const counts = {};
const fail = s => { if (!firstFail) firstFail = s; console.log('  ! ' + s); };      // said at once: a run that is cut short must not look clean
const heaps = [];
for (let k = 0; k < OPS; k++) {
  const [name, fn] = chooseOp();
  counts[name] = (counts[name] || 0) + 1;
  await label(`#${k} ${name}`);
  try { await fn(); } catch (e) { fail(`#${k} ${name} threw: ${String(e.message || e).slice(0, 160)}`); errors.push(`op ${name}: ${e.message}`); await closeAll().catch(() => {}); }
  if (k % 25 === 24) heaps.push(Math.round(await heap()));
  const a = await answer();
  if (a < 0) { frozen++; fail(`#${k} ${name}: page did not answer within 5 s`); continue; }
  worstAnswer = Math.max(worstAnswer, a);
  // Let operations pile up most of the time; check fully every few steps.
  if (k % 4 !== 3 && rnd() < 0.7) continue;
  await closeAll();
  if (!(await drained())) { stuck++; fail(`#${k} ${name}: DOM queue still busy after 20 s`); continue; }
  await settle(page, 80);
  const w = await windowState(page);
  maxRows = Math.max(maxRows, w.end - w.start);
  if (w.refOutside || w.refMissingInside || w.detachedInside || w.end - w.start > ROW_CAP) { badInv++; fail(`#${k} ${name}: invariant window=[${w.start},${w.end}) out=${w.refOutside} miss=${w.refMissingInside} det=${w.detachedInside}`); }
  if (w.visible === 0) { blank++; fail(`#${k} ${name}: blank chat window=[${w.start},${w.end}) scroll=${w.scrollTop}/${w.scrollHeight}`); }
  if (k % 50 === 49) console.log(`  … ${k + 1} ops, ${Math.round((Date.now() - t0) / 1000)} s`);
}
await closeAll();
await page.setViewportSize({ width: 1280, height: 860 });
const mon = await page.evaluate(() => window.__stress);

/* The ends must still be reachable. */
const b = await slider();
await page.mouse.move(b.x + b.width - 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width + 40, b.y + b.height / 2); await page.mouse.up();
await drained(); await settle(page, 600);
const wEnd = await windowState(page);
await page.mouse.move(b.x + 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x - 40, b.y + b.height / 2); await page.mouse.up();
await drained(); await settle(page, 600);
const wStart = await windowState(page);
const heap1 = await heap();

console.log(`  ops: ${JSON.stringify(counts)}`);
console.log(`  longest main-thread stall ${Math.round(mon.maxGap)} ms (at ${mon.gapAt}); long tasks ${mon.long}, longest ${Math.round(mon.longMax)} ms, >500 ms: ${mon.longOver500}`);
console.log(`  slowest answer ${worstAnswer} ms; max rows in DOM ${maxRows}; heap ${heap0.toFixed(1)} → ${heap1.toFixed(1)} MB; every 25 operations: ${heaps.join(' ')}`);
check(`X1 ${OPS} operations: the page always answered (no freeze)`, frozen === 0, firstFail);
check('X2 the DOM queue always drained (nothing stuck)', stuck === 0, firstFail);
check('X3 render-window invariant after every checked step', badInv === 0, firstFail);
check('X4 the chat was never left blank', blank === 0, firstFail);
check('X5 no main-thread stall over 2.5 s', mon.maxGap < 2500, `${Math.round(mon.maxGap)} ms at ${mon.gapAt}`);
check('X6 the newest message is reachable at the end', wEnd.end === wEnd.total && wEnd.visible > 0, `end=${wEnd.end}/${wEnd.total} visible=${wEnd.visible}`);
check('X7 the oldest message is reachable at the end', wStart.start === 0 && wStart.visible > 0, `start=${wStart.start} visible=${wStart.visible}`);
check('X8 no memory leak (held after a full collection, everything opened once before: grew < 25 MB)', heap1 - heap0 < 25, `${heap0.toFixed(1)} → ${heap1.toFixed(1)} MB`);
check('X9 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
check('X10 zero network requests', net.length === 0, net.slice(0, 3).join(', '));
await browser.close();
fs.writeFileSync('tests/out/stress-results.json', JSON.stringify({ when: new Date().toISOString(), ops: OPS, seed: arg('seed', '7'), counts, monitor: mon, worstAnswer, maxRows, heap0, heap1, results }, null, 1));
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
