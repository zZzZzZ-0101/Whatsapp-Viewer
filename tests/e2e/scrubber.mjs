#!/usr/bin/env node
/* ============================================================
   Scrubber / navigation regression suite (real Chromium).

   Encodes, as executable scenarios, every way Lai reported the
   timeline scrubber "collapsing" between May and June 2026:

     S1  Analytics → Rewind → click a memory → drag scrubber both ways
     S2  Search result far in the past → drag scrubber to the newest end
     S3  Ten rapid back/forward drags (the "after a few rounds" report)
     S4  Date-picker jump to the start → organic scroll down (lazy load)
     S5  Interrupted drag: a new drag starts before the previous render lands
     S6  Soft refresh after S3 still lands on a populated window
     S8  L-14: a sustained fast flick upward (wheel, 3,000 px per 16 ms):
         never blank, never stuck at the top edge, ≥ 18 messages read back
         per rendered frame
     S9  a background (lazy) load never cancels a jump queued before it
         sampled every frame — no blank viewport, no frame "starved" at the
         top edge waiting for the next chunk, and real distance read back
     S7  200 seeded random operations (drags, jumps, searches, date picks,
         scrolls, soft refresh), the invariant checked after every one

   L-03 render-window invariant, asserted after EVERY step — and at every
   frame while the chat is first drawn (2026-11-25):
     state.messageEls[i] non-null ⟺ renderStartIdx <= i < renderEndIdx,
     every row inside the window connected, and rows in memory bounded.

   After every step we assert what the USER sees, not just internal
   state: message rows inside the visible viewport, the window
   invariant, and that the newest message is reachable.

   Usage: node tests/e2e/scrubber.mjs [fixtureDir]
   (default fixture: tests/out/fx-big, generated if missing)
   Exit code 1 if any check fails.
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openViewer, loadFixture, windowState, dragSlider, settle, makeChecker } from './harness.mjs';

const dir = process.argv[2] || 'tests/out/fx-big';
if (!fs.existsSync(dir + '/_chat.txt')) {
  execFileSync('node', ['tests/gen-fixture.mjs', '--out', dir, '--messages', '60000', '--media', '1500'], { stdio: 'inherit' });
}

const { results, check } = makeChecker();
const { browser, page, errors } = await openViewer();
// While the chat is first drawn (rows are built over several frames), the
// invariant must hold at EVERY frame: the window used to claim its whole
// range first (561 rows "inside" without an element; CI, 2026-11-25).
await page.evaluate(() => {
  window.__inv = { frames: 0, bad: 0, worst: 0 };
  const tick = () => {
    if (state.chatArea && state.messages.length) {
      let miss = 0, out = 0;
      for (let i = 0; i < Math.max(state.messageEls.length, state.renderEndIdx); i++) {
        const inside = i >= state.renderStartIdx && i < state.renderEndIdx;
        if (inside && !state.messageEls[i]) miss++;
        if (!inside && state.messageEls[i]) out++;
      }
      window.__inv.frames++;
      if (miss || out) { window.__inv.bad++; window.__inv.worst = Math.max(window.__inv.worst, miss + out); }
    }
    if (window.__inv.frames < 90) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const loadMs = await loadFixture(page, dir);
console.log(`loaded ${dir} in ${loadMs} ms`);
const ROW_CAP = 5500;   // TRIM_THRESHOLD: the most rows the window may ever hold

/* L-03: exactly the window has rows, all of them live. */
function invariantOk(w) {
  return w.refOutside === 0 && w.refMissingInside === 0 && w.detachedInside === 0 && (w.end - w.start) <= ROW_CAP;
}
const invDetail = w => `window=[${w.start},${w.end}) refOutside=${w.refOutside} missing=${w.refMissingInside} detached=${w.detachedInside}`;
{
  const w = await windowState(page);
  check('L-03 invariant right after load (no prebuilt rows)', invariantOk(w), invDetail(w));
  await page.waitForFunction(() => window.__inv.frames >= 30, null, { timeout: 30000 }).catch(() => {});
  const inv = await page.evaluate(() => window.__inv);
  check('L-03 invariant at every frame while the chat is first drawn', inv.frames >= 30 && inv.bad === 0, JSON.stringify(inv));
}

