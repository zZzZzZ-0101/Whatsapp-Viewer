#!/usr/bin/env node
/* ============================================================
   Photos the export contains twice (Lai, 2026-10-14: "the images are shown
   twice … the files are already duplicated … if this cannot be removed
   automatically at least something could be done manually").

   A synthetic export with real, decodable pictures (patterns, not 1×1):
     - a photo and its copy 2 s later at twice the size (an HD copy)
     - a finely textured 3000 px photo and its 1200 px copy (shrinking by
       sampling 16×16 points saw them as different: difference 9.8 > 6)
     - an album of three sent, then the same three again (one run of six)
     - NOT copies: two burst shots of a moving scene 1 s apart; a still
       scene where one thing moved (low average difference, a few very
       different cells); a copy with its own caption (hiding it would hide
       words); the same picture from two different people; the same
       picture 5 minutes apart

     P1  once per chat, the viewer finds exactly the 5 copies, all sure,
         keeps the SHARPER copy of each (the bigger file; the earlier one on
         a tie), marks byte-identical files as identical, and asks — with a
         note that floats: the chat doesn't move
     P2  "Show each once": gallery, media count, full-screen list, search,
         album (3 photos) and the chat drop the copies; the kept photo ends
         its run (avatar, tail); the render-window invariant holds
     P3  reopening the chat: not asked again; the copies stay hidden
     P4  My corrections: "5 copies hidden" → show all again → all back
     P5  "Find photos sent twice": 5 ticked pairs; untick one, hide the rest
         → 4 hidden
     P6  right-click a photo → "Hide this copy"; on an album, the photo under
         the pointer is the one hidden, and outside a tile it isn't offered;
         undo from My corrections
     P7  the same export as a .zip: the same copies are found, and the
         photos read to compare them are not kept (only what is on screen
         stays extracted — test:zip Z1)
     P11 the copies panel (2026-11-27): groups, "Stays", real pixel sizes,
         "Keep this one instead", filters, the rule (5 minutes, two people,
         Strict) remembered, Compare (side by side, slider, differences),
         Esc, Chinese, a phone
     P13 2,500 photos sent twice: found, the panel draws 40 at a time,
         ordering, all hidden at once
     P16 by default (2026-11-29) the sure copies are hidden by themselves, said
         in a note (See them · Show them again · Good); once per chat
     P14 very large photos (24 MP JPEG): the same picture, real sizes
     P15 a busy group: an album of 12 sent twice, chatter in between
     P12 accuracy: a black-and-white version is a look-alike, not the same
         picture; a re-exposed copy is found; an HD copy stays the same
     P17 no false copies (2026-12-04): different chat screenshots, two book
         pages, two night shots, two list screens 4 s apart are not copies
         (16×16 alone called some "the same picture"); each re-encoded
         smaller is; the finer grid is cached, an old record recomputed
     P18 a chain A~B~C where A and C differ is not one group (complete link)
     P19 "Sent within" is at most a minute; old saved windows fall back
     P20 every hide has its own Undo — labelled, staying through other
         clicks, undoing exactly that hide (not other hides or corrections)
     P8  zero network requests, no page errors

   Usage: node tests/e2e/copies.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { openViewer as openViewerDefault, loadFixture, loadZip, settle, windowState, makeChecker } from './harness.mjs';
// P1–P15 test the asking path: "Hide photos the export holds twice" off
// (2026-11-29: on by default, sure copies are hidden by themselves — P16).
const openViewer = async (...a) => { const v = await openViewerDefault(...a); await v.page.evaluate(() => { settings.autoHideCopies = false; }); return v; };
import { zipDir } from '../zip-writer.mjs';

const { results, check } = makeChecker();

/* A PNG whose pixels follow a smooth pattern of (x/w, y/h): the same seed at
   another size is the same picture; another seed or a shift is another. */
const crcTable = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = b => { let c = -1; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cr]); };
function picture(w, h, seed, shift = 0) { return png(w, h, pictureRaw(w, h, seed, shift)); }
function pictureRaw(w, h, seed, shift = 0) {
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    const o = y * (1 + w * 3), v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w + shift;
      const a = Math.sin(seed * 1.7 + u * (5 + seed)) * Math.cos(v * (3 + (seed % 4)) + seed);
      const b = Math.sin((u + v) * (2 + seed % 3) + seed * 0.9);
      raw[o + 1 + x * 3] = 128 + 110 * a;
      raw[o + 2 + x * 3] = 128 + 110 * b;
      raw[o + 3 + x * 3] = 128 + 60 * (a - b) / 2;
    }
  }
  return raw;
}
/* Fine texture over a soft shape: like grass or fabric in a phone photo. */
function texture(w, h) {
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h, g = 128 + 50 * Math.sin(u * 6 + v * 3) + 70 * Math.sin(u * 900) * Math.sin(v * 700);
    raw.fill(Math.max(0, Math.min(255, g)), y * (1 + w * 3) + 1 + x * 3, y * (1 + w * 3) + 4 + x * 3);
  }
  return png(w, h, raw);
}
function png(w, h, raw) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const DIR = 'tests/out/fx-copies';
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
const MEI = 'Mei Ling', ALEX = 'Alex Tan';
const L = [];
let n = 0;
const text = (d, tm, who, s) => L.push(`[0${d}/03/2026, ${tm}] ${who}: ${s}`);
const photo = (d, tm, who, bytes, caption = '') => {
  const name = `${String(++n).padStart(8, '0')}-PHOTO-2026-03-0${d}-${tm.replace(/:/g, '-')}.jpg`;
  fs.writeFileSync(`${DIR}/${name}`, bytes);
  L.push(`[0${d}/03/2026, ${tm}] ${who}: ‎<attached: ${name}>` + (caption ? ' ' + caption : ''));
  return name;
};
/* The same scene with one dark thing in it, at (cx, cy). */
function still(cx, cy) {
  const w = 400, h = 300, raw = pictureRaw(w, h, 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (Math.hypot(x / w - cx, (y / h - cy) * 0.75) < 0.07) raw.fill(20, y * (1 + w * 3) + 1 + x * 3, y * (1 + w * 3) + 4 + x * 3);
  }
  return png(w, h, raw);
}
text(1, '09:00:00', MEI, 'good morning');
const P1 = photo(1, '09:01:10', MEI, picture(400, 300, 1));
const P1copy = photo(1, '09:01:12', MEI, picture(800, 600, 1));                 // the HD copy
text(1, '09:02:00', ALEX, 'nice');
const B1 = photo(1, '09:03:00', ALEX, picture(300, 400, 2));
const B2 = photo(1, '09:03:01', ALEX, picture(300, 400, 2, 0.12));            // burst: the scene moved
text(1, '09:04:00', MEI, 'the album:');
const ALBUM = [4, 5, 6].map((s, k) => photo(1, `10:00:0${k}`, MEI, picture(360, 360, s)));
const ALBUM2 = [4, 5, 6].map((s, k) => photo(1, `10:00:0${k + 4}`, MEI, picture(360, 360, s)));
text(1, '10:01:00', ALEX, 'lovely');
photo(1, '10:30:00', MEI, still(0.3, 0.5));
photo(1, '10:30:01', MEI, still(0.6, 0.5));                                  // the cat walked across
photo(1, '10:40:00', ALEX, picture(320, 240, 9));
photo(1, '10:40:02', ALEX, picture(320, 240, 9), 'look again, the left side');  // a copy with words of its own
photo(1, '11:00:00', ALEX, picture(320, 240, 7));
photo(1, '11:00:02', MEI, picture(320, 240, 7));                             // sent back by the other person
text(1, '11:01:00', ALEX, 'same one haha');
const T1 = photo(2, '08:00:00', ALEX, texture(3000, 2250));
const T1copy = photo(2, '08:00:03', ALEX, texture(1200, 900));               // a big photo's smaller copy
text(2, '08:30:00', MEI, 'so green');
photo(2, '09:00:00', MEI, picture(320, 240, 8));
photo(2, '09:05:00', MEI, picture(320, 240, 8));                             // five minutes later: sent again
for (let k = 0; k < 30; k++) text(2, `10:${String(k).padStart(2, '0')}:00`, k % 2 ? MEI : ALEX, `message ${k + 1}`);
fs.writeFileSync(`${DIR}/_chat.txt`, L.join('\n') + '\n');
// The sharper copy stays: the HD P1copy (bigger) over P1, T1 (3000 px) over
// its small copy; the album's identical files tie, so the earlier ones stay.
const COPIES = [P1, T1copy, ...ALBUM2].sort();
const KEEPS = [P1copy, T1, ...ALBUM].sort();
const N = COPIES.length;

