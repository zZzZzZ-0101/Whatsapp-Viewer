#!/usr/bin/env node
/* ============================================================
   Timeline glitch recorder (Lai, 2026-10-14: "the scrubber glitches every
   time I drag it at high frequency, or after jumping from another page, or
   with the search panel open").

   Uses the REAL mouse (Playwright page.mouse), so the browser fires its own
   pointerdown → input… → pointerup → change, in its own order. (The older
   suites dispatch synthetic events, with change BEFORE pointerup — the
   opposite of a real browser, which is how these glitches stayed hidden.)

   Every animation frame records: where the pointer is, where the thumb is,
   which message is in the middle of the chat (as a timeline position),
   whether any message is visible, and how often the chat was rebuilt.

   Scenarios (each on 123k by default; --messages 300000 / 500000 for more):
     Z  zig-zag: 30 reversals, the pointer moved every 8 ms, big and small
     P  the same with the search panel open
     M  right after Memories → Days → a day → "Back to Memories" → close
     B  right after opening a bookmark in the chat
     S  right after clicking a search result
     T  clicking on the track repeatedly (fast taps at random places)

   Checks, per scenario:
     G1 the thumb follows the pointer while dragging (never > 1 % from any
        pointer position of the last 150 ms — input arrives once a frame)
     G2 within 600 ms of the pointer pausing, the middle message is within
        1.5 % of the thumb
     G7 while moving, the chat shows the thumb's place (≤ 3 %) in ≥ 60 % of
        frames (the old 120 ms debounce kept it still during a long drag)
     G3 the thumb never moves after release, not even for one frame, and is
        still where it was let go 1 s later
     G4 after release the chat shows the place the thumb shows (≤ 1.5 %)
     G5 never a blank chat, never a frame over 150 ms while dragging
        (a full 1,000-row jump per step froze 265–385 ms)
     G6 the render-window invariant holds; no page errors, no requests

   Usage: node tests/e2e/scrub-glitch.mjs [--messages 123000] [--only Z,P]
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openViewer, loadFixture, settle, windowState, makeChecker } from './harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const N = +arg('messages', '123000');
const ONLY = arg('only', '') ? new Set(arg('only', '').split(',')) : null;
const dir = `tests/out/fx-bench-${N}`;
if (!fs.existsSync(dir + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', dir, '--messages', String(N), '--media', String(Math.round(N / 40))], { stdio: 'inherit' });

const { results, check } = makeChecker();
const { browser, page, net, errors } = await openViewer({ viewport: { width: 1280, height: 860 } });
const t0 = Date.now();
await loadFixture(page, dir, { timeout: 600000 });
console.log(`loaded ${N.toLocaleString()} messages in ${Date.now() - t0} ms`);
await settle(page, 1500);

// In-page recorder.
await page.evaluate(() => {
  window.__rec = { on: false, frames: [], swaps: 0 };
  const ca = () => state.chatArea;
  new MutationObserver(ms => { for (const m of ms) if (m.removedNodes.length > 50 || m.addedNodes.length > 50) window.__rec.swaps++; })
    .observe(document.getElementById('main-stage'), { childList: true, subtree: true });
  const middlePct = () => {
    const c = ca(); if (!c) return null;
    const r = c.getBoundingClientRect(), y = r.top + r.height / 2;
    let best = null, bd = 1e9;
    for (const row of c.querySelectorAll('.msg-row[data-msg-idx]')) {
      const b = row.getBoundingClientRect();
      if (b.height === 0 || b.bottom < r.top || b.top > r.bottom) continue;
      const d = Math.abs((b.top + b.bottom) / 2 - y);
      if (d < bd) { bd = d; best = +row.dataset.msgIdx; }
    }
    if (best == null) return { blank: true };
    const s = state.scrub;
    return { blank: false, idx: best, pct: (s.times[best] - s.tMin) / s.span };
  };
  window.__middlePct = middlePct;
  // Diagnostics for a slow frame (CI saw single 333–400 ms frames, 2026-11-27,
  // never locally): the browser's Long Animation Frames record which scripts
  // ran in each frame over 50 ms — G5 names them when it fails.
  window.__loaf = [];
  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) window.__loaf.push({ start: e.startTime, dur: e.duration, block: e.blockingDuration, render: e.renderStart ? e.startTime + e.duration - e.renderStart : 0,
        scripts: (e.scripts || []).map(x => ({ fn: x.sourceFunctionName || '', inv: x.invoker || '', type: x.invokerType || '', dur: Math.round(x.duration), at: x.sourceCharPosition, forced: Math.round(x.forcedStyleAndLayoutDuration || 0) })) });
    }).observe({ type: 'long-animation-frame', buffered: false });
  } catch (_) { /* not in this browser */ }
  // Diagnostics: any script write to the thumb while the button is down,
  // and any movement of the slider itself on screen.
  window.__writes = []; window.__ev = [];
  for (const ty of ['pointerdown', 'pointerup', 'change', 'mousedown', 'mouseup', 'click']) document.getElementById('tl-slider').addEventListener(ty, () => window.__ev.push(`${Math.round(performance.now())} ${ty} down=${!!window.__down} v=${document.getElementById('tl-slider').value}`), true);
  const sl = document.getElementById('tl-slider');
  const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(sl, 'value', { get() { return desc.get.call(this); }, set(v) { if (window.__down) window.__writes.push((new Error().stack || '').split('\n').slice(2, 5).map(x => x.trim()).join(' < ')); desc.set.call(this, v); }, configurable: true });
  const tick = t => {
    const R = window.__rec;
    if (R.on) {
      const m = middlePct();
      // every pointer position of the last 150 ms (input is delivered once
      // per frame, so the thumb may legitimately show any of them)
      const L = window.__ptrLog || [], recent = [];
      let i = L.length - 1;
      for (; i >= 0 && L[i][0] >= t - 150; i--) recent.push(L[i][1]);
      if (i >= 0) recent.push(L[i][1]);      // the position in effect before that
      if (L.length) recent.push(L[L.length - 1][1]);
      const rr = document.getElementById('tl-slider').getBoundingClientRect();
      R.frames.push({ t, sx: Math.round(rr.left), sw: Math.round(rr.width), recent, ptr: window.__ptr, thumb: +document.getElementById('tl-slider').value / 10000, blank: m.blank, mid: m.pct, down: !!window.__down });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});