async function assertHealthy(label, { expectEnd = false, expectStart = false } = {}) {
  const w = await windowState(page);
  check(`${label}: render-window invariant`, invariantOk(w), invDetail(w));
  const healthy = w.visible > 0 && w.refMissingInside === 0 && w.detachedInside === 0 && w.end > w.start;
  check(`${label}: chat shows messages`, healthy,
    `visible=${w.visible} window=[${w.start},${w.end}) dom=${w.domRows} scrollTop=${w.scrollTop}/${w.scrollHeight} missing=${w.refMissingInside} detached=${w.detachedInside}`);
  if (expectEnd) {
    const atBottom = w.scrollTop + w.clientHeight >= w.scrollHeight - 8;
    check(`${label}: newest message reachable`, w.end === w.total && atBottom, `end=${w.end}/${w.total} atBottom=${atBottom} slider=${w.slider}`);
  }
  if (expectStart) check(`${label}: oldest message reachable`, w.start === 0, `start=${w.start} slider=${w.slider}`);
  return w;
}

// ---- S1 ------------------------------------------------------------------
console.log('\nS1  Rewind → drag');
await page.click('#analytics-btn');
await page.waitForSelector('.an-rewind-card', { timeout: 60000 });
await page.locator('.an-rewind-card').first().click();
await settle(page, 600);
await assertHealthy('S1 after rewind jump');
await dragSlider(page, 0.5, 1.0); await settle(page, 600);
await assertHealthy('S1 drag to end', { expectEnd: true });
await dragSlider(page, 1.0, 0.0); await settle(page, 600);
await assertHealthy('S1 drag to start', { expectStart: true });
await dragSlider(page, 0.0, 1.0); await settle(page, 600);
await assertHealthy('S1 drag back to end', { expectEnd: true });

// ---- S2 ------------------------------------------------------------------
console.log('\nS2  Search far back → scrub forward');
await page.fill('#search-input', 'needle1');
await page.waitForTimeout(500);
await settle(page, 600);
await assertHealthy('S2 after search jump');
await dragSlider(page, 0.05, 1.0); await settle(page, 600);
await assertHealthy('S2 scrub to end', { expectEnd: true });
await page.fill('#search-input', ''); await settle(page);

// ---- S3 ------------------------------------------------------------------
console.log('\nS3  Ten rapid back/forward drags');
for (let k = 0; k < 10; k++) {
  await dragSlider(page, k % 2 ? 0.0 : 1.0, k % 2 ? 1.0 : 0.0, 4, 15);
  await page.waitForTimeout(60);              // do NOT settle: rapid user
}
await settle(page, 800);
await assertHealthy('S3 after 10 rapid drags (ends at newest)', { expectEnd: true });

// ---- S4 ------------------------------------------------------------------
console.log('\nS4  Date jump to start (after leaving it) → organic scroll down');
const firstDate = await page.evaluate(() => document.getElementById('date-picker').min);
await page.fill('#date-picker', firstDate);
await page.dispatchEvent('#date-picker', 'change');
await settle(page, 600);
await assertHealthy('S4 after date jump', { expectStart: true });
// 400 ms between scrolls: faster than the 180 ms DOM-op settle window is a
// test artifact, not user behaviour (verified 2026-10-10 with real wheel input).
for (let k = 0; k < 12; k++) {
  await page.evaluate(() => { state.chatArea.scrollTop = state.chatArea.scrollHeight; });
  await page.waitForTimeout(400);
}
await settle(page, 600);
const s4 = await assertHealthy('S4 after organic scroll');
check('S4 lazy loader advanced the window', s4.end > 2500, `end=${s4.end}`);

