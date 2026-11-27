#!/usr/bin/env node
/* ============================================================
   test:features — what no suite ran before (2026-11-23 coverage scan)

   The coverage report (npm run coverage, recording fixed the same day)
   listed features a reader uses that no test had ever run. One check each:

     F1  the bookmark note editor: add (Enter), edit (Save), Esc cancels
         the edit and keeps the panel open (it closed Bookmarks — found here),
         an empty note removes it — stored, not just shown
     F2  a contact photo: cropped to a 256 px square JPEG, saved; a picture
         over 6 MB is refused with the quiet notice
     F3  the chat background: stored at most 1600 px; Remove asks, and only
         removes when the reader says yes
     F4  putting back a person removed from a group (My corrections)
     F5  the participant filter in a group's profile
     F6  Esc closes the "who am I" switcher
     F7  the gallery by keyboard (arrows, Enter opens the photo), sort by
         type ("Photos · n"), Select all picks what is shown
     F8  "Save file" in the message menu downloads the file under its name
     F9  "Search for …" from a word's menu searches it
     F10 Memories → Collections → "See them" opens the hidden copies
     F11 a dropped folder is read to the bottom, sub-folders and readers
         that answer in batches included (collectEntry)
     F12 the correction sheet says what a poll is shown as (kindLabel)
     F13 zero network requests, no page errors

   Usage: node tests/e2e/features.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { openViewer, loadFixture, dropFolder, settle, makeChecker } from './harness.mjs';

const { results, check } = makeChecker();

/* ---------- synthetic exports with real pictures ---------- */
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgb) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) row.set(rgb, 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const pad = n => String(n).padStart(2, '0');
const at = (d, k) => `[${pad(d)}/03/2026, ${pad(9 + Math.floor(k / 6))}:${pad(k * 7 % 60)}:${pad(k % 60)}]`;
function writeChat(dir, people, photos) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const L = [];
  let f = 0;
  for (let d = 1; d <= 6; d++) for (let k = 0; k < 30; k++) {
    const who = people[k % people.length];
    if (photos && k % 9 === 4) {            // spread out: no albums
      const name = `${pad(++f).padStart(8, '0')}-PHOTO-2026-03-${pad(d)}.jpg`;
      fs.writeFileSync(path.join(dir, name), png(300 + f * 40, 200 + f * 20, [40 * (f % 6), 120, 200 - 20 * (f % 6)]));
      L.push(`${at(d, k)} ${who}: ‎<attached: ${name}>`);
    } else if (d === 3 && k === 10) {
      L.push(`${at(d, k)} ${who}: POLL:\nPicnic where?\nOPTION: Beach (2 votes)\nOPTION: Park (1 vote)`);
    } else L.push(`${at(d, k)} ${who}: day ${d} line ${k} about the picnic basket`);
  }
  fs.writeFileSync(path.join(dir, '_chat.txt'), L.join('\n') + '\n');
}
const ONE = 'tests/out/fx-features-one', GRP = 'tests/out/fx-features-group';
writeChat(ONE, ['Ann Lee', 'Bo Chen'], true);
writeChat(GRP, ['Ann Lee', 'Bo Chen', 'Cy Lam', 'Di Wu'], false);
const IMG = 'tests/out/fx-features-img';
fs.mkdirSync(IMG, { recursive: true });
fs.writeFileSync(`${IMG}/wide.png`, png(2400, 1200, [30, 140, 90]));
fs.writeFileSync(`${IMG}/face.png`, png(640, 480, [200, 80, 60]));
// Over 6 MB (a PNG that does not compress: noise).
{
  const w = 1600, h = 1400, row = () => { const r = Buffer.alloc(1 + w * 3); for (let i = 1; i < r.length; i++) r[i] = (Math.random() * 256) | 0; return r; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.concat(Array.from({ length: h }, row));
  fs.writeFileSync(`${IMG}/huge.png`, Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 0 })), chunk('IEND', Buffer.alloc(0))]));
}

const { browser, page, net, errors } = await openViewer();
await loadFixture(page, ONE);
const toast = () => page.evaluate(() => $('corr-toast').classList.contains('open') ? $('corr-toast').textContent : '');
const menuItem = label => page.evaluate(l => { const b = [...document.querySelectorAll('#msg-menu .ctx-item')].find(x => x.textContent.includes(l)); if (b) b.click(); return !!b; }, label);