const { browser, page, net, errors } = await openViewer();
const until = (fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const hiddenFiles = () => page.evaluate(() => state.messages.filter(m => m.hiddenCopy).map(m => m.attachment).sort());
const counts = () => page.evaluate(() => ({
  gallery: galleryState.items.length,
  media: state.mediaCount,
  albums: state.bundles.map(b => b.count),
  lightbox: state.imageList.length,
  shownRows: [...state.chatArea.querySelectorAll('.msg-row[data-msg-idx]')].filter(r => r.offsetHeight > 0 && /PHOTO/.test(r.innerHTML)).length,
}));
const invariant = async () => { const w = await windowState(page); return w.refOutside === 0 && w.refMissingInside === 0 && w.detachedInside === 0 && w.visible > 0; };

// P1 — found once, asked once. (A watcher records the quiet progress line.)
await page.evaluate(() => {
  window.__progress = [];
  new MutationObserver(() => { const el = document.getElementById('copy-progress'); if (el && !window.__progress.includes(el.textContent)) window.__progress.push(el.textContent); })
    .observe(document.body, { subtree: true, childList: true, characterData: true });
});
await loadFixture(page, DIR);
const asked = await until(() => !!document.getElementById('copy-note'));
const found = await page.evaluate(() => _copyFound && _copyFound.map(p => state.messages[p.copy].attachment).sort());
const keepOf = await page.evaluate(() => _copyFound && _copyFound.map(p => state.messages[p.keep].attachment).sort());
const allSure = await page.evaluate(() => _copyFound.every(p => p.sure));
const identical = await page.evaluate(() => _copyFound.filter(p => p.same).map(p => state.messages[p.copy].attachment).sort());
check(`P1 the ${N} copies are found (HD copies, a textured big/small pair, a doubled album), all sure, and nothing else; the reader is asked`,
  asked && JSON.stringify(found) === JSON.stringify(COPIES) && allSure,
  `asked=${asked} sure=${allSure} found=${JSON.stringify(found)}`);
check('P1 the sharper copy of each stays (bigger file; earlier on a tie); identical files are marked identical',
  JSON.stringify(keepOf) === JSON.stringify(KEEPS) && JSON.stringify(identical) === JSON.stringify(ALBUM2.slice().sort()),
  `kept=${JSON.stringify(keepOf)} identical=${JSON.stringify(identical)}`);
// The note appears whenever the scan ends — maybe while someone is reading.
// (The chat's own opening animation — the newest rows slide up 15 px for
// ~0.85 s — is let finish first: it moved the rows, not the note.)
await page.waitForFunction(() => state.chatArea.getAnimations({ subtree: true }).length === 0, null, { timeout: 10000 }).catch(() => {});
const moved = await page.evaluate(async () => {
  const ca = state.chatArea, r = ca.getBoundingClientRect(), y = r.top + r.height / 2;
  const row = [...ca.querySelectorAll('.msg-row[data-msg-idx]')].find(x => { const b = x.getBoundingClientRect(); return b.height && b.top <= y && b.bottom >= y; });
  document.getElementById('copy-note').remove();
  await new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f)));
  const top = row.getBoundingClientRect().top;
  showCopyNote(_copyFound);
  await new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f)));
  return row.getBoundingClientRect().top - top;
});
// (A note in the page flow moved it by its own height, ~60 px.)
check('P1 the note appearing late does not move the chat', Math.abs(moved) < 1, `moved ${moved} px`);

// P2 — "Show each once".
const before = await counts();
await page.click(`#copy-note .pm-btn >> text=${await page.evaluate(() => t('copies.showOnce'))}`);
await until(n => state.messages.filter(m => m.hiddenCopy).length === n, N);
await settle(page, 400);
const after = await counts();
const hid = await hiddenFiles();
const p2 = await page.evaluate(([t1, copies]) => {
  const at = f => state.messages.findIndex(m => m.attachment === f);
  goToMessageByIdx(at(t1));
  return { searchable: copies.filter(f => isSearchable(state.messages[at(f)])).length };
}, [T1, COPIES]);
await settle(page, 400);
// T1 is followed by its hidden copy, then someone else: T1 ends its run.
const p1Last = await page.evaluate(t1 => { const i = state.messages.findIndex(m => m.attachment === t1); const r = state.chatArea.querySelector(`.msg-row[data-msg-idx="${i}"]`); return !!r && r.classList.contains('last-of-run'); }, T1);
check('P2 "Show each once": gallery, media count and album drop the copies; the chat shows each once',
  JSON.stringify(hid) === JSON.stringify(COPIES) && after.gallery === before.gallery - N && after.media === before.media - N &&
  JSON.stringify(before.albums) === '[6]' && JSON.stringify(after.albums) === '[3]' && after.shownRows < before.shownRows &&
  after.lightbox === before.lightbox - N && p2.searchable === 0 && p1Last && await invariant(),
  `before=${JSON.stringify(before)} after=${JSON.stringify(after)} searchable=${p2.searchable} keptEndsRun=${p1Last}`);

// P9 — every step readable (Lai, 2026-10-15: "I don't know what the 150+
// duplicates removed are … make every operation transparent").
console.log('\nP9  what was hidden, and why, can be seen');
const prog = await page.evaluate(() => ({ seen: window.__progress, gone: !document.getElementById('copy-progress') }));
check('P9 while looking, a quiet line says so with a percentage; it goes when done',
  prog.seen.length > 0 && prog.seen.every(x => /photos this export holds twice… \d+%/.test(x)) && prog.gone, JSON.stringify(prog));
// (2026-12-04) The confirmation is a note that stays — "See them", its own
// Undo and OK — not a notice gone after 6 s or the next click.
const seeBtn = await page.evaluate(() => [...document.querySelectorAll('#copy-undo-note button')].map(b => b.textContent));
check('P9 the confirmation offers "See them" and its own Undo', seeBtn.includes('See them') && seeBtn.includes(`Undo — show these ${N} again`), JSON.stringify(seeBtn));
await page.click('#copy-undo-note button:has-text("See them")');
await settle(page, 500);
const list9 = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('#cp-list .copy-pair-hidden')];
  return { open: $('copies-modal').classList.contains('open') && _cp.filter === 'hidden', rows: rows.map(r => ({ imgs: [...r.querySelectorAll('img')].map(i => i.dataset.copyName), why: r.querySelector('.corr-hint').textContent, btn: !!r.querySelector('button') })) };
});
const pairsOk = list9.rows.length === N && list9.rows.every(r => r.imgs.length === 2 && r.btn && /identical file|the same picture/.test(r.why));
const keptOk = JSON.stringify(list9.rows.map(r => r.imgs[1]).sort()) === JSON.stringify(COPIES) && JSON.stringify(list9.rows.map(r => r.imgs[0]).sort()) === JSON.stringify(KEEPS);
check(`P9 "See them" (the copies panel, Hidden): all ${N} hidden copies, each beside the photo that stayed, with why and "Show again"`, list9.open && pairsOk && keptOk, JSON.stringify(list9.rows.slice(0, 2)));
const back9 = await page.evaluate(async () => {
  const first = document.querySelector('#cp-list .copy-pair-hidden');
  const name = first.querySelectorAll('img')[1].dataset.copyName;
  first.querySelector('button').click();
  for (let k = 0; k < 40 && state.messages.find(m => m.attachment === name).hiddenCopy; k++) await new Promise(r => setTimeout(r, 50));
  const idx = state.messages.findIndex(m => m.attachment === name);
  const r = { name, shown: !state.messages[idx].hiddenCopy, left: state.messages.filter(m => m.hiddenCopy).length, rows: document.querySelectorAll('#cp-list .copy-pair-hidden').length };
  await setCopyHidden(idx, true);            // as it was, for P3
  closeCopiesPanel();
  return r;
});
check('P9 "Show again" brings back exactly that copy', back9.shown && back9.left === N - 1 && back9.rows === N - 1, JSON.stringify(back9));
const note9 = await page.evaluate(() => {
  const ks = _copyFound.slice(0, 2);
  showCopyNote([{ ...ks[0], sure: true }, { ...ks[1], sure: false }]);
  const s = document.getElementById('copy-note').textContent;
  document.getElementById('copy-note').remove();
  return s;
});
check('P9 the note says how many are sure AND how many only look alike', /one photo twice/.test(note9) && /1 more only look alike/.test(note9), note9);
const rep9 = await page.evaluate(() => ({ text: copyReport(), senders: state.senders, pairs: _copyStats.pairs }));
const repBad = [/PHOTO-|\.(png|jpe?g)\b/i.test(rep9.text) ? 'file name' : '', rep9.senders.some(n => rep9.text.includes(n)) ? 'a name' : '', /\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2}/.test(rep9.text) ? 'a date' : ''].filter(Boolean);
const repLines = rep9.text.split('\n').filter(l => / → (same|sure|maybe|no)$/.test(l)).length;
check('P9 "Copy numbers for a report": one line per compared pair, numbers only — no file name, name or date', repLines === rep9.pairs && repBad.length === 0, repBad.join(', ') + ` lines=${repLines}/${rep9.pairs}`);
const col9 = await page.evaluate(async () => {
  openAnalytics('collections');
  for (let k = 0; k < 60 && !document.getElementById('mem-copy-status'); k++) await new Promise(r => setTimeout(r, 50));
  const el = document.getElementById('mem-copy-status');
  const r = el ? { text: el.textContent, see: !!el.querySelector('[data-mem-copies="see"]') } : null;
  closeAnalytics();
  return r;
});
check('P9 Memories → Collections → Photos says how many copies are hidden, with "See them"', col9 && new RegExp(`${N} copies hidden`).test(col9.text) && col9.see, JSON.stringify(col9));

// P3 — reopen: not asked again, still hidden.
await page.reload();
await page.evaluate(() => { settings.autoHideCopies = false; });
await loadFixture(page, DIR);
await page.waitForTimeout(2500);
const askedAgain = await page.evaluate(() => !!document.getElementById('copy-note'));
check('P3 reopening the chat: not asked again; the copies stay hidden',
  !askedAgain && JSON.stringify(await hiddenFiles()) === JSON.stringify(COPIES) && JSON.stringify((await counts()).albums) === '[3]',
  `askedAgain=${askedAgain}`);