// ---- S5 ------------------------------------------------------------------
console.log('\nS5  Interrupted drags (no settle between)');
await dragSlider(page, 0.2, 0.0, 3, 5);
await dragSlider(page, 0.0, 1.0, 3, 5);
await settle(page, 800);
await assertHealthy('S5 interrupted drag lands at newest', { expectEnd: true });

// ---- S6 ------------------------------------------------------------------
console.log('\nS6  Soft refresh');
await page.evaluate(() => softRefreshChat());
await settle(page, 600);
await assertHealthy('S6 after soft refresh');

// ---- S7 ------------------------------------------------------------------
console.log('\nS7  200 seeded random operations');
{
  let seed = 20261011;
  const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  const ops = [
    async () => { const a = rnd(), b = rnd(); await dragSlider(page, a, b, 3, 10); },
    async () => { await page.evaluate(i => navigateTo(i), Math.floor(rnd() * 60000)); },
    async () => { await page.fill('#search-input', 'needle' + Math.floor(rnd() * 120)); await page.waitForTimeout(250); },
    async () => { await page.fill('#search-input', ''); },
    async () => { await page.evaluate(f => { state.chatArea.scrollTop = f * state.chatArea.scrollHeight; }, rnd()); },
    async () => { await page.evaluate(() => { state.chatArea.scrollTop = 0; }); },
    async () => { await page.evaluate(() => { state.chatArea.scrollTop = state.chatArea.scrollHeight; }); },
    async () => { await page.evaluate(() => softRefreshChat()); },
  ];
  let bad = 0, blank = 0, firstBad = '';
  for (let k = 0; k < 200; k++) {
    const op = Math.floor(rnd() * ops.length);
    await ops[op]();
    if (k % 3 === 0) await settle(page, 120); else await page.waitForTimeout(30);
    await settle(page, 60);
    const w = await windowState(page);
    if (!invariantOk(w)) { bad++; if (!firstBad) firstBad = `op#${k} kind=${op} ` + invDetail(w); }
    if (w.visible === 0) { blank++; if (!firstBad) firstBad = `op#${k} kind=${op} blank ` + invDetail(w); }
  }
  check('S7 invariant held after all 200 operations', bad === 0, firstBad || '');
  check('S7 never left a blank chat', blank === 0, firstBad || '');
  await page.fill('#search-input', ''); await settle(page);
}