// ---------- F1 ----------
console.log('\nF1  the bookmark note editor');
const bmIdx = await page.evaluate(() => state.messages.findIndex(m => (m.text || '').includes('day 2 line 3 ')));
await page.evaluate(async i => { await toggleBookmark(i); openBookmarks(); }, bmIdx);
await page.waitForSelector('#bookmarks.open .bm-add-note');
await page.click('#bookmarks .bm-add-note');
await page.keyboard.type('by the sea');
await page.keyboard.press('Enter');
await page.waitForSelector('#bookmarks .bm-note');
const stored = () => page.evaluate(async i => { const r = await dbGet(state.chatId); const k = 'f' + state.fps[i].toString(36); return { mem: state.chatMeta.bookmarks[i] && state.chatMeta.bookmarks[i].note, db: r.bookmarks[k] && r.bookmarks[k].note, shown: (document.querySelector('#bookmarks .bm-note') || {}).textContent || null }; }, bmIdx);
const f1a = await stored();
check('F1 a note added with Enter is shown and stored', f1a.mem === 'by the sea' && f1a.db === 'by the sea' && f1a.shown === 'by the sea', JSON.stringify(f1a));
await page.click('#bookmarks .bm-note');
await page.fill('#bookmarks .bm-note-editor input', 'by the sea, at dawn');
await page.evaluate(() => [...document.querySelectorAll('#bookmarks .bm-note-editor button')][0].click());
await page.waitForFunction(() => (document.querySelector('#bookmarks .bm-note') || {}).textContent === 'by the sea, at dawn');
const f1b = await stored();
check('F1 editing it with Save stores the new text', f1b.db === 'by the sea, at dawn', JSON.stringify(f1b));
await page.click('#bookmarks .bm-note');
await page.fill('#bookmarks .bm-note-editor input', 'something else');
await page.keyboard.press('Escape');
await settle(page, 300);
const f1c = { ...(await stored()), open: await page.evaluate(() => $('bookmarks').classList.contains('open')) };
// Found by this suite: Esc used to close the whole Bookmarks panel, leaving the note hidden.
check('F1 Esc in the editor cancels the edit: old note shown, the panel stays open', f1c.db === 'by the sea, at dawn' && f1c.shown === 'by the sea, at dawn' && f1c.open, JSON.stringify(f1c));
await page.click('#bookmarks .bm-note');
await page.fill('#bookmarks .bm-note-editor input', '');
await page.keyboard.press('Enter');
await page.waitForSelector('#bookmarks .bm-add-note');
const f1d = await stored();
check('F1 an empty note removes it', f1d.db === undefined && f1d.mem === undefined, JSON.stringify(f1d));
await page.evaluate(() => closeBookmarks());

