#!/usr/bin/env node
/* ============================================================
   Steady scrolling (Lai, 2026-10-14: "if you scroll, the contents keep
   flinching — it looks unstable").

   A synthetic chat with photos of real shapes — portrait 3:4, tall 9:16
   screenshots, landscape 16:9, square — instead of the 1×1 pictures the
   other fixtures use (which never change size when they load, so no suite
   could see a jump). Scrolled with the REAL mouse wheel, smooth scrolling
   off, at a steady speed, up through the chat and back down.

   Every animation frame: the first message below the middle of the chat is
   the anchor; it must move on screen by exactly what the wheel scrolled
   since the previous frame. Anything else is the chat jumping under the
   reader.

     F1  scrolling up: the chat never shifts by more than 24 px beyond what
         the wheel moved, lastingly (photos loading above, older messages
         added above, rows trimmed)
     F2  scrolling down: the same
     F3  never blank; the render-window invariant holds
     F4  zero network requests, no page errors
     F5  a photo seen before comes back at its own size: a rebuilt row's
         placeholder has the picture's height (it used to restart at 4:3)
     F6  the chat changes width (This day, immersive, the window): the
         message being read stays put
     F7  a phone, scrolled with a finger: photos taking their size never
         make the chat jump; one that is ready late, when it is already on
         the screen, never moves the row being read
     F8  a chat opens at its newest message, also with "Which one are you?"
         above it and photos that are ready late; it stays there when the
         window gets shorter

   Usage: node tests/e2e/scroll-steady.mjs [--px 120]   (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { chromium, VIEWER, waitForChat, settle, windowState, makeChecker } from './harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const PX = +arg('px', '120');
const { results, check } = makeChecker();

/* A solid-colour PNG of any size (tiny file: rows compress to nothing). */
const crcTable = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = b => { let c = -1; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cr]); };
function png(w, h, rgb) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) row.set(rgb, 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const SHAPES = [[900, 1200, [200, 120, 120]], [720, 1280, [120, 160, 220]], [1280, 720, [120, 200, 140]], [1000, 1000, [210, 190, 110]]];
const DIR = 'tests/out/fx-steady';
if (!fs.existsSync(DIR + '/_chat.txt')) {
  fs.mkdirSync(DIR, { recursive: true });
  const L = []; let n = 0, f = 0;
  const pics = SHAPES.map(([w, h, c]) => png(w, h, c));
  for (let d = 1; d <= 28; d++) for (let k = 0; k < 110; k++) {
    const who = k % 3 ? 'Mei Ling' : 'Alex Tan', hh = 8 + Math.floor(k / 9), mm = (k * 7) % 60;
    const head = `[${d}/2/2026, ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(k % 60).padStart(2, '0')}] ${who}: `;
    if (k % 7 === 3) { const name = `${String(++f).padStart(8, '0')}-PHOTO-2026-02-${String(d).padStart(2, '0')}.jpg`; fs.writeFileSync(`${DIR}/${name}`, pics[f % pics.length]); L.push(head + `‎<attached: ${name}>`); }
    else L.push(head + `message ${++n} ` + 'with a few words '.repeat(1 + (k % 5)));
  }
  fs.writeFileSync(`${DIR}/_chat.txt`, L.join('\n') + '\n');
}

const browser = await chromium.launch({ args: ['--disable-smooth-scrolling'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const net = [], errors = [];
await page.route('**/*', r => { const u = r.request().url(); if (/^(file|blob|data):/.test(u)) return r.continue(); net.push(u); return r.abort(); });
page.on('pageerror', e => errors.push(String(e.message || e)));
await page.goto(pathToFileURL(VIEWER).href);
await page.setInputFiles('#in-folder', DIR);
await waitForChat(page);
await settle(page, 1200);
// F8 (2026-12-22): the note above the chat made it 163 px (phone) to 190 px (computer) shorter after
// it had been scrolled to the end, and nothing followed: the newest message was below the edge, and
// photos taking their size pushed it on, to 320-390 px. How far below the edge is it now?
const newest = p => p.evaluate(() => { const ca = state.chatArea, el = state.messageEls[state.messages.length - 1]; return { below: el ? Math.round(el.getBoundingClientRect().bottom - ca.getBoundingClientRect().bottom) : null, fromEnd: Math.round(ca.scrollHeight - ca.clientHeight - ca.scrollTop), note: !!document.getElementById('who-note') }; });
const atNewest = n => n.below !== null && n.below <= 0 && n.fromEnd <= 2;
{
  const opened = await newest(page);
  check('F8 computer: a chat opens at its newest message, under "Which one are you?"', opened.note && atNewest(opened), JSON.stringify(opened));
  const shorter = [];
  for (const height of [700, 560, 860]) { await page.setViewportSize({ width: 1280, height }); await settle(page, 300); shorter.push(await newest(page)); }
  check('F8 computer: it stays at the newest message when the window gets shorter and taller', shorter.every(atNewest), JSON.stringify(shorter));
}

await page.evaluate(() => {
  const R = window.__steady = { on: false, wheel: 0, frames: [], loads: 0 };
  const ca = state.chatArea;
  ca.addEventListener('load', () => { R.loads++; }, true);   // a photo finished loading
  ca.addEventListener('wheel', e => { R.wheel += e.deltaY; }, { passive: true, capture: true });
  let anchor = null, lastTop = 0;
  // The anchor is the first message that starts below the middle line: what
  // the reader is looking at. (Not the row AT the middle: when a tall photo
  // in that row finishes loading above the middle, keepReaderPlace keeps the
  // middle still and the row's own top rightly moves up — 292 px for a 9:16
  // screenshot, which the old anchor counted as a jump.)
  const mid = () => {
    const r = ca.getBoundingClientRect(), y = r.top + ca.clientHeight / 2;
    for (const row of ca.querySelectorAll('.msg-row[data-msg-idx]')) { const b = row.getBoundingClientRect(); if (b.height && b.top >= y && b.top < r.bottom) return row; }
    return null;
  };
  const tick = () => {
    if (R.on) {
      const atEnd = (state.renderStartIdx === 0 && ca.scrollTop <= 1) || (state.renderEndIdx >= state.messages.length && ca.scrollTop + ca.clientHeight >= ca.scrollHeight - 1);
      const w = R.wheel; R.wheel = 0;
      const loads = R.loads; R.loads = 0;
      const start = state.renderStartIdx, end = state.renderEndIdx;
      if (anchor && anchor.isConnected) {
        const top = anchor.getBoundingClientRect().top;
        const r = ca.getBoundingClientRect();
        const anyVisible = [...ca.querySelectorAll('.msg-row[data-msg-idx]')].some(x => { const b = x.getBoundingClientRect(); return b.height && b.bottom > r.top && b.top < r.bottom; });
        R.frames.push({ moved: top - lastTop, wheel: w, err: (top - lastTop) + w, atEnd, blank: !anyVisible, loads, grewTop: start !== R.lastStart, trimmed: end !== R.lastEnd, st: Math.round(ca.scrollTop), dst: Math.round(ca.scrollTop - (R.lastSt || 0)), idx: +anchor.dataset.msgIdx, sh: ca.scrollHeight, dsh: ca.scrollHeight - (R.lastSh || 0) });
      }
      R.lastStart = start; R.lastEnd = end; R.lastSt = ca.scrollTop; R.lastSh = ca.scrollHeight;
      anchor = mid(); lastTop = anchor ? anchor.getBoundingClientRect().top : 0;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});

async function run(dir, ms) {
  const box = await page.locator('#chat-area').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate(() => { window.__steady.frames = []; window.__steady.wheel = 0; window.__steady.on = true; });
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { await page.mouse.wheel(0, dir * PX); await page.waitForTimeout(16); }
  await page.waitForTimeout(400);
  return page.evaluate(() => { window.__steady.on = false; return window.__steady.frames; });
}
/* A jump is a LASTING shift: the running sum of (anchor moved + wheel) — 0
   when the chat moves exactly with the wheel — changes by more than 24 px
   and stays changed. (A wheel event counted one frame before its scroll
   lands makes a ±1-step blip that returns to 0 the next frame: not a jump.) */
const judge = (label, F) => {
  const res = []; let acc = 0;
  for (const f of F) { acc += f.atEnd ? 0 : f.err; res.push(acc); }
  // A shift that undoes itself within two frames is the wheel event and its
  // scroll landing in different frames (the recorder's timing, not the chat).
  const jumps = [];
  let stalls = 0;
  for (let i = 1; i < F.length; i++) {
    const d = res[i] - res[i - 1];
    if (Math.abs(d) <= 24) continue;
    const back = [1, 2].some(k => i + k < res.length && Math.abs(res[i + k] - res[i - 1]) <= 24);
    const ends = [2, 3].some(k => i - k >= 0 && Math.abs(res[i] - res[i - k]) <= 24);   // the second half of such a pair
    if (back || ends) continue;
    // A stall is not a jump: the wheel turned and the chat didn't move at
    // all for that step (it reached the end of the loaded messages a frame
    // before the next ones were added — seen on a slower CI runner at
    // 400 px per step). Nothing moved under the reader; counted apart.
    if (Math.abs(F[i].moved) < 1 && F[i].wheel && Math.abs(d - F[i].wheel) < 1) { stalls++; continue; }
    jumps.push({ ...F[i], size: d, near: F.slice(Math.max(0, i - 1), i + 2) });
  }
  const worst = jumps.reduce((m, j) => Math.max(m, Math.abs(j.size)), 0);
  const why = { photoLoaded: 0, olderAdded: 0, windowChanged: 0, other: 0 };
  for (const j of jumps) { const n = j.near; if (n.some(f => f.grewTop)) why.olderAdded++; else if (n.some(f => f.trimmed)) why.windowChanged++; else if (n.some(f => f.loads)) why.photoLoaded++; else why.other++; }
  if (process.env.DIAG) for (const j of jumps.slice(0, 6)) console.log('   jump', Math.round(j.size), JSON.stringify(j.near.map(f => ({ moved: Math.round(f.moved), wheel: f.wheel, dst: f.dst, dsh: f.dsh, idx: f.idx, loads: f.loads }))));
  check(`${label}: the chat moves only as far as the wheel scrolls (stalls ≤ 2)`, jumps.length === 0 && stalls <= 2, `${jumps.length} jumps in ${F.length} frames, worst ${Math.round(worst)} px; ${stalls} stall(s); with ${JSON.stringify(why)}`);
  return F.filter(f => f.blank).length;
};

console.log(`\nF1  scrolling up (${PX} px per wheel step)`);
let blanks = judge('F1 up', await run(-1, 7000));
console.log('\nF2  scrolling down');
blanks += judge('F2 down', await run(1, 7000));
await settle(page, 300);
const w = await windowState(page);
check('F3 never blank, render-window invariant', blanks === 0 && w.refOutside === 0 && w.refMissingInside === 0 && w.detachedInside === 0 && w.visible > 0, JSON.stringify({ blanks, o: w.refOutside, m: w.refMissingInside, d: w.detachedInside }));
// F5: a photo seen before comes back already at its size. Build its
// placeholder (what a rebuilt row gets) next to the photo; same height.
const f5 = await page.evaluate(() => {
  const imgs = [...state.chatArea.querySelectorAll('.media-wrap img.media-img')].filter(i => i.complete && i.naturalWidth).slice(0, 8);
  return imgs.map(img => {
    const wrap = img.closest('.media-wrap');
    const ph = buildMediaPlaceholder(wrap.dataset.fname);
    ph.style.position = 'absolute'; ph.style.visibility = 'hidden'; ph.style.left = '0'; ph.style.top = '0';
    wrap.parentNode.appendChild(ph);
    const d = Math.abs(ph.firstChild.getBoundingClientRect().height - img.getBoundingClientRect().height);
    ph.remove();
    return Math.round(d * 10) / 10;
  });
});
check('F5 a photo seen before comes back at its own size (no second jump)', f5.length >= 3 && f5.every(d => d <= 1), `height differences ${JSON.stringify(f5)} px`);
// F6 (2026-12-16, R2): the chat gets narrower or wider — This day opens
// beside it, immersive (F), the window is resized, a phone is turned — and
// every row re-wraps. The message being read stays where it was on screen
// (it used to move by up to 6,900 px: another part of the chat appeared).
// At the newest message, the newest message stays at the bottom.
{
  const box = await page.locator('#chat-area').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 25; i++) { await page.mouse.wheel(0, -400); await page.waitForTimeout(30); }
  await settle(page, 800);
  // The message being read: the one across the middle line (its text
  // re-wraps downward, as a photo grows downward in keepReaderPlace).
  const reading = () => page.evaluate(() => {
    const ca = state.chatArea, r = ca.getBoundingClientRect(), y = r.top + ca.clientHeight / 2;
    for (const row of ca.querySelectorAll('.msg-row[data-msg-idx]')) { const b = row.getBoundingClientRect(); if (b.height && b.bottom > y && b.top < r.bottom) return { idx: +row.dataset.msgIdx, top: b.top }; }
    return null;
  });
  const topOf = idx => page.evaluate(i => { const el = state.messageEls[i]; return el && el.isConnected ? el.getBoundingClientRect().top : null; }, idx);
  const drifts = {};
  const step = async (label, fn) => {
    const a = await reading();
    await fn();
    await settle(page, 500);
    const t = a ? await topOf(a.idx) : null;
    drifts[label] = t == null ? 'gone' : Math.round(t - a.top);
  };
  const blur = () => page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await step('This day open', () => page.click('#contact-info'));
  await step('This day close', () => page.click('#contact-info'));
  await step('immersive on', async () => { await blur(); await page.keyboard.press('f'); });
  await step('immersive off', async () => { await blur(); await page.keyboard.press('f'); });
  await step('window narrower', () => page.setViewportSize({ width: 1000, height: 860 }));
  await step('window wider', () => page.setViewportSize({ width: 1280, height: 860 }));
  check('F6 the chat changes width (This day, immersive, the window): the message being read stays put (≤ 2 px)', Object.values(drifts).every(d => typeof d === 'number' && Math.abs(d) <= 2), JSON.stringify(drifts));
  await page.evaluate(() => { const ca = state.chatArea; ca.scrollTop = ca.scrollHeight; });
  await page.click('#jump-btn').catch(() => {});
  await settle(page, 800);
  const atEnd = () => page.evaluate(() => { const ca = state.chatArea; return state.renderEndIdx >= state.messages.length && ca.scrollTop + ca.clientHeight >= ca.scrollHeight - 2; });
  const ends = [await atEnd()];
  await page.click('#contact-info'); await settle(page, 500); ends.push(await atEnd());
  await page.click('#contact-info'); await settle(page, 500); ends.push(await atEnd());
  check('F6 at the newest message: it stays at the bottom when This day opens and closes', ends.every(Boolean), JSON.stringify(ends));
  const w6 = await windowState(page);
  check('F6 render-window invariant after the width changes', w6.refOutside === 0 && w6.refMissingInside === 0 && w6.detachedInside === 0 && w6.visible > 0, JSON.stringify({ o: w6.refOutside, m: w6.refMissingInside, d: w6.detachedInside, v: w6.visible }));
}
// F7 (2026-12-16, R2b; what it asks: 2026-12-22): on a phone, the chat scrolled with a finger.
// Real touch input (CDP), a phone's CPU, photos ready at once, late, and very late (already on
// the screen). Whenever a photo takes its size:
//   – no finger is moving the chat and no fling is running (the scroll belongs to the browser then);
//   – the row at the middle of the screen, the one being read, stays (≤ 2 px).
// And no row moves by itself (layout shift > 8 px) at any other moment. Not asked at the moment
// itself: a photo on the screen has to grow somewhere, and Chromium's layout-shift entries leave
// out a scroll set in script around a touch. Filmed frame by frame, the version before 12-16
// moved smoothly by the finger's 37 px where 170 and 272 px were reported.
for (const late of [0, 1500, 3500]) {
  // Its own browser: a phone flings (smooth scrolling on, unlike F1–F6's wheel).
  const pbrowser = await chromium.launch();
  const pctx = await pbrowser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const pp = await pctx.newPage();
  const perr = [];
  pp.on('pageerror', e => perr.push(String(e.message || e)));
  await pp.route('**/*', r => /^(file|blob|data):/.test(r.request().url()) ? r.continue() : r.abort());
  await pp.addInitScript(late => {
    const ready = HTMLImageElement.prototype.decode;
    if (late) HTMLImageElement.prototype.decode = function () { return ready.call(this).then(() => new Promise(r => setTimeout(r, late))); };
  }, late);
  await pp.addInitScript(() => {
    // The touch as the page sees it; on window, so it is up to date before the viewer's own listeners.
    window.__touch = { finger: false, fling: false, moved: false, last: 0 };
    const T = window.__touch, on = (k, f) => window.addEventListener(k, f, { capture: true, passive: true });
    on('touchstart', () => { T.finger = true; T.fling = T.moved = false; T.last = performance.now(); });
    on('scroll', () => { T.last = performance.now(); if (T.finger) T.moved = true; });
    for (const k of ['touchend', 'touchcancel']) on(k, () => { T.finger = false; T.fling = T.moved; });
    on('scrollend', () => { if (!T.finger) T.fling = false; });
    window.__sh = [];
    new PerformanceObserver(l => { for (const e of l.getEntries()) for (const s of e.sources || []) {
      const row = s.node && s.node.closest ? s.node.closest('.msg-row') : null;
      if (row) window.__sh.push({ t: Math.round(e.startTime), d: Math.round(s.currentRect.y - s.previousRect.y), y: Math.round(s.previousRect.y), h: Math.round(s.previousRect.height) });
    } }).observe({ type: 'layout-shift' });
  });
  await pp.goto(pathToFileURL(VIEWER).href);
  await pp.setInputFiles('#in-folder', DIR);
  await waitForChat(pp, { timeout: 120000 });
  await settle(pp, 1200 + late);
  const opened = await newest(pp);
  const cdp = await pctx.newCDPSession(pp);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });    // a phone's CPU
  // Every size given to a photo: when, was it on the screen, how far the row being read moved.
  // The rest is for a failure's message.
  await pp.evaluate(() => {
    window.__from = performance.now(); window.__log = []; window.__sized = [];     // an entry from before may still arrive
    const ca = state.chatArea, now = () => Math.round(performance.now()), log = (...a) => window.__log.push([now(), ...a]);
    for (const k of ['touchstart', 'touchend', 'touchcancel', 'scrollend']) document.addEventListener(k, () => log(k), { capture: true, passive: true });
    ca.addEventListener('scroll', () => log(Math.round(ca.scrollTop)), { passive: true });
    const keep = keepReaderPlace;
    keepReaderPlace = (el, change) => {
      if ((typeof _holdTimer !== 'undefined' && _holdTimer) || !el || !el.isConnected) return keep(el, change);     // put off, or not in the chat
      const R = ca.getBoundingClientRect(), mid = R.top + ca.clientHeight / 2, p = el.getBoundingClientRect(), own = el.closest('.msg-row');
      let read = [...ca.querySelectorAll('.msg-row')].find(x => x.getBoundingClientRect().bottom >= mid);
      if (read === own) read = p.bottom > mid ? el : own.nextElementSibling;     // its own row: the photo's top, or what follows it
      const y = read ? read.getBoundingClientRect().top : 0, h = p.height, top = ca.scrollTop;
      keep(el, change);
      const e = { t: now(), held: (__touch.finger || __touch.fling) && now() - __touch.last < 900, on: p.bottom > R.top && p.top < R.bottom, read: read ? Math.round(read.getBoundingClientRect().top - y) : 0, grew: Math.round(el.getBoundingClientRect().height - h) };
      window.__sized.push(e); log('size', e, Math.round(top) + '>' + Math.round(ca.scrollTop));
    };
  });
  const b = await pp.locator('#chat-area').boundingBox(), c = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  for (let i = 0; i < 20; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y }] });
    for (let k = 1; k <= 8; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c.x, y: c.y + 300 * k / 8 }] }); await pp.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await pp.waitForTimeout(120);
  }
  await settle(pp, 1000);
  const moves = await pp.evaluate(() => window.__sh.filter(s => s.t >= window.__from && Math.abs(s.d) > 8 && !window.__sized.some(z => s.t >= z.t - 20 && s.t <= z.t + 200)));
  const sized = await pp.evaluate(() => window.__sized);
  const photos = await pp.evaluate(() => [...state.chatArea.querySelectorAll('.msg-row img')].filter(i => i.complete && i.naturalWidth > 1).length);
  const n7 = `F7 phone, scrolled with a finger, photos ready ${late ? late + ' ms late' : 'at once'}:`;
  check(`F8 phone, photos ready ${late ? late + ' ms late' : 'at once'}: a chat opens at its newest message, under "Which one are you?"`, opened.note && atNewest(opened), JSON.stringify(opened));
  check(n7 + ' no row moves by itself (> 8 px) but when a photo takes its size', moves.length === 0 && photos > 0, JSON.stringify({ moves: moves.slice(0, 8), photosShown: photos, sized: sized.length }) + (moves.length ? '\n      ' + JSON.stringify(await pp.evaluate(t => window.__log.filter(l => l[0] > t - 1200 && l[0] < t + 300), moves[0].t)) : ''));
  check(n7 + ' no photo takes its size while the finger or its fling moves the chat', sized.length > 0 && !sized.some(z => z.held), JSON.stringify({ sized: sized.length, during: sized.filter(z => z.held).slice(0, 4) }));
  check(n7 + ' the row being read stays where it is (≤ 2 px) whenever a photo takes its size', sized.some(z => Math.abs(z.grew) > 8) && sized.every(z => Math.abs(z.read) <= 2), JSON.stringify({ sized: sized.length, onScreen: sized.filter(z => z.on).length, worst: Math.max(0, ...sized.map(z => Math.abs(z.read))) }));
  const w7 = await windowState(pp);
  check(n7 + ' render-window invariant after touch scrolling; no page errors', w7.refOutside === 0 && w7.refMissingInside === 0 && w7.detachedInside === 0 && w7.visible > 0 && perr.length === 0, JSON.stringify({ o: w7.refOutside, m: w7.refMissingInside, d: w7.detachedInside, v: w7.visible, errors: perr.slice(0, 2) }));
  await pbrowser.close();
}
check('F4 zero network requests, no page errors', net.length === 0 && errors.length === 0, net.concat(errors).slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