// P4 — My corrections: count, show all again.
await page.evaluate(() => openCorrModal());
await page.waitForSelector('#corr-copies');
const line = await page.textContent('#corr-copies');
await page.click(`#corr-copies .pm-btn >> text=${await page.evaluate(() => t('copies.showAll'))}`);
await until(() => !state.messages.some(m => m.hiddenCopy));
await settle(page, 300);
const back = await counts();
check(`P4 My corrections lists "${N} copies hidden"; "Show them all again" brings every copy back`,
  line.includes(await page.evaluate(n => t('copies.hiddenN', { n: String(n) }), N)) && back.gallery === before.gallery && back.lightbox === before.lightbox && JSON.stringify(back.albums) === '[6]' && await invariant(),
  JSON.stringify(back));

// P5 — the copies panel (2026-11-27): find, untick one, hide the rest.
await page.click(`#corr-copies .pm-btn >> text=${await page.evaluate(() => t('cp.open'))}`);
await page.waitForSelector('#copies-modal.open .cp-card', { timeout: 30000 });
const pairs = await page.$$eval('#cp-list .cp-tick input[type=checkbox]', els => els.map(e => e.checked));
// Pictures load as they come into view (not all at once, not kept).
const thumbsShown = await until(() => {
  const box = document.getElementById('cp-list').getBoundingClientRect();
  const seen = [...document.querySelectorAll('#cp-list .copy-thumb')].filter(i => { const b = i.getBoundingClientRect(); return b.bottom > box.top && b.top < box.bottom; });
  return seen.length >= 2 && seen.every(i => i.complete && i.naturalWidth > 0);
}, null, 10000);
await page.evaluate(name => { const img = document.querySelector(`#cp-list .copy-thumb[data-copy-name="${name}"]`); img.closest('.cp-tile').querySelector('.cp-tick input').click(); }, P1);   // untick the first copy
await page.click('#cp-hide');
await until(n => state.messages.filter(m => m.hiddenCopy).length === n - 1, N);
const hid5 = await hiddenFiles();
check(`P5 the copies panel: ${N} copies ticked, both pictures of each shown; unticking one hides only the other ${N - 1}`,
  pairs.length === N && pairs.every(Boolean) && thumbsShown && JSON.stringify(hid5) === JSON.stringify(COPIES.filter(f => f !== P1)),
  `pairs=${pairs.length} thumbs=${thumbsShown} hidden=${JSON.stringify(hid5)}`);
await page.evaluate(() => closeCopiesPanel());

// P6 — by hand: a single photo, then one photo of an album.
async function rightClickOn(selector) {
  const el = await page.$(selector);
  await el.scrollIntoViewIfNeeded();
  await settle(page, 300);
  const box = await el.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await page.waitForSelector('#msg-menu.open');
  await page.click(`#msg-menu .ctx-item >> text=${await page.evaluate(() => t('corr.menu.hideCopy'))}`);
}
const idxOf = name => page.evaluate(nm => state.messages.findIndex(m => m.attachment === nm), name);
await page.evaluate(i => goToMessageByIdx(i), await idxOf(B2));
await settle(page, 500);
await rightClickOn(`#chat-area .msg-row[data-msg-idx="${await idxOf(B2)}"] .bubble`);
const b2hidden = await until(nm => state.messages.some(m => m.attachment === nm && m.hiddenCopy), B2);
await settle(page, 400);
// Outside a tile (the album's time line), no photo is named: not offered.
const meta = await page.$(`#chat-area .msg-row[data-msg-idx="${await idxOf(ALBUM[0])}"] .album-meta`);
await meta.scrollIntoViewIfNeeded();
await settle(page, 200);
const mb = await meta.boundingBox();
await page.mouse.click(mb.x + 4, mb.y + mb.height / 2, { button: 'right' });
await page.waitForSelector('#msg-menu.open');
const offTile = await page.$$eval('#msg-menu .ctx-item', (els, w) => els.some(e => e.textContent === w), await page.evaluate(() => t('corr.menu.hideCopy')));
await page.keyboard.press('Escape');
await page.evaluate(() => closeMsgMenu());
await rightClickOn(`#chat-area .album-tile[data-photo-idx="${await idxOf(ALBUM[1])}"]`);
const tileHidden = await until(nm => state.messages.some(m => m.attachment === nm && m.hiddenCopy), ALBUM[1]);
await settle(page, 400);
const albumNow = (await counts()).albums;
await page.evaluate(() => openCorrModal());
const undoRow = await page.$$eval('#corr-modal .corr-item', (els, w) => els.findIndex(e => e.textContent.includes(w)), await page.evaluate(() => t('corr.ch.copy')));
await page.click(`#corr-modal .corr-item >> nth=${undoRow} >> .pm-btn >> text=${await page.evaluate(() => t('corr.undo'))}`);
await until(n0 => state.messages.filter(m => m.hiddenCopy).length === n0 - 1, (await hiddenFiles()).length);
await page.evaluate(() => closeCorrModal());
await settle(page, 300);
check('P6 right-click → "Hide this copy" hides that photo (on an album, the one under the pointer); undo in My corrections',
  b2hidden && tileHidden && !offTile && JSON.stringify(albumNow) === '[]' && (await hiddenFiles()).length === N && await invariant(),
  `b2=${b2hidden} tile=${tileHidden} offeredOffTile=${offTile} albums=${JSON.stringify(albumNow)} hidden=${(await hiddenFiles()).length}`);

// P7 — the same export as a zip, in a fresh browser profile.
const zipPath = 'tests/out/fx-copies.zip';
fs.writeFileSync(zipPath, zipDir(DIR, { prefix: 'WhatsApp Chat - Alex Tan/' }));
const z = await openViewer();
await loadZip(z.page, zipPath);
await z.page.waitForFunction(() => state.chatMeta && state.chatMeta.copyScan, null, { timeout: 60000 }).catch(() => {});
await settle(z.page, 300);
const zs = await z.page.evaluate(() => ({ ...zipStats, found: state.chatMeta.copyScan && state.chatMeta.copyScan.n, mounted: document.querySelectorAll('#chat-area [data-mounted="1"]').length }));
check('P7 from a .zip: the same copies found; the photos compared are not kept extracted',
  zs.found === N && zs.peeked > 0 && zs.extracted <= zs.mounted + 1 && z.net.length === 0 && z.errors.length === 0, JSON.stringify(zs));
await z.browser.close();