// ---------- F2 ----------
console.log('\nF2  a contact photo');
await page.evaluate(() => openProfileModal());
await page.waitForSelector('#profile-modal.open');
await page.setInputFiles('#pm-avatar-input', `${IMG}/face.png`);
await page.waitForFunction(() => /<img|url\(/.test($('pm-avatar').innerHTML + $('pm-avatar').style.backgroundImage));
await page.click('#pm-save');
await settle(page, 500);
const f2 = await page.evaluate(async () => {
  const src = state.chatMeta.avatars && state.chatMeta.avatars[state.theirName];
  if (!src) return { src: null };
  const img = new Image(); img.src = src; await img.decode();
  const rec = await dbGet(state.chatId);
  return { jpeg: src.startsWith('data:image/jpeg'), w: img.naturalWidth, h: img.naturalHeight, stored: !!(rec.avatars && rec.avatars[state.theirName]) };
});
check('F2 the picture is cropped to a 256 px square JPEG and stored', f2.jpeg && f2.w === 256 && f2.h === 256 && f2.stored, JSON.stringify(f2));
await page.evaluate(() => openProfileModal());
await page.waitForSelector('#profile-modal.open');
const beforeHuge = await page.evaluate(() => state.chatMeta.avatars[state.theirName]);
await page.setInputFiles('#pm-avatar-input', `${IMG}/huge.png`);
await settle(page, 400);
const f2b = await toast();
await page.evaluate(() => closeProfileModal());
check('F2 a picture over 6 MB is refused with the quiet notice, the old photo kept', /6 MB/.test(f2b) && await page.evaluate(b => state.chatMeta.avatars[state.theirName] === b, beforeHuge), f2b);

// ---------- F3 ----------
console.log('\nF3  the chat background');
await page.evaluate(() => openProfileModal());
await page.waitForSelector('#profile-modal.open');
await page.setInputFiles('#pm-bg-input', `${IMG}/wide.png`);
await page.waitForFunction(() => !!(state.chatMeta && state.chatMeta.customBg), null, { timeout: 15000 });
const f3 = await page.evaluate(async () => {
  const img = new Image(); img.src = state.chatMeta.customBg; await img.decode();
  return { w: img.naturalWidth, h: img.naturalHeight, stored: !!(await dbGet(state.chatId)).customBg };
});
check('F3 the background is stored at most 1600 px wide', f3.w === 1600 && f3.h === 800 && f3.stored, JSON.stringify(f3));
page.once('dialog', d => d.dismiss());
await page.click('#pm-bg-clear');
await settle(page, 300);
const keptBg = await page.evaluate(() => !!state.chatMeta.customBg);
page.once('dialog', d => d.accept());
await page.click('#pm-bg-clear');
await settle(page, 400);
const goneBg = await page.evaluate(async () => !state.chatMeta.customBg && !(await dbGet(state.chatId)).customBg);
check('F3 Remove asks first: "no" keeps it, "yes" removes it', keptBg && goneBg, JSON.stringify({ keptBg, goneBg }));
await page.evaluate(() => closeProfileModal());

// ---------- F6 ----------
console.log('\nF6  the "who am I" switcher');
await page.evaluate(() => openUserSwitcher());
await page.waitForSelector('#user-switcher.open');
await settle(page, 100);
await page.keyboard.press('Escape');
await settle(page, 200);
check('F6 Esc closes it', !(await page.evaluate(() => $('user-switcher').classList.contains('open'))));

// ---------- F7 ----------
console.log('\nF7  the gallery');
await page.evaluate(() => openGallery());
await page.waitForSelector('#gallery.open .gal-clickable');
await page.evaluate(() => document.activeElement && document.activeElement.blur());
const focusIdx = () => page.evaluate(() => { const tiles = [...$('gal-body').querySelectorAll('.gal-clickable')]; return tiles.indexOf(document.activeElement); });
await page.keyboard.press('ArrowRight');
const k0 = await focusIdx();
await page.keyboard.press('ArrowRight');
const k1 = await focusIdx();
const cols = await page.evaluate(() => _galCols([...$('gal-body').querySelectorAll('.gal-clickable')]));
await page.keyboard.press('ArrowDown');
const k2 = await focusIdx();
check('F7 arrows move through the tiles (first press picks the first one)', k0 === 0 && k1 === 1 && k2 === Math.min(1 + cols, await page.evaluate(() => $('gal-body').querySelectorAll('.gal-clickable').length - 1)), JSON.stringify({ k0, k1, cols, k2 }));
await page.keyboard.press('Enter');
await page.waitForSelector('#lightbox.open', { timeout: 10000 });
check('F7 Enter opens the photo', true);
await page.keyboard.press('Escape');
await settle(page, 300);
await page.selectOption('#gal-sort', 'type');
await settle(page, 300);
const label = await page.evaluate(() => [...$('gal-body').querySelectorAll('*')].map(e => e.textContent).find(s => /^Photos · \d+$/.test(s.trim())) || '');
check('F7 sorted by type, the group says "Photos · n"', /^Photos · \d+$/.test(label.trim()), label);
await page.click('#gal-select-btn');
await page.click('#gal-select-all');
const sel = await page.evaluate(() => ({ n: gallerySelection.set.size, shown: _currentVisibleGalleryItems().length, label: $('gal-dl-count').textContent }));
check('F7 Select all picks exactly what is shown', sel.n > 0 && sel.n === sel.shown && sel.label === String(sel.n), JSON.stringify(sel));
await page.click('#gal-select-cancel');
await page.evaluate(() => closeGallery());

// ---------- F8 ----------
console.log('\nF8  "Save file" in the message menu');
const photoIdx = await page.evaluate(() => state.messages.findIndex(m => m.attachment && /PHOTO/.test(m.attachment)));
const photoName = await page.evaluate(i => displayFileName(state.messages[i].attachment), photoIdx);
await page.evaluate(i => openMsgMenu(i, 200, 200), photoIdx);
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), menuItem('Save file')]);
check('F8 the file downloads under its own name', dl.suggestedFilename() === photoName, `${dl.suggestedFilename()} vs ${photoName}`);

// ---------- F9 ----------
console.log('\nF9  "Search for …" from a word');
await page.evaluate(() => openWordMenu('basket', 200, 200));
await menuItem('Search for');
await page.waitForFunction(() => state.matches && state.matches.length > 0, null, { timeout: 10000 });
check('F9 it searches the word', await page.evaluate(() => $('search-input').value === 'basket' && state.matches.length > 100));