const geo = await page.evaluate(() => { const r = document.getElementById('tl-slider').getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; });
const xOf = p => geo.x + 7 + p * (geo.w - 14);
let seed = 1014;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

async function startRec() { await page.evaluate(() => { window.__rec.frames = []; window.__rec.swaps = 0; window.__rec.on = true; }); }
async function stopRec() { return page.evaluate(() => { window.__rec.on = false; return { frames: window.__rec.frames, swaps: window.__rec.swaps }; }); }
const setPtr = (p, down) => page.evaluate(([p, d]) => { window.__ptr = p; window.__down = d; (window.__ptrLog = window.__ptrLog || []).push([performance.now(), p]); }, [p, down]);

/* A drag: press on the thumb, then the given path (pcts), one move per
   `stepMs`, with optional pauses; release; watch 1.2 s more. */
async function drag(path, { stepMs = 8, pauseEvery = 0, pauseMs = 700 } = {}) {
  const start = await page.evaluate(() => +document.getElementById('tl-slider').value / 10000);
  await page.mouse.move(xOf(start), geo.y);
  await setPtr(start, true);
  await page.mouse.down();
  const pauses = [];
  for (let k = 0; k < path.length; k++) {
    const p = Math.max(0, Math.min(1, path[k]));
    await setPtr(p, true);                 // before the move: a frame may show the old thumb, never a thumb ahead of the marker
    await page.mouse.move(xOf(p), geo.y);
    await page.waitForTimeout(stepMs);
    if (pauseEvery && k % pauseEvery === pauseEvery - 1) { pauses.push({ at: await page.evaluate(() => performance.now()), p }); await page.waitForTimeout(pauseMs); }
  }
  const last = Math.max(0, Math.min(1, path[path.length - 1]));
  const releasedAt = await page.evaluate(() => performance.now());
  await page.mouse.up();
  await setPtr(last, false);
  await page.waitForTimeout(1200);
  return { pauses, releasedAt, last };
}

function zigzag(n) {
  const out = []; let p = 0.5;
  for (let r = 0; r < n; r++) {
    const big = rnd() < 0.5;
    const target = Math.max(0.02, Math.min(0.98, p + (rnd() - 0.5) * (big ? 1.2 : 0.15)));
    const steps = 4 + Math.floor(rnd() * 10);
    for (let s = 1; s <= steps; s++) out.push(p + (target - p) * s / steps);
    p = target;
  }
  return out;
}