// P11 — the panel: groups, who stays, real sizes, choosing another, the
// rule (window, same person, strictness), filters, Compare, Esc. A fresh
// browser, so nothing above is in the way.
{
  const v = await openViewer();
  await loadFixture(v.page, DIR);
  await v.page.waitForSelector('#copy-note', { timeout: 60000 });
  await v.page.click(`#copy-note .pm-btn >> text=${await v.page.evaluate(() => t('copies.review'))}`);
  await v.page.waitForSelector('#copies-modal.open .cp-card', { timeout: 30000 });
  const tileOf = (name) => v.page.evaluate(n => { const img = document.querySelector(`#cp-list .copy-thumb[data-copy-name="${n}"]`); const tile = img && img.closest('.cp-tile'); return tile && { keep: tile.classList.contains('cp-keep'), facts: tile.querySelector('.cp-facts').textContent }; }, name);
  const a = await v.page.evaluate(() => ({ cards: document.querySelectorAll('#cp-list .cp-card').length, kinds: [...document.querySelectorAll('#cp-list .cp-kind')].map(e => e.textContent) }));
  const hd = await tileOf(P1copy), small = await tileOf(P1), big = await tileOf(T1);
  check('P11 one card per group, the sharper photo marked "Stays", real pixel sizes shown',
    a.cards === 5 && hd && hd.keep && /800×600/.test(hd.facts) && small && !small.keep && /400×300/.test(small.facts) && big && big.keep && /3000×2250/.test(big.facts), JSON.stringify({ a, hd, small, big }));
  // Keep the smaller one instead: it stays, the HD copy becomes the ticked copy.
  await v.page.evaluate(n => { const img = document.querySelector(`#cp-list .copy-thumb[data-copy-name="${n}"]`); img.closest('.cp-tile').querySelector('.cp-keep-btn').click(); }, P1);
  const swapped = { small: await tileOf(P1), hd: await tileOf(P1copy) };
  const hdTicked = await v.page.evaluate(n => { const img = document.querySelector(`#cp-list .copy-thumb[data-copy-name="${n}"]`); const cb = img.closest('.cp-tile').querySelector('.cp-tick input'); return !!cb && cb.checked; }, P1copy);
  check('P11 "Keep this one instead" swaps who stays; the other becomes the ticked copy', swapped.small.keep && !swapped.hd.keep && hdTicked, JSON.stringify({ swapped, hdTicked }));
  // Filters.
  await v.page.click(`#cp-filters .cp-filter >> text=${await v.page.evaluate(() => t('cp.f.same'))}`);
  const same = await v.page.evaluate(() => [...document.querySelectorAll('#cp-list .cp-kind')].map(e => e.textContent));
  await v.page.click(`#cp-filters .cp-filter >> text=${await v.page.evaluate(() => t('cp.f.all'))}`);
  check('P11 the "Identical files" filter shows the album\'s three identical pairs only', same.length === 3 && same.every(k => k === same[0]), JSON.stringify(same));
  // The rule: within 10 seconds still finds every copy (they are 2–4 s
  // apart); not only the same person finds the photo sent back by the other.
  // (Until 2026-12-04 "5 minutes" found the photo sent again 5 minutes
  // later; a minute is now the most — P19.)
  await v.page.selectOption('#cp-window', '10');
  await v.page.waitForFunction(() => !_cp.busy && settings.copyRule.win === 10, null, { timeout: 20000 }).catch(() => {});
  await settle(v.page, 300);
  const ten = await v.page.evaluate(() => document.querySelectorAll('#cp-list .cp-card').length);
  await v.page.click('#cp-same');
  await v.page.waitForFunction(() => !_cp.busy && document.querySelectorAll('#cp-list .cp-card').length === 6, null, { timeout: 20000 }).catch(() => {});
  const two = await v.page.evaluate(() => ({ n: document.querySelectorAll('#cp-list .cp-card').length, twoPeople: [...document.querySelectorAll('#cp-list .cp-meta')].some(e => e.textContent.includes(t('cp.twoPeople'))), saved: settings.copyRule }));
  check('P11 "Sent within 10 seconds" still finds the 5; "not only the same person" finds one more, says "sent by two people", and both are remembered',
    ten === 5 && two.n === 6 && two.twoPeople && two.saved.win === 10 && two.saved.same === false, JSON.stringify({ ten, two }));
  await v.page.check('input[name="cp-level"][value="strict"]');
  await v.page.waitForFunction(() => !_cp.busy, null, { timeout: 20000 });
  await settle(v.page, 300);
  const strict = await v.page.evaluate(() => ({ n: document.querySelectorAll('#cp-list .cp-card').length, maybe: _copyGroups.filter(g => g.kind === 'maybe').length }));
  check('P11 Strict keeps no look-alikes and no more than Balanced', strict.maybe === 0 && strict.n <= 6, JSON.stringify(strict));
  await v.page.evaluate(() => { settings.copyRule = { level: 'balanced', win: 60, same: true }; saveSettings(settings); });
  // Compare: side by side, slider, differences (an identical pair is black).
  await v.page.click(`#cp-filters .cp-filter >> text=${await v.page.evaluate(() => t('cp.f.all'))}`);
  const albumCard = await v.page.evaluateHandle(n => document.querySelector(`#cp-list .copy-thumb[data-copy-name="${n}"]`).closest('.cp-card'), ALBUM2[0]);
  await (await albumCard.$('.cp-compare-btn')).click();
  await v.page.waitForFunction(() => document.querySelectorAll('#cp-stage img.cp-big').length === 2 && [...document.querySelectorAll('#cp-stage img')].every(i => i.complete && i.naturalWidth > 0), null, { timeout: 15000 });
  await v.page.click('#cp-compare [data-cp-mode="wipe"]');
  const wipe = await v.page.evaluate(() => !!document.querySelector('#cp-stage .cp-wipe-range') && document.querySelectorAll('#cp-stage .cp-wipe-img').length === 2);
  await v.page.click('#cp-compare [data-cp-mode="diff"]');
  const diff = await v.page.evaluate(() => { const c = document.querySelector('#cp-stage canvas.cp-diff'); if (!c) return null; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let max = 0; for (let i = 0; i < d.length; i += 4) max = Math.max(max, d[i], d[i + 1], d[i + 2]); return { w: c.width, max }; });
  check('P11 Compare: both photos side by side, a slider between them, and the differences (black for identical files)',
    wipe && diff && diff.w > 0 && diff.max <= 8, JSON.stringify({ wipe, diff }));
  await v.page.keyboard.press('Escape');
  const escOne = await v.page.evaluate(() => ({ compare: $('cp-compare').classList.contains('open'), panel: $('copies-modal').classList.contains('open'), urls: _cp.urls.length }));
  await v.page.keyboard.press('Escape');
  const escTwo = await v.page.evaluate(() => $('copies-modal').classList.contains('open'));
  check('P11 Esc closes Compare (its pictures let go), then the panel', !escOne.compare && escOne.panel && escOne.urls === 0 && !escTwo, JSON.stringify({ escOne, escTwo }));
  // Chinese, and a phone.
  await v.page.evaluate(() => { setLanguage('zh'); openCopiesPanel('all'); });
  await v.page.waitForSelector('#copies-modal.open .cp-card');
  const zh = await v.page.evaluate(() => $('copies-title').textContent + ' | ' + $('cp-hide').textContent);
  await v.page.evaluate(() => { closeCopiesPanel(); setLanguage('en'); });
  await v.page.setViewportSize({ width: 390, height: 844 });
  await v.page.evaluate(() => openCopiesPanel('all'));
  await v.page.waitForSelector('#copies-modal.open .cp-card');
  await settle(v.page, 500);
  const phone = await v.page.evaluate(() => { const box = document.querySelector('.copies-modal').getBoundingClientRect(); const tiles = [...document.querySelectorAll('#cp-list .cp-tile')].slice(0, 2).map(t => Math.round(t.getBoundingClientRect().width)); return { w: Math.round(box.width), over: document.documentElement.scrollWidth - innerWidth, tiles }; });
  check('P11 Chinese throughout; on a phone the panel covers the screen, two photos a row, nothing too wide',
    /重复发送的照片/.test(zh) && /隐藏选中/.test(zh) && phone.w >= 388 && phone.over <= 0 && phone.tiles.every(w => w > 120 && w < 200), JSON.stringify({ zh, phone }));
  check('P11 zero network requests, no page errors', v.net.length === 0 && v.errors.length === 0, v.net.concat(v.errors).slice(0, 3).join(' | '));
  await v.browser.close();
}

// P12 — accuracy (2026-11-27): a colour photo and its black-and-white
// version have the same grey picture — grey alone called them "the same
// picture"; the colour cells now make them a look-alike to check. A copy
// re-exposed on the way (brighter, flatter) was missed; evening out exposure
// finds it as a look-alike. An HD copy stays "the same picture".
{
  const D2 = 'tests/out/fx-copies-accuracy';
  fs.rmSync(D2, { recursive: true, force: true }); fs.mkdirSync(D2, { recursive: true });
  const L2 = [];
  let k = 0;
  const put = (tm, bytes) => { const name = `${String(++k).padStart(8, '0')}-PHOTO-2026-04-01-${tm.replace(/:/g, '-')}.jpg`; fs.writeFileSync(`${D2}/${name}`, bytes); L2.push(`[01/04/2026, ${tm}] ${MEI}: ‎<attached: ${name}>`); return name; };
  const bw = (w, h, seed) => { const raw = pictureRaw(w, h, seed); for (let y = 0; y < h; y++) { const o = y * (1 + w * 3); for (let x = 0; x < w; x++) { const q = o + 1 + x * 3; const Y = Math.round((raw[q] * 299 + raw[q + 1] * 587 + raw[q + 2] * 114) / 1000); raw[q] = raw[q + 1] = raw[q + 2] = Y; } } return png(w, h, raw); };
  const exposed = (w, h, seed) => { const raw = pictureRaw(w, h, seed); for (let y = 0; y < h; y++) { const o = y * (1 + w * 3); for (let x = 0; x < w * 3; x++) raw[o + 1 + x] = Math.min(255, Math.round(raw[o + 1 + x] * 0.7 + 60)); } return png(w, h, raw); };
  L2.push(`[01/04/2026, 08:00:00] ${ALEX}: morning`);
  const C = put('09:00:00', picture(400, 300, 12)), Cbw = put('09:00:02', bw(400, 300, 12));
  L2.push(`[01/04/2026, 09:10:00] ${ALEX}: ok`);
  const E = put('10:00:00', picture(400, 300, 14)), Eexp = put('10:00:02', exposed(400, 300, 14));
  L2.push(`[01/04/2026, 10:10:00] ${ALEX}: ok`);
  const H = put('11:00:00', picture(400, 300, 15)), Hhd = put('11:00:02', picture(800, 600, 15));
  for (let q = 0; q < 6; q++) L2.push(`[01/04/2026, 12:0${q}:00] ${q % 2 ? MEI : ALEX}: line ${q}`);
  fs.writeFileSync(`${D2}/_chat.txt`, L2.join('\n') + '\n');
  const v = await openViewer();
  await loadFixture(v.page, D2);
  await v.page.waitForFunction(() => _copyGroupsGen === state.loadGen || (state.chatMeta && state.chatMeta.copyScan), null, { timeout: 60000 }).catch(() => {});
  const r = await v.page.evaluate(async names => {
    await findPhotoCopies();
    const kindOf = n => { const i = state.messages.findIndex(m => m.attachment === n); const g = _copyGroups.find(x => x.members.includes(i)); return g ? g.kind : 'none'; };
    const th = n => _copyThumbs.get(n.toLowerCase());
    const old = (a, b) => { const d = _copyDiff(th(a), th(b)); return d.mean < 3 && d.cell < 30 ? 'sure' : d.mean < 6 && d.cell < 60 ? 'maybe' : 'none'; };
    return { bw: kindOf(names.Cbw), exp: kindOf(names.Eexp), hd: kindOf(names.Hhd), oldBw: old(names.C, names.Cbw), oldExp: old(names.E, names.Eexp) };
  }, { C, Cbw, E, Eexp, Hhd });
  check('P12 a black-and-white version is no longer "the same picture" — never hidden by "Show each once" (grey alone said sure)', r.bw !== 'sure' && r.oldBw === 'sure', JSON.stringify(r));
  check('P12 a re-exposed copy is found as a look-alike (grey alone missed it)', r.exp === 'maybe' && r.oldExp === 'none', JSON.stringify(r));
  check('P12 an HD copy is still the same picture', r.hd === 'sure', JSON.stringify(r));
  check('P12 zero network requests, no page errors', v.net.length === 0 && v.errors.length === 0, v.net.concat(v.errors).slice(0, 3).join(' | '));
  await v.browser.close();
}

