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
check('F4 zero network requests, no page errors', net.length === 0 && errors.length === 0, net.concat(errors).slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