// ---------- F10 ----------
console.log('\nF10 Memories → Collections → "See them"');
await page.evaluate(async i => { await setCopyHidden(i, true); }, photoIdx);
await page.evaluate(() => openAnalytics('collections'));
await page.waitForSelector('[data-mem-copies="see"]', { timeout: 15000 });
await page.click('[data-mem-copies="see"]');
await page.waitForSelector('#copies-modal.open', { timeout: 10000 });
check('F10 it opens the copies panel on the hidden copies (2026-11-27: the panel replaced the list in My corrections)', await page.evaluate(() => _cp.filter === 'hidden' && document.querySelectorAll('#cp-list .copy-pair-hidden').length === 1));
await page.evaluate(async i => { closeCopiesPanel(); closeAnalytics(); await setCopyHidden(i, false); }, photoIdx);

// ---------- F11 ----------
console.log('\nF11 a dropped folder, read to the bottom');
const f11 = await page.evaluate(async () => {
  const file = (name, path) => ({ isFile: true, isDirectory: false, fullPath: path, file: ok => ok(new File(['x'], name)) });
  const dir = (path, batches) => ({ isFile: false, isDirectory: true, fullPath: path, createReader: () => { let i = 0; return { readEntries: ok => ok(batches[i++] || []) }; } });
  const media = dir('/Chat/media', [[file('a.jpg', '/Chat/media/a.jpg')], [file('b.jpg', '/Chat/media/b.jpg')]]);   // answers in two batches
  const root = dir('/Chat', [[file('_chat.txt', '/Chat/_chat.txt'), media], [file('c.opus', '/Chat/c.opus')]]);
  const out = [];
  await collectEntry(root, out);
  return out.map(n => n.path).sort();
});
check('F11 every file in every sub-folder and batch is found, with its path', JSON.stringify(f11) === JSON.stringify(['Chat/_chat.txt', 'Chat/c.opus', 'Chat/media/a.jpg', 'Chat/media/b.jpg']), JSON.stringify(f11));

// ---------- F12 ----------
console.log('\nF12 the correction sheet names a poll');
const pollIdx = await page.evaluate(() => state.messages.findIndex(m => m.kind === 'poll'));
await page.evaluate(i => openCorrSheet(i), pollIdx);
await page.waitForSelector('#corr-sheet.open');
const f12 = await page.evaluate(() => $('corr-sheet').textContent);
check('F12 "now shown as: Poll"', pollIdx >= 0 && /Poll/.test(f12), f12.slice(0, 160));
await page.evaluate(() => closeCorrSheet());

// ---------- F4 / F5 (a group) ----------
console.log('\nF4  putting a removed person back · F5 the participant filter');
await dropFolder(page, GRP);
await page.waitForFunction(() => state.senders.includes('Di Wu'));
await page.evaluate(() => openProfileModal());
await page.waitForSelector('#profile-modal.open #pm-participants .pp-row');
await page.fill('#pm-participants-search', 'cy');
const rows = await page.evaluate(() => [...$('pm-participants').querySelectorAll('.pp-row')].map(r => r.dataset.sender));
check('F5 typing filters the participants', JSON.stringify(rows) === JSON.stringify(['Cy Lam']), JSON.stringify(rows));
await page.evaluate(() => closeProfileModal());
await page.evaluate(() => removeSenderAsParticipant('Di Wu'));
const removed = await page.evaluate(() => !state.senders.includes('Di Wu'));
await page.evaluate(() => openCorrModal());
await page.waitForSelector('#corr-modal.open');
await page.evaluate(() => [...document.querySelectorAll('#corr-modal .corr-item')].find(r => r.textContent.includes('Di Wu') && r.querySelector('button')).querySelector('button:last-of-type').click());
await page.waitForFunction(() => state.senders.includes('Di Wu'), null, { timeout: 10000 });
const f4 = await page.evaluate(async () => ({ back: state.senders.includes('Di Wu'), stored: ((await dbGet(state.chatId)).removedSenders || []).includes('Di Wu') }));
check('F4 a removed person is put back from My corrections, and that is stored', removed && f4.back && !f4.stored, JSON.stringify({ removed, ...f4 }));
await page.evaluate(() => closeCorrModal());

// ---------- F13 ----------
console.log('\nF13 privacy and errors');
check('F13 zero network requests', net.length === 0, net.slice(0, 3).join(', '));
check('F13 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