// P13 — a chat with thousands of copies: 2,500 photos each sent twice
// (5,000 files). Found in the background, the panel draws 40 cards at a
// time (more on demand), "Select all sure" + "Hide" takes them all at once.
{
  const D3 = 'tests/out/fx-copies-many';
  const PAIRS = 2500;
  if (!fs.existsSync(`${D3}/_chat.txt`)) {
    fs.mkdirSync(D3, { recursive: true });
    const L3 = [];
    let k = 0;
    for (let p = 0; p < PAIRS; p++) {
      const day = 1 + Math.floor(p / 96), h = Math.floor((p % 96) / 4), m = (p % 4) * 10;   // 10 minutes apart: no pair can match another
      const tm = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      const who = p % 3 ? MEI : ALEX;
      for (const [w, ht, sec] of [[48, 36, '00'], [96, 72, '02']]) {
        const name = `${String(++k).padStart(8, '0')}-PHOTO-2025-01-01-00-00-${sec}.jpg`;
        fs.writeFileSync(`${D3}/${name}`, picture(w, ht, 1 + (p % 9)));     // smooth scenes (a big seed is noise, not a photo)
        L3.push(`[${String(day).padStart(2, '0')}/01/2025, ${tm}:${sec}] ${who}: ‎<attached: ${name}>`);
      }
      if (p % 10 === 0) L3.push(`[${String(day).padStart(2, '0')}/01/2025, ${tm}:30] ${who === MEI ? ALEX : MEI}: nice ${p}`);
    }
    fs.writeFileSync(`${D3}/_chat.txt`, L3.join('\n') + '\n');
  }
  const v = await openViewer();
  await loadFixture(v.page, D3, { timeout: 180000 });
  const t0 = Date.now();
  await v.page.waitForFunction(() => state.chatMeta && state.chatMeta.copyScan, null, { timeout: 300000 });
  const scanMs = Date.now() - t0;
  const found = await v.page.evaluate(() => ({ pairs: _copyFound.length, sure: _copyFound.filter(p => p.sure).length, groups: _copyGroups.length }));
  check('P13 2,500 photos sent twice: all found as sure, in the background', found.pairs === PAIRS && found.sure === PAIRS && found.groups === PAIRS, JSON.stringify({ ...found, scanMs }));
  let t1 = Date.now();
  await v.page.evaluate(() => openCopiesPanel('all'));
  await v.page.waitForSelector('#copies-modal.open .cp-card');
  const openMs = Date.now() - t1;
  const first = await v.page.evaluate(() => ({ cards: document.querySelectorAll('#cp-list .cp-card').length, more: !!document.querySelector('#cp-list .cp-more'), all: $('cp-filters').textContent }));
  // The button, pressed where it is: a real click scrolls to it first, and coming near it loads
  // the next 40 by itself (that is the second number), so on a slow machine both happened.
  const after = await v.page.evaluate(() => { document.querySelector('#cp-list .cp-more').click(); return document.querySelectorAll('#cp-list .cp-card').length; });
  await v.page.evaluate(() => { const l = document.querySelector('#cp-list'); l.scrollTop = l.scrollHeight; });
  const near = await v.page.waitForFunction(() => { const n = document.querySelectorAll('#cp-list .cp-card').length; return n > 80 ? n : 0; }, null, { timeout: 15000 }).then(h => h.jsonValue(), () => 0);
  check('P13 the panel draws 40 cards at a time, opens fast, and says how many there are', first.cards === 40 && first.more && after === 80 && near === 120 && first.all.includes('2,500') && openMs < 3000, JSON.stringify({ ...first, after, near, openMs }));
  await v.page.selectOption('#cp-sort', 'newest');
  const newestFirst = await v.page.evaluate(() => { const c = document.querySelector('#cp-list .cp-card .copy-thumb'); return c && c.dataset.copyName; });
  check('P13 "newest first" puts the last photo first', !!newestFirst && newestFirst.startsWith(String(PAIRS * 2 - 1).padStart(8, '0')) || newestFirst.startsWith(String(PAIRS * 2).padStart(8, '0')), newestFirst);
  t1 = Date.now();
  await v.page.click('#cp-sel-sure');
  const label = await v.page.textContent('#cp-hide');
  await v.page.click('#cp-hide');
  await v.page.waitForFunction(n => state.messages.filter(m => m.hiddenCopy).length === n, PAIRS, { timeout: 60000 });
  const hideMs = Date.now() - t1;
  const left = await v.page.evaluate(() => ({ cards: document.querySelectorAll('#cp-list .cp-card').length, gallery: galleryState.items.length }));
  check('P13 "Select all sure" + "Hide 2,500 selected": every copy hidden at once, the list empties', /2,500/.test(label) && left.cards === 0 && hideMs < 20000, JSON.stringify({ label, hideMs, ...left }));
  check('P13 zero network requests, no page errors', v.net.length === 0 && v.errors.length === 0, v.net.concat(v.errors).slice(0, 3).join(' | '));
  await v.browser.close();
}