// ---- S8 ------------------------------------------------------------------
console.log('\nS8  Fast flick upward (L-14)');
{
  await page.evaluate(() => { state.chatArea.scrollTop = state.chatArea.scrollHeight; });
  await page.evaluate(() => navigateTo(state.messages.length - 1));
  await settle(page, 600);
  const topIdx = () => page.evaluate(() => {
    const ca = state.chatArea, r = ca.getBoundingClientRect();
    for (const row of ca.querySelectorAll('.msg-row[data-msg-idx]')) { const b = row.getBoundingClientRect(); if (b.bottom > r.top + 1 && b.height > 0) return +row.dataset.msgIdx; }
    return -1;
  });
  const startIdx = await topIdx();
  // Per-frame sampler inside the page.
  await page.evaluate(() => {
    window.__flick = { frames: 0, blank: 0, starved: 0, stop: false };
    const ca = state.chatArea;
    const tick = () => {
      const f = window.__flick;
      if (f.stop) return;
      f.frames++;
      const r = ca.getBoundingClientRect();
      let vis = 0;
      for (const row of ca.querySelectorAll('.msg-row[data-msg-idx]')) {
        const b = row.getBoundingClientRect();
        if (b.bottom > r.top && b.top < r.bottom && b.height > 0) { vis = 1; break; }
      }
      if (!vis) f.blank++;
      if (ca.scrollTop < 40 && state.renderStartIdx > 0) f.starved++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const box = await page.locator('#chat-area').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const t0 = Date.now();
  while (Date.now() - t0 < 4000) { await page.mouse.wheel(0, -3000); await page.waitForTimeout(16); }
  const f = await page.evaluate(() => { window.__flick.stop = true; return window.__flick; });
  await settle(page, 400);
  const w = await windowState(page);
  const readBack = startIdx - (await topIdx());
  console.log(`  flick: frames=${f.frames} blank=${f.blank} starved=${f.starved} readBack=${readBack} msgs`);
  check('S8 no blank viewport during the flick', f.blank === 0, `blank frames=${f.blank}/${f.frames}`);
  check('S8 never stuck at the top edge waiting for content (≤ 1 frame)', f.starved <= 1, `starved=${f.starved}/${f.frames}`);
  // Read-back per rendered frame: how much the loader delivers each time the
  // browser draws — the thing L-14 is about. An absolute count ("> 2,000 in
  // 4 s") measured the machine instead: the same file read 1,917–2,423 here,
  // and a slower CI runner draws fewer frames. Same-VM A/B, 2026-10-14:
  // Phase 4 file 22.8–22.9 per frame, this one 23.2–24.9. The floor catches
  // a loader that stopped. (2026-10-15: per frame alone was noisy too —
  // see below.)
  const perFrame = readBack / Math.max(1, f.frames);
  // Either measure alone is unfair: the total depends on the machine (1,968
  // on one fresh clone), the per-frame rate on how many frames that run got
  // (119–161 for the same build, same 2,827 messages). A real regression
  // lowers both, so either one passing is enough.
  check('S8 the flick reads far back (≥ 2,000 messages, or ≥ 18 per frame on a slower machine)', readBack >= 2000 || (perFrame >= 18 && readBack >= 1000), `readBack=${readBack} messages in ${f.frames} frames = ${perFrame.toFixed(1)}/frame`);
  check('S8 invariant after the flick', invariantOk(w), invDetail(w));
}

// ---- S9 ------------------------------------------------------------------
console.log('\nS9  A background load never cancels a jump (2026-10-14)');
{
  // A jump is queued, and right after it a lazy load (what a scroll event
  // queues): the jump must still run. Before, the lazy load took a newer
  // generation and the jump was skipped as stale — the drag's release
  // landed nowhere and the thumb snapped back.
  const r = await page.evaluate(async () => {
    const target = Math.floor(state.messages.length * 0.37);
    let ran = false;
    const nav = enqueueDomOp(async isCurrent => { if (!isCurrent()) return; await ensureRendered(target, isCurrent); ran = true; scrollMsgIntoView(target, 'start'); });
    enqueueDomOp(async isCurrent => { if (isCurrent()) await loadOlderChunk(); }, { background: true });
    await nav; await new Promise(r => setTimeout(r, 300));
    return { ran, inWindow: target >= state.renderStartIdx && target < state.renderEndIdx };
  });
  check('S9 the jump queued first still ran', r.ran && r.inWindow, JSON.stringify(r));
  const r2 = await page.evaluate(async () => {
    // …and a navigation queued after a background load cancels the load.
    let loaded = false;
    enqueueDomOp(async isCurrent => { if (isCurrent()) { loaded = true; await loadNewerChunk(); } }, { background: true });
    await navigateTo(Math.floor(state.messages.length * 0.8));
    return { loaded };
  });
  check('S9 a navigation queued after a background load skips it', r2.loaded === false, JSON.stringify(r2));
  await settle(page, 300);
  const w = await windowState(page);
  check('S9 invariant', invariantOk(w), invDetail(w));
}

check('no page errors', errors.filter(e => !/ERR_FILE_NOT_FOUND|ERR_FAILED/.test(e)).length === 0,
  errors.filter(e => !/ERR_FILE_NOT_FOUND|ERR_FAILED/.test(e)).slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter(r => !r.ok);
fs.mkdirSync('tests/out', { recursive: true });
fs.writeFileSync('tests/out/scrubber-results.json', JSON.stringify({ when: new Date().toISOString(), loadMs, results }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