async function evaluate(label, rec, info) {
  const F = rec.frames;
  const down = F.filter(f => f.down);
  // G1: thumb vs pointer while the button is down (allow the frame that
  // straddles a move: compare with the previous frame's pointer as well).
  const off = f => Math.min(...f.recent.map(p => Math.abs(f.thumb - p)));
  let worst = 0;
  for (let i = 1; i < down.length; i++) worst = Math.max(worst, off(down[i]));
  let bad = 0, firstBad = '';
  for (let i = 1; i < down.length; i++) {
    const d = off(down[i]);
    if (d > 0.01) { bad++; if (!firstBad) firstBad = ` e.g. frame ${i}: pointer ${(down[i].ptr * 100).toFixed(1)} % thumb ${(down[i].thumb * 100).toFixed(1)} % (frame took ${Math.round(down[i].t - down[i - 1].t)} ms)`; }
  }
  const writes = await page.evaluate(() => { const w = window.__writes; window.__writes = []; return w; });
  const ev = await page.evaluate(() => { const e = window.__ev; window.__ev = []; return e; });
  if (process.env.EV) console.log('    events:', ev.slice(0, 8).join(' | '), ' … ', ev.slice(-4).join(' | '));
  const geoMoves = new Set(down.map(f => f.sx + '/' + f.sw));
  if (writes.length || geoMoves.size > 1) console.log(`    diag: ${writes.length} script writes to the thumb during the drag${writes.length ? ' — ' + [...new Set(writes)].slice(0, 2).join(' || ') : ''}; slider x/width seen: ${[...geoMoves].slice(0, 4).join(', ')}`);
  check(`G1 ${label}: the thumb stays under the pointer`, worst <= 0.01, `worst ${(worst * 100).toFixed(1)} %, ${bad}/${down.length} frames off${firstBad}`);
  // G2: after each pause, the chat catches up.
  const lagBad = [];
  for (const pz of info.pauses) {
    const after = F.filter(f => f.t >= pz.at + 600 && f.t <= pz.at + 700 && !f.blank);
    const ok = after.some(f => Math.abs(f.mid - pz.p) <= 0.015);
    if (!ok) lagBad.push(`${(pz.p * 100).toFixed(1)}%→${after.length ? (after[after.length - 1].mid * 100).toFixed(1) + '%' : 'none'}`);
  }
  if (info.pauses.length) check(`G2 ${label}: the chat catches up within 600 ms of a pause`, lagBad.length === 0, lagBad.length ? `${lagBad.length}/${info.pauses.length} missed: ${lagBad.slice(0, 4).join(', ')}` : `${info.pauses.length} pauses`);
  // G3 + G4 after release.
  const post = F.filter(f => f.t >= info.releasedAt + 1000);
  const end = post.length ? post[post.length - 1] : F[F.length - 1];
  const afterRel = F.filter(f => f.t >= info.releasedAt + 34);   // from the first frame after the release
  const twitch = afterRel.reduce((m, f) => Math.max(m, Math.abs(f.thumb - info.last)), 0);
  check(`G3 ${label}: the thumb never moves after release (not even for a frame)`, twitch <= 0.005, `largest move ${(twitch * 100).toFixed(1)} % in the 1.2 s after release`);
  const snap = Math.abs(end.thumb - info.last);
  check(`G3 ${label}: no snap-back after release`, snap <= 0.01, `released at ${(info.last * 100).toFixed(1)} %, thumb now ${(end.thumb * 100).toFixed(1)} %`);
  const agree = end.blank ? 1 : Math.abs(end.mid - end.thumb);
  check(`G4 ${label}: the chat shows where the thumb is`, agree <= 0.015, `thumb ${(end.thumb * 100).toFixed(1)} %, chat ${end.blank ? 'blank' : (end.mid * 100).toFixed(1) + ' %'}`);
  // G5
  const blanks = F.filter(f => f.blank).length;
  let gap = 0; for (let i = 1; i < down.length; i++) gap = Math.max(gap, down[i].t - down[i - 1].t);
  // G7: while moving (not only at pauses) the chat shows where the thumb is.
  const moving = down.filter(f => !f.blank);
  const near = moving.filter(f => Math.abs(f.mid - f.thumb) <= 0.03).length;
  if (moving.length > 50) check(`G7 ${label}: the chat keeps up while the thumb moves`, near / moving.length >= 0.6, `${Math.round(100 * near / moving.length)} % of frames within 3 %`);
  let why = '';
  if (gap > 150) {
    // What ran in the slowest frame: the Long Animation Frame that covers it.
    let at = 0; for (let i = 1; i < down.length; i++) if (down[i].t - down[i - 1].t === gap) { at = down[i - 1].t; break; }
    const lf = await page.evaluate(([a, g]) => (window.__loaf || []).filter(e => e.start < a + g && e.start + e.dur > a).sort((x, y) => y.dur - x.dur).slice(0, 2), [at, gap]);
    why = lf.length ? ' · in that frame: ' + lf.map(e => `${Math.round(e.dur)} ms (blocking ${Math.round(e.block)}, render ${Math.round(e.render)}): ` + (e.scripts.length ? e.scripts.sort((x, y) => y.dur - x.dur).slice(0, 4).map(x => `${x.fn || '(anon)'}@${x.at} via ${x.type}:${x.inv} ${x.dur} ms${x.forced ? ` (forced layout ${x.forced})` : ''}`).join('; ') : 'no script — the browser itself (style, layout, paint, GC)')).join(' | ') : ' · no long-animation-frame entry covers it (the frame was not busy: the machine was)';
  }
  check(`G5 ${label}: never blank, no frame over 150 ms while dragging`, blanks === 0 && gap <= 150, `blank frames ${blanks}, longest frame ${Math.round(gap)} ms, chat rebuilt ${rec.swaps}×${why}`);
  // G6
  await settle(page, 200);
  const w = await windowState(page);
  check(`G6 ${label}: render-window invariant`, w.refOutside === 0 && w.refMissingInside === 0 && w.detachedInside === 0 && w.visible > 0, JSON.stringify({ o: w.refOutside, m: w.refMissingInside, d: w.detachedInside, v: w.visible }));
}