// P14 — very large photos: a 24 MP JPEG and its 4 MP copy (same 3:2 shape) (made by the
// browser — Node has no JPEG encoder) are the same picture, with their real
// sizes; a 24 MP PNG copy goes through the one "big" slot without trouble.
{
  const D4 = 'tests/out/fx-copies-big';
  fs.rmSync(D4, { recursive: true, force: true }); fs.mkdirSync(D4, { recursive: true });
  const maker = await openViewer();
  const jpegs = await maker.page.evaluate(async () => {
    const draw = async (w, h, type, q) => { const c = new OffscreenCanvas(w, h), x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#e86'); g.addColorStop(1, '#258'); x.fillStyle = g; x.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { x.fillStyle = `hsl(${i * 41 % 360},65%,55%)`; x.beginPath(); x.arc((i * 89 % 100) / 100 * w, (i * 61 % 100) / 100 * h, w / 25, 0, 7); x.fill(); } const b = await c.convertToBlob({ type, quality: q }); const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
    return { big: await draw(6000, 4000, 'image/jpeg', 0.85), small: await draw(2400, 1600, 'image/jpeg', 0.7) };
  });
  await maker.browser.close();
  const nb = '00000001-PHOTO-2025-05-01-10-00-00.jpg', ns = '00000002-PHOTO-2025-05-01-10-00-02.jpg';
  fs.writeFileSync(`${D4}/${nb}`, Buffer.from(jpegs.big, 'base64'));
  fs.writeFileSync(`${D4}/${ns}`, Buffer.from(jpegs.small, 'base64'));
  fs.writeFileSync(`${D4}/_chat.txt`, [`[01/05/2025, 09:00:00] ${ALEX}: look`, `[01/05/2025, 10:00:00] ${MEI}: ‎<attached: ${nb}>`, `[01/05/2025, 10:00:02] ${MEI}: ‎<attached: ${ns}>`, `[01/05/2025, 10:05:00] ${ALEX}: wow`].join('\n') + '\n');
  const v = await openViewer();
  await loadFixture(v.page, D4);
  await v.page.waitForFunction(() => state.chatMeta && state.chatMeta.copyScan, null, { timeout: 120000 });
  const r = await v.page.evaluate(([b, s]) => ({ groups: _copyGroups.map(g => g.kind), big: copyThumbFacts(b), small: copyThumbFacts(s), keep: state.messages[_copyGroups[0] && _copyGroups[0].keep] && state.messages[_copyGroups[0].keep].attachment }), [nb, ns]);
  check('P14 a 24 MP photo and its 4 MP copy: the same picture, the big one stays, real sizes read', r.groups.length === 1 && r.groups[0] === 'sure' && r.keep === nb && r.big.w === 6000 && r.big.h === 4000 && r.small.w === 2400 && r.small.h === 1600, JSON.stringify(r));
  check('P14 zero network requests, no page errors', v.net.length === 0 && v.errors.length === 0, v.net.concat(v.errors).slice(0, 3).join(' | '));
  await v.browser.close();
}

// P15 — a busy group: Mei sends an album of 12, then the same 12 again
// (an export holding a whole album twice), while three others chat in
// between. Each copy is 12+ messages after its photo; the old lookahead (6
// messages of anyone) missed them all. Nothing else is a copy.
{
  const D5 = 'tests/out/fx-copies-group';
  fs.rmSync(D5, { recursive: true, force: true }); fs.mkdirSync(D5, { recursive: true });
  const L5 = [], others = ['Jo Park', 'Sam Ito', 'Lee Wong'];
  let k = 0;
  const shot = (sec, seed, w, h) => { const name = `${String(++k).padStart(8, '0')}-PHOTO-2025-07-01-18-00-${String(sec).padStart(2, '0')}.jpg`; fs.writeFileSync(`${D5}/${name}`, picture(w, h, seed)); L5.push(`[01/07/2025, 18:00:${String(sec).padStart(2, '0')}] ${MEI}: ‎<attached: ${name}>`); return name; };
  L5.push(`[01/07/2025, 17:59:00] ${ALEX}: send the beach photos!`);
  for (let a = 0; a < 12; a++) shot(a, 30 + a, 320, 240);
  for (let a = 0; a < 3; a++) L5.push(`[01/07/2025, 18:00:${12 + a}] ${others[a]}: wow ${a}`);
  for (let a = 0; a < 12; a++) shot(15 + a, 30 + a, 640, 480);           // the same 12, bigger
  L5.push(`[01/07/2025, 18:01:00] ${others[0]}: so nice`);
  for (let q = 0; q < 8; q++) L5.push(`[01/07/2025, 19:0${q}:00] ${others[q % 3]}: later ${q}`);
  fs.writeFileSync(`${D5}/_chat.txt`, L5.join('\n') + '\n');
  const v = await openViewer();
  await loadFixture(v.page, D5);
  await v.page.waitForFunction(() => state.chatMeta && state.chatMeta.copyScan, null, { timeout: 120000 });
  const r = await v.page.evaluate(() => ({ group: isGroupChat(), pairs: _copyFound.length, sure: _copyFound.filter(p => p.sure).length, keptBig: _copyFound.every(p => state.messages[p.keep].attachment > state.messages[p.copy].attachment) }));
  check('P15 a busy group: an album of 12 sent twice is found (12 copies, sure), the bigger copies stay', r.group && r.pairs === 12 && r.sure === 12 && r.keptBig, JSON.stringify(r));
  check('P15 zero network requests, no page errors', v.net.length === 0 && v.errors.length === 0, v.net.concat(v.errors).slice(0, 3).join(' | '));
  await v.browser.close();
}

// P16 — the default (2026-11-29, Lai: "hundreds of copies — must people tick
// them one by one?"): the sure copies are hidden by themselves, said in a note
// that stays (See them · Show them again · Good); nothing is asked about them.
console.log('\nP16  sure copies hidden by themselves');
{
  const v = await openViewerDefault();
  await v.page.evaluate(() => { settings.autoHideCopies = true; saveSettings(settings); });   // the default (the harness turns it off)
  await loadFixture(v.page, DIR);
  await v.page.waitForFunction(() => !!document.getElementById('copy-undo-note'), null, { timeout: 60000 }).catch(() => {});
  const a = await v.page.evaluate(() => ({ note: (document.getElementById('copy-undo-note') || {}).textContent || '', asked: !!document.getElementById('copy-note'), hidden: state.messages.filter(m => m.hiddenCopy).length, setting: $('set-auto-copies') && settings.autoHideCopies }));
  check(`P16 the ${N} sure copies are hidden at once and the note says how many; nothing is asked`, a.hidden === N && !a.asked && a.note.includes(String(N)) && a.setting === true, JSON.stringify(a));
  await v.page.click('#copy-undo-note .copy-undo-btn');
  await v.page.waitForFunction(() => state.messages.filter(m => m.hiddenCopy).length === 0, null, { timeout: 10000 }).catch(() => {});
  const b = await v.page.evaluate(() => ({ hidden: state.messages.filter(m => m.hiddenCopy).length, note: !!document.getElementById('copy-undo-note') }));
  check('P16 its Undo puts every copy back', b.hidden === 0 && !b.note, JSON.stringify(b));
  await v.page.reload();
  await v.page.setInputFiles('#in-folder', DIR);
  await v.page.waitForFunction(() => state.messages.length > 0 && !document.getElementById('loading'), null, { timeout: 60000 });
  await v.page.waitForTimeout(2500);
  const c = await v.page.evaluate(() => ({ hidden: state.messages.filter(m => m.hiddenCopy).length, note: !!document.getElementById('copy-undo-note') }));
  check('P16 reopened: not hidden again behind the reader\'s back (once per chat)', c.hidden === 0 && !c.note, JSON.stringify(c));
  check('P16 zero network requests, no page errors', v.net.length === 0 && v.errors.length === 0, v.net.concat(v.errors).slice(0, 3).join(' | '));
  await v.browser.close();
}
// P17 — no false copies (2026-12-04, Lai: "content that is obviously
// different is still identified as duplicates"). Real JPEGs (made by the
// browser, re-encoded like a phone would): different phone screenshots, two
// pages of a book under the same lamp, two night shots with the lights
// elsewhere, two list screens with other rows — each pair sent 4 s apart by
// one person — and, for each, the same picture re-encoded smaller at a lower
// quality (a real copy). 16×16 grey alone said "the same picture" for the
// book pages and the night shots (even under Strict) and "looks alike" for
// the list screens; the finer 32×32 grid tells them apart.
console.log('\nP17 no false copies: different screens, pages, night shots');
{
  const D6 = 'tests/out/fx-copies-false';
  fs.rmSync(D6, { recursive: true, force: true }); fs.mkdirSync(D6, { recursive: true });
  const maker = await openViewer();
  const imgs = await maker.page.evaluate(async () => {
    const rnd = s => () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    const enc = async (c, q, scale) => {
      let src = c;
      if (scale !== 1) { const d = new OffscreenCanvas(Math.round(c.width * scale), Math.round(c.height * scale)); const x = d.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, d.width, d.height); src = d; }
      const b = await src.convertToBlob({ type: 'image/jpeg', quality: q });
      const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s);
    };
    // A chat screenshot: wallpaper, header, bubbles with lines of words.
    const shot = seed => {
      const w = 1170, h = 2532, c = new OffscreenCanvas(w, h), x = c.getContext('2d'), r = rnd(seed);
      x.fillStyle = '#efeae2'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#f0f2f5'; x.fillRect(0, 0, w, 260); x.fillRect(0, h - 220, w, 220);
      let y = 300;
      while (y < h - 300) {
        const mine = r() < 0.5, lines = 1 + Math.floor(r() * 4), bw = 300 + r() * 600, bh = 40 + lines * 48, bx = mine ? w - 40 - bw : 40;
        x.fillStyle = mine ? '#d9fdd3' : '#ffffff'; x.beginPath(); x.roundRect(bx, y, bw, bh, 22); x.fill();
        x.fillStyle = '#111b21';
        for (let l = 0; l < lines; l++) { let tx = bx + 24; const ty = y + 22 + l * 48; while (tx < bx + bw - 120) { const ww = 30 + r() * 110; x.fillRect(tx, ty, Math.min(ww, bx + bw - 60 - tx), 26); tx += ww + 16; } }
        y += bh + 14 + r() * 30;
      }
      return c;
    };
    // Dense book pages under the same lamp.
    const book = seed => {
      const w = 1500, h = 2000, c = new OffscreenCanvas(w, h), x = c.getContext('2d'), r = rnd(seed);
      const g = x.createRadialGradient(w * 0.45, h * 0.4, 100, w / 2, h / 2, w); g.addColorStop(0, '#f6f3ec'); g.addColorStop(1, '#cfc8bb');
      x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#2b2b2b';
      for (let y = 160; y < h - 160; y += 46) { let tx = 150; while (tx < w - 150) { const ww = 20 + r() * 120; x.fillRect(tx, y, Math.min(ww, w - 150 - tx), 20); tx += ww + 14; } }
      return c;
    };
    // Night: a dark sky and a few lights.
    const night = seed => {
      const w = 1600, h = 1200, c = new OffscreenCanvas(w, h), x = c.getContext('2d'), r = rnd(seed);
      x.fillStyle = '#07080c'; x.fillRect(0, 0, w, h); x.fillStyle = '#121418'; x.fillRect(0, h * 0.7, w, h * 0.3);
      for (let i = 0; i < 12; i++) { x.fillStyle = `rgba(255,${200 + r() * 55},150,0.9)`; x.beginPath(); x.arc(r() * w, h * 0.55 + r() * h * 0.2, 4 + r() * 10, 0, 7); x.fill(); }
      return c;
    };
    // A list screen: rows of the same height, other words and icons.
    const list = seed => {
      const w = 1170, h = 2532, c = new OffscreenCanvas(w, h), x = c.getContext('2d'), r = rnd(seed);
      x.fillStyle = '#f2f2f7'; x.fillRect(0, 0, w, h);
      for (let y = 300; y < h - 200; y += 150) {
        x.fillStyle = '#fff'; x.fillRect(40, y, w - 80, 130);
        x.fillStyle = `hsl(${r() * 360},60%,55%)`; x.fillRect(70, y + 35, 60, 60);
        x.fillStyle = '#111'; x.fillRect(170, y + 40, 200 + r() * 500, 28);
        x.fillStyle = '#888'; x.fillRect(170, y + 82, 100 + r() * 300, 20);
      }
      return c;
    };
    const out = {};
    for (const [k, make, s1, s2] of [['shot', shot, 11, 12], ['book', book, 41, 42], ['night', night, 51, 52], ['list', list, 61, 62]]) {
      const a = make(s1), b = make(s2);
      out[k + 'A'] = await enc(a, 0.9, 1); out[k + 'B'] = await enc(b, 0.9, 1); out[k + 'A2'] = await enc(a, 0.6, 0.65);
    }
    return out;
  });
  await maker.browser.close();
  const L6 = [`[01/05/2026, 08:00:00] ${ALEX}: send me the screenshots`], names = {};
  let k = 0, minute = 0;
  const put = key => { const tm = `${String(9 + Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}:${k % 2 ? '04' : '00'}`; const name = `${String(++k).padStart(8, '0')}-PHOTO-2026-05-01-${tm.replace(/:/g, '-')}.jpg`; fs.writeFileSync(`${D6}/${name}`, Buffer.from(imgs[key], 'base64')); L6.push(`[01/05/2026, ${tm}] ${MEI}: ‎<attached: ${name}>`); (names[key] = names[key] || []).push(name); };
  const KINDS = ['shot', 'book', 'night', 'list'];
  for (const kd of KINDS) { put(kd + 'A'); put(kd + 'B'); minute += 10; }          // different pictures, 4 s apart
  for (const kd of KINDS) { put(kd + 'A'); put(kd + 'A2'); minute += 10; }         // the same picture again, re-encoded
  L6.push(`[01/05/2026, 11:00:00] ${ALEX}: thanks`);
  fs.writeFileSync(`${D6}/_chat.txt`, L6.join('\n') + '\n');
  const v = await openViewer();
  await loadFixture(v.page, D6);
  await v.page.waitForFunction(() => state.chatMeta && state.chatMeta.copyScan, null, { timeout: 120000 });
  const r = await v.page.evaluate(async ({ names, KINDS }) => {
    const th = n => _copyThumbs.get(n.toLowerCase());
    const groupOf = n => { const i = state.messages.findIndex(m => m.attachment === n); const g = _copyGroups.find(x => x.members.includes(i)); return g ? g.kind : 'none'; };
    // What 16×16 grey + colour alone (before 2026-12-04) said.
    const old = (a, b, R) => { const d = _copyDiff(th(a), th(b)); return d.mean < R.sure.mean && d.cell < R.sure.cell && d.chroma < R.sure.chroma ? 'sure' : R.maybe && d.chroma < R.maybe.chroma && ((d.mean < R.maybe.mean && d.cell < R.maybe.cell) || (d.meanN < R.maybe.mean && d.cellN < R.maybe.cell)) ? 'maybe' : 'none'; };
    const out = {};
    for (const kd of KINDS) {
      const [a1, a2] = names[kd + 'A'], b = names[kd + 'B'][0], c = names[kd + 'A2'][0];
      // (Guarded, so this check also runs — and fails — on a build from before the finer grid.)
      const fine = (x, y) => typeof _copyFine === 'function' ? _copyFine(x, y) : null;
      const f = fine(th(a1), th(b)), fc = fine(th(a2), th(c));
      out[kd] = {
        different: groupOf(b), copy: groupOf(c),
        loose: _copyMatch(th(a1), th(b), COPY_RULES.loose) || 'none', strict: _copyMatch(th(a1), th(b), COPY_RULES.strict) || 'none',
        oldBalanced: old(a1, b, COPY_RULES.balanced), oldStrict: old(a1, b, COPY_RULES.strict),
        edges: f ? +f.grad.toFixed(3) : -1, copyEdges: fc ? +fc.grad.toFixed(3) : -1,
      };
    }
    // Cached fingerprints carry the finer grid; one without it is not trusted.
    const rec = await cachedCopyThumb(names.bookA[0]);
    const db = await _pvOpen();
    await new Promise(res => { const tx = db.transaction('pics', 'readwrite'); tx.objectStore('pics').openCursor().onsuccess = e => { const cur = e.target.result; if (cur) { const val = { ...cur.value }; delete val.f; cur.update(val); cur.continue(); } }; tx.oncomplete = res; });
    const stale = await cachedCopyThumb(names.bookA[0]);
    _copyThumbs.clear();
    const again = await findPhotoCopies();
    await new Promise(res => setTimeout(res, 800));
    const fresh = await cachedCopyThumb(names.bookA[0]);
    return { out, cached: !!(rec && rec.f && rec.f.length === 1024), staleTrusted: !!stale, refound: again.length, recomputed: !!(fresh && fresh.f && fresh.f.length === 1024) };
  }, { names, KINDS });
  const o = r.out;
  check('P17 two different chat screenshots 4 s apart are not copies; the same screenshot re-encoded smaller is (sure)',
    o.shot.different === 'none' && o.shot.loose === 'none' && o.shot.copy === 'sure', JSON.stringify(o.shot));
  check('P17 two book pages under one lamp: not copies under any rule (16×16 alone said "the same picture"); the page re-encoded is',
    o.book.different === 'none' && o.book.loose === 'none' && o.book.oldBalanced === 'sure' && o.book.copy === 'sure', JSON.stringify(o.book));
  check('P17 two night shots, lights elsewhere: not copies (16×16 alone said "the same picture" even under Strict); the shot re-encoded is',
    o.night.different === 'none' && o.night.loose === 'none' && o.night.strict === 'none' && o.night.oldStrict === 'sure' && o.night.copy === 'sure', JSON.stringify(o.night));
  check('P17 two list screens with other rows: not even look-alikes (16×16 alone said "looks alike"); the screen re-encoded is a copy',
    o.list.different === 'none' && o.list.loose === 'none' && o.list.oldBalanced === 'maybe' && o.list.copy === 'sure', JSON.stringify(o.list));
  check('P17 the edges tell them apart: every real copy ≤ 0.12, every different pair ≥ 0.17',
    KINDS.every(kd => o[kd].copyEdges <= 0.12 && o[kd].edges >= 0.17), JSON.stringify(KINDS.map(kd => [kd, o[kd].copyEdges, o[kd].edges])));
  check('P17 the finer grid is kept with the cached fingerprint; a kept one without it is not trusted — read again, and the copies found again',
    r.cached && !r.staleTrusted && r.recomputed && r.refound === 4, JSON.stringify({ cached: r.cached, staleTrusted: r.staleTrusted, recomputed: r.recomputed, refound: r.refound }));
  check('P17 zero network requests, no page errors', v.net.length === 0 && v.errors.length === 0, v.net.concat(v.errors).slice(0, 3).join(' | '));
  await v.browser.close();
}