async function scenario(key, label, before, opts) {
  if (ONLY && !ONLY.has(key)) return;
  console.log(`\n${key}  ${label}`);
  if (before) await before();
  await settle(page, 400);
  await startRec();
  const info = await drag(zigzag(opts.reversals || 30), opts);
  const rec = await stopRec();
  await evaluate(label, rec, info);
  await page.keyboard.press('Escape').catch(() => {});
  await settle(page, 300);
}

await scenario('Z', 'zig-zag drag', null, { reversals: 30, pauseEvery: 40 });
await scenario('P', 'zig-zag with the search panel open', async () => {
  await page.fill('#search-input', 'the');
  await page.waitForTimeout(900);
  await page.evaluate(() => { if (typeof openSearchPanel === 'function') openSearchPanel(); else document.getElementById('search-panel-toggle').click(); });
  await page.waitForTimeout(500);
}, { reversals: 30, pauseEvery: 40 });
await page.fill('#search-input', '').catch(() => {});
await page.evaluate(() => { try { closeSearchPanel(); } catch (_) {} });
await scenario('M', 'right after a Memories day and back', async () => {
  await page.evaluate(() => openAnalytics('days'));
  await page.waitForFunction(() => document.getElementById('an-body').dataset.page === 'days' && !document.getElementById('mem-progress'), null, { timeout: 120000 });
  await page.evaluate(() => { const d = document.querySelectorAll('[data-mem-day]'); const el = d[Math.floor(d.length / 3)]; if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await page.waitForTimeout(900);
  await page.evaluate(() => { const b = document.getElementById('chat-back-pill'); if (b && !b.hidden) b.click(); });
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
}, { reversals: 20, pauseEvery: 30 });
await scenario('B', 'right after opening a bookmark', async () => {
  await page.evaluate(async () => { await toggleBookmark(Math.floor(state.messages.length * 0.3)); openBookmarks(); });
  await page.waitForTimeout(500);
  await page.evaluate(() => { const it = document.querySelector('#bookmarks .bm-item'); if (it) it.click(); });
  await page.waitForTimeout(900);
}, { reversals: 20, pauseEvery: 30 });
await scenario('S', 'right after clicking a search result', async () => {
  await page.fill('#search-input', 'the');
  await page.waitForTimeout(900);
  await page.evaluate(() => { try { openSearchPanel(); } catch (_) {} });
  await page.waitForTimeout(400);
  await page.evaluate(() => { const c = document.querySelectorAll('.sp-result'); if (c.length) c[Math.min(5, c.length - 1)].click(); });
  await page.waitForTimeout(900);
}, { reversals: 20, pauseEvery: 30 });

if (!ONLY || ONLY.has('T')) {
  console.log('\nT  fast taps on the track');
  await page.fill('#search-input', '').catch(() => {});
  await page.evaluate(() => { try { closeSearchPanel(); } catch (_) {} });
  await settle(page, 300);
  await startRec();
  let last = 0;
  for (let k = 0; k < 25; k++) {
    last = 0.03 + rnd() * 0.94;
    await setPtr(last, false);
    await page.mouse.click(xOf(last), geo.y);
    await page.waitForTimeout(40 + rnd() * 120);
  }
  const releasedAt = await page.evaluate(() => performance.now());
  await page.waitForTimeout(1200);
  const rec = await stopRec();
  await evaluate('fast taps', rec, { pauses: [], releasedAt, last });
}

check(`G6 zero network requests, no page errors`, net.length === 0 && errors.length === 0, net.concat(errors).slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed  (${N.toLocaleString()} messages)`);
process.exit(failed.length ? 1 : 0);