// P18 — complete-link groups (2026-12-04). Three photos of a slowly moving
// scene, a second apart: A~B and B~C pass Strict, A and C do not. Union–find
// put all three in one "same picture" group and hid C as a copy of A. Now a
// photo is a copy only if it matches the photo that stays.
console.log('\nP18 a chain is not a group');
{
  const D7 = 'tests/out/fx-copies-chain';
  fs.rmSync(D7, { recursive: true, force: true }); fs.mkdirSync(D7, { recursive: true });
  const L7 = [`[01/06/2026, 08:00:00] ${ALEX}: the river`], chain = [];
  [[800, 600, 0], [400, 300, 0.012], [400, 300, 0.024]].forEach(([w, h, s], q) => {
    const name = `0000000${q + 1}-PHOTO-2026-06-01-09-00-0${q}.jpg`;
    fs.writeFileSync(`${D7}/${name}`, picture(w, h, 3, s));
    L7.push(`[01/06/2026, 09:00:0${q}] ${MEI}: ‎<attached: ${name}>`);
    chain.push(name);
  });
  L7.push(`[01/06/2026, 10:00:00] ${ALEX}: lovely`);
  fs.writeFileSync(`${D7}/_chat.txt`, L7.join('\n') + '\n');
  const v = await openViewer();
  await v.page.evaluate(() => { settings.copyRule = { level: 'strict', win: 60, same: true }; });
  await loadFixture(v.page, D7);
  await v.page.waitForFunction(() => state.chatMeta && state.chatMeta.copyScan, null, { timeout: 60000 });
  const r = await v.page.evaluate(names => {
    const th = n => _copyThumbs.get(n.toLowerCase()), S = COPY_RULES.strict;
    const at = n => state.messages.findIndex(m => m.attachment === n);
    return {
      ab: _copyMatch(th(names[0]), th(names[1]), S), bc: _copyMatch(th(names[1]), th(names[2]), S), ac: _copyMatch(th(names[0]), th(names[2]), S),
      groups: _copyGroups.map(g => ({ kind: g.kind, members: g.members.map(i => state.messages[i].attachment), keep: state.messages[g.keep].attachment })),
      copies: _copyFound.map(p => state.messages[p.copy].attachment), cIdx: at(names[2]),
    };
  }, chain);
  check('P18 A~B and B~C pass Strict while A and C do not (the chain the old union–find joined)', r.ab === 'sure' && r.bc === 'sure' && !r.ac, JSON.stringify({ ab: r.ab, bc: r.bc, ac: r.ac }));
  check('P18 one group of A (stays, the bigger file) and B only; C is no copy of A and is never offered to hide',
    r.groups.length === 1 && JSON.stringify(r.groups[0].members) === JSON.stringify(chain.slice(0, 2)) && r.groups[0].keep === chain[0] && JSON.stringify(r.copies) === JSON.stringify([chain[1]]),
    JSON.stringify(r.groups) + ' copies=' + JSON.stringify(r.copies));
  check('P18 zero network requests, no page errors', v.net.length === 0 && v.errors.length === 0, v.net.concat(v.errors).slice(0, 3).join(' | '));
  await v.browser.close();
}

// P19 — at most a minute apart (2026-12-04, Lai: "it is impossible that all
// photos within a day are copies; one minute is the maximum").
console.log('\nP19 at most a minute apart');
{
  const v = await openViewer();
  const r = await v.page.evaluate(() => {
    const opts = [...$('cp-window').options].map(o => [o.value, o.textContent]);
    const old = sanitizeSettings({ copyRule: { level: 'loose', win: 86400, same: false } });
    const five = sanitizeSettings({ copyRule: { level: 'strict', win: 300, same: true } });
    const junk = {}; sanitizeSettings({ copyRule: { level: 'loose', win: 7, same: true } }, junk);
    settings.copyRule = { level: 'balanced', win: 1800, same: true };
    const live = copyRule();
    settings.copyRule = { level: 'balanced', win: 60, same: true };
    return { opts, old: old.copyRule, five: five.copyRule, junk: junk.dropped || 0, live, def: DEFAULT_SETTINGS.copyRule.win };
  });
  check('P19 "Sent within" offers 10 seconds, 30 seconds and 1 minute — nothing longer; 1 minute is the default',
    JSON.stringify(r.opts) === JSON.stringify([['10', '10 seconds'], ['30', '30 seconds'], ['60', '1 minute']]) && r.def === 60, JSON.stringify(r.opts));
  check('P19 a rule saved with "a day" or "5 minutes" keeps its strictness and person choice and falls back to 1 minute; a made-up window is dropped',
    r.old.win === 60 && r.old.level === 'loose' && r.old.same === false && r.five.win === 60 && r.five.level === 'strict' && r.live.win === 60 && r.junk === 1, JSON.stringify(r));
  await loadFixture(v.page, DIR);
  await v.page.waitForFunction(() => state.chatMeta && state.chatMeta.copyScan, null, { timeout: 60000 });
  const late = await v.page.evaluate(async () => {
    const at = state.messages.findIndex(m => /PHOTO-2026-03-02-09-05-00/.test(m.attachment || ''));
    const res = [];
    for (const win of [10, 30, 60]) { const l = await findPhotoCopies(null, { level: 'loose', win, same: false }); res.push(l.some(p => p.copy === at)); }
    return res;
  });
  check('P19 the photo sent again 5 minutes later is never taken for a copy, even Loose, any person, 1 minute', late.every(x => x === false), JSON.stringify(late));
  check('P19 zero network requests, no page errors', v.net.length === 0 && v.errors.length === 0, v.net.concat(v.errors).slice(0, 3).join(' | '));
  await v.browser.close();
}

// P20 — undo that is clear (2026-12-04, Lai: "the undo is not obvious
// enough: click another button and it can no longer be undone; or one undo
// reverts everything"). Each hide is one action with its own labelled Undo,
// in a note over the chat and at the top of the panel; it stays through
// other clicks; it undoes exactly that action — not other hides, not other
// corrections made since.
console.log('\nP20 undo exactly one hide, and it stays');
{
  const v = await openViewer();
  const p = v.page;
  const untilP = (fn, arg) => p.waitForFunction(fn, arg, { timeout: 30000 }).then(() => true, () => false);
  await loadFixture(p, DIR);
  await p.waitForSelector('#copy-note', { timeout: 60000 });
  await p.evaluate(() => document.getElementById('copy-note').remove());
  const hiddenNow = () => p.evaluate(() => state.messages.filter(m => m.hiddenCopy).map(m => m.attachment).sort());
  // Action 1 in the panel: hide only the HD pair's copy and the texture's.
  await p.evaluate(() => openCopiesPanel('all'));
  await p.waitForSelector('#copies-modal.open .cp-card', { timeout: 30000 });
  const tick = names => p.evaluate(ns => { for (const cb of document.querySelectorAll('#cp-list .cp-tick input')) { const name = cb.closest('.cp-tile').querySelector('.copy-thumb').dataset.copyName; if (cb.checked !== ns.includes(name)) cb.click(); } }, names);
  await tick([P1, T1copy]);
  await p.click('#cp-hide');
  await untilP(() => state.messages.filter(m => m.hiddenCopy).length === 2);
  const bar1 = await p.evaluate(() => ({ shown: !$('cp-undo').hidden, text: $('cp-undo').textContent, btn: !!$('cp-undo').querySelector('.copy-undo-btn') }));
  // Action 2: the doubled album's three.
  await tick(ALBUM2);
  await p.click('#cp-hide');
  await untilP(() => state.messages.filter(m => m.hiddenCopy).length === 5);
  const bar2 = await p.evaluate(() => $('cp-undo').textContent);
  check('P20 after "Hide n selected" the panel says the last change at its top, with a real Undo button',
    bar1.shown && /hid 2 copies/.test(bar1.text) && bar1.btn && /hid 3 copies/.test(bar2) && /Undo — show these 3 again/.test(bar2), JSON.stringify({ bar1, bar2 }));
  // Other clicks: filters, Compare and back, close the panel, Memories, the chat.
  await p.click(`#cp-filters .cp-filter >> text=${await p.evaluate(() => t('cp.f.hidden'))}`);
  await p.click(`#cp-filters .cp-filter >> text=${await p.evaluate(() => t('cp.f.all'))}`);
  await p.evaluate(() => closeCopiesPanel());
  await p.evaluate(() => { openAnalytics('collections'); closeAnalytics(); });
  await p.click('#search-input');
  await p.keyboard.press('Tab');
  await settle(p, 300);
  const stays = await p.evaluate(() => ({ note: (document.getElementById('copy-undo-note') || {}).textContent || '', btn: !!document.querySelector('#copy-undo-note .copy-undo-btn'), toast: $('corr-toast').classList.contains('open') }));
  // Another correction made after the hide: undoing the hide must keep it.
  const textIdx = await p.evaluate(() => state.messages.findIndex(m => m.text === 'so green'));
  await p.evaluate(i => setRewindHidden(i, true), textIdx);
  await p.click('#copy-undo-note .copy-undo-btn');
  await untilP(() => state.messages.filter(m => m.hiddenCopy).length === 2);
  const after = { hidden: await hiddenNow(), rewind: await p.evaluate(i => isRewindHidden(i), textIdx), toast: await p.evaluate(() => $('corr-toast').textContent) };
  check('P20 the note over the chat keeps its Undo through other clicks (panel closed, Memories, the chat)', stays.btn && /Hid 3/.test(stays.note), JSON.stringify(stays));
  check('P20 its Undo brings back exactly the 3 of that hide: the 2 hidden before stay hidden, a correction made since stays',
    JSON.stringify(after.hidden) === JSON.stringify([P1, T1copy].sort()) && after.rewind && /3 copies are back/.test(after.toast), JSON.stringify(after));
  // The one before is offered next — in the panel and over the chat.
  await p.evaluate(() => openCopiesPanel('hidden'));
  await p.waitForSelector('#copies-modal.open #cp-undo:not([hidden])', { timeout: 10000 });
  const prevBar = await p.evaluate(() => ({ text: $('cp-undo').textContent, rows: document.querySelectorAll('#cp-list .copy-pair-hidden').length, again: [...document.querySelectorAll('#cp-list .copy-pair-hidden button')].every(b => b.textContent === t('copies.showAgain')) }));
  check('P20 the hide before is offered next ("hid 2"); the Hidden list keeps "Show again" on each copy', /hid 2 copies/.test(prevBar.text) && prevBar.rows === 2 && prevBar.again, JSON.stringify(prevBar));
  await p.click('#cp-undo .copy-undo-btn');
  await untilP(() => state.messages.filter(m => m.hiddenCopy).length === 0);
  const empty = await p.evaluate(() => ({ bar: $('cp-undo').hidden, note: !!document.getElementById('copy-undo-note'), rewind: isRewindHidden(state.messages.findIndex(m => m.text === 'so green')) }));
  check('P20 undoing that one from the panel brings back its 2; nothing is left to undo; the other correction still stands', empty.bar && !empty.note && empty.rewind, JSON.stringify(empty));
  await p.evaluate(() => closeCopiesPanel());
  // One copy by hand (right-click): its own Undo, for that photo only.
  await p.evaluate(() => hidePhotoCopies(_copyFound.filter(x => x.same)));
  await untilP(() => state.messages.filter(m => m.hiddenCopy).length === 3);
  const b2 = await p.evaluate(n => state.messages.findIndex(m => m.attachment === n), B2);
  await p.evaluate(i => setCopyHidden(i, true), b2);
  await untilP(() => state.messages.filter(m => m.hiddenCopy).length === 4);
  const one = await p.evaluate(() => ({ note: document.getElementById('copy-undo-note').textContent, label: document.querySelector('#copy-undo-note .copy-undo-btn').getAttribute('aria-label') }));
  await p.click('#copy-undo-note .copy-undo-btn');
  await untilP(() => state.messages.filter(m => m.hiddenCopy).length === 3);
  const oneAfter = await hiddenNow();
  check('P20 "Hide this copy" is its own action: "Undo — show it again" brings back that photo only',
    /Hid one second copy/.test(one.note) && /show it again/.test(one.note) && /Undo this hide/.test(one.label) && JSON.stringify(oneAfter) === JSON.stringify(ALBUM2.slice().sort()), JSON.stringify({ one, oneAfter }));
  // OK puts it away; nothing else changes.
  await p.click(`#copy-undo-note .pm-btn >> text=${await p.evaluate(() => t('copies.autoOk'))}`);
  const ok = await p.evaluate(() => ({ note: !!document.getElementById('copy-undo-note'), hidden: state.messages.filter(m => m.hiddenCopy).length }));
  // Chinese.
  await p.evaluate(() => { setLanguage('zh'); hidePhotoCopies(_copyFound.filter(x => x.sure && !state.messages[x.copy].hiddenCopy)); });
  await untilP(() => !!document.querySelector('#copy-undo-note .copy-undo-btn'));
  const zh = await p.evaluate(() => document.querySelector('#copy-undo-note .copy-undo-btn').textContent);
  await p.evaluate(() => setLanguage('en'));
  check('P20 OK puts the note away and changes nothing; in Chinese the Undo says 撤销', !ok.note && ok.hidden === 3 && /^撤销/.test(zh), JSON.stringify({ ok, zh }));
  check('P20 zero network requests, no page errors', v.net.length === 0 && v.errors.length === 0, v.net.concat(v.errors).slice(0, 3).join(' | '));
  await v.browser.close();
}
check('P8 zero network requests, no page errors', net.length === 0 && errors.length === 0, net.concat(errors).slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
