#!/usr/bin/env node
/* ============================================================
   Cached previews (Lai, 2026-10-15: "cache for some time to ensure a fast
   and stable experience later on … viewing thousands of photos"; chose
   "small previews, auto-forgotten"). Synthetic photos only.

     K1  first visit: gallery tiles show small previews (≤ 320 px), kept on
         this device in a database of their own
     K2  second visit (the same .zip): the gallery's tiles unpack nothing —
         every tile is a kept preview
     K3  a reopened chat already knows each seen photo's real shape before
         it is drawn (nothing moves while photos load)
     K4  the photo-copies search the second time decodes nothing and finds
         the same copies
     K5  Settings says what is kept (photos, MB, chats, 30 days, never in a
         backup); "Forget cached previews" removes them all
     K6  a chat not opened for 30 days has its previews forgotten by itself;
         a recent one keeps them
     K7  a backup holds no preview; full photos (full-screen) still come
         from the export at full size
     K8  zero network requests, no page errors

   Usage: node tests/e2e/cache.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { openViewer, loadZip, settle, makeChecker } from './harness.mjs';
import { writeZip } from '../zip-writer.mjs';

const { results, check } = makeChecker();
const DIR = 'tests/out/fx-cache', ZIP = `${DIR}/WhatsApp Chat - Cache.zip`, PAIRS = 24;
const { browser, page, net, errors } = await openViewer();

if (!fs.existsSync(ZIP)) {
  fs.mkdirSync(DIR, { recursive: true });
  const entries = [], lines = [];
  for (let k = 0; k < PAIRS; k++) {
    const [a, b] = await page.evaluate(async k => {
      const c = document.createElement('canvas'); c.width = 1600; c.height = k % 3 ? 1200 : 2000;
      const g = c.getContext('2d');
      for (let i = 0; i < 30; i++) { g.fillStyle = `hsl(${(k * 37 + i * 13) % 360},${40 + (i * 7) % 50}%,${30 + (i * 11 + k) % 50}%)`; g.fillRect((i * 97 + k * 31) % 1500, (i * 61 + k * 17) % 1100, 120 + (i * 13) % 300, 90 + (i * 29) % 200); }
      const enc = async q => { const bl = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); return btoa(String.fromCharCode(...new Uint8Array(await bl.arrayBuffer()))); };
      return [await enc(0.92), await enc(0.6)];
    }, k);
    const d = 1 + Math.floor(k / 8), m = k % 8;
    const n1 = `${String(2 * k + 1).padStart(8, '0')}-PHOTO-2026-03-0${d}-10-0${m}-10.jpg`;
    const n2 = `${String(2 * k + 2).padStart(8, '0')}-PHOTO-2026-03-0${d}-10-0${m}-12.jpg`;
    entries.push({ name: n1, data: Buffer.from(a, 'base64') }, { name: n2, data: Buffer.from(b, 'base64') });
    const who = k % 2 ? 'Ann Lee' : 'Bo Chen';
    lines.push(`[0${d}/03/2026, 10:0${m}:10] ${who}: ‎<attached: ${n1}>`, `[0${d}/03/2026, 10:0${m}:12] ${who}: ‎<attached: ${n2}>`, `[0${d}/03/2026, 10:0${m}:40] ${k % 2 ? 'Bo Chen' : 'Ann Lee'}: lovely ${k}`);
  }
  entries.unshift({ name: '_chat.txt', data: Buffer.from(lines.join('\n') + '\n') });
  fs.writeFileSync(ZIP, writeZip(entries));
}

const openGalleryPhotos = async () => {
  await page.evaluate(() => { window.__z0 = { ...zipStats }; openGallery(); const b = document.querySelector('#gal-filter [data-type="photo"]'); if (b) b.click(); });
  await page.waitForFunction(() => { const imgs = [...document.querySelectorAll('#gallery img.gal-img, #gallery .gal-item img')]; return imgs.length > 0 && imgs.slice(0, 12).every(i => i.complete && i.naturalWidth > 0); }, null, { timeout: 60000 });
  await settle(page, 600);
  return page.evaluate(() => {
    const imgs = [...document.querySelectorAll('#gallery .gal-item img')].filter(i => i.naturalWidth > 0);
    // Counted only while the gallery is open (the chat's own photos are full ones).
    const r = { tiles: imgs.length, widest: Math.max(...imgs.map(i => i.naturalWidth)), extracted: zipStats.extracted - __z0.extracted, peeked: zipStats.peeked - __z0.peeked };
    closeGallery();
    return r;
  });
};

// K1 — first visit.
console.log('\nK1  first visit: small previews are made and kept');
await loadZip(page, ZIP);
await settle(page, 800);
await page.evaluate(() => { state.chatMeta.copyScan = { at: 1, n: 0 }; });   // the search runs in K4, on purpose
const v1 = await openGalleryPhotos();
await page.waitForFunction(async () => (await previewStats()).pics >= 12, null, { timeout: 30000 }).catch(() => {});
const s1 = await page.evaluate(() => previewStats());
check(`K1 gallery tiles are small previews (widest ${v1.widest} px ≤ 320) and are kept (${s1.pics})`, v1.tiles > 0 && v1.widest <= 320 && s1.pics >= Math.min(v1.tiles, 12) && s1.bytes > 0, JSON.stringify({ v1, s1 }));
// The photo-copies search, the first time: it decodes.
const k4a = await page.evaluate(async () => {
  // Start from no kept fingerprints (the background search may have run).
  const db = await _pvOpen();
  await new Promise(r => { const tx = db.transaction('pics', 'readwrite'); tx.objectStore('pics').openCursor().onsuccess = e => { const c = e.target.result; if (c) { const v = { ...c.value }; delete v.g; c.update(v); c.continue(); } }; tx.oncomplete = r; });
  const p0 = zipStats.peeked; _copyThumbs.clear();
  const a = await findPhotoCopies();
  await new Promise(r => setTimeout(r, 800));       // its fingerprints are written
  return { decoded: zipStats.peeked - p0, found: a.length };
});
// The chat itself shows photos at full size and remembers their shapes.
await page.evaluate(async () => { for (let i = 0; i < state.messages.length; i += 6) { await navigateTo(i); await new Promise(r => setTimeout(r, 120)); } });
await settle(page, 2500);

// K2 + K3 — second visit.
console.log('\nK2  second visit: tiles come from the kept previews');
await page.reload();
await page.waitForSelector('#in-zip', { state: 'attached' });
await loadZip(page, ZIP);
const shapes = await page.evaluate(() => ({ known: _mediaShape.size, photos: state.messages.filter(m => m.attachment).length }));
await settle(page, 800);
const v2 = await openGalleryPhotos();
check('K2 the gallery unpacks nothing from the .zip for its tiles the second time', v2.tiles > 0 && v2.extracted === 0 && v2.peeked === 0, JSON.stringify(v2));
check(`K3 the reopened chat already knows the shape of the photos it showed before (${shapes.known} of ${shapes.photos})`, shapes.known >= shapes.photos * 0.9, JSON.stringify(shapes));

// K4 — the photo-copies search, twice.
console.log('\nK4  the photo-copies search remembers');
const k4 = await page.evaluate(async first => {
  _copyThumbs.clear();
  const p1 = zipStats.peeked;
  const b = await findPhotoCopies();
  return { first, second: { decoded: zipStats.peeked - p1, found: b.length } };
}, k4a);
check(`K4 the second search decodes nothing and finds the same ${k4.first.found} copies`, k4.first.found === PAIRS && k4.second.found === PAIRS && k4.second.decoded === 0 && k4.first.decoded > 0, JSON.stringify(k4));

// K6 — forgotten after 30 days unopened (before K5 forgets everything).
console.log('\nK6  forgotten after 30 days unopened');
const k6 = await page.evaluate(async () => {
  const db = await _pvOpen();
  const put = (store, v) => new Promise(r => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).put(v); tx.oncomplete = r; });
  const old = Date.now() - 31 * 86400000;
  await put('chats', { chat: 'an-old-chat', used: old });
  await put('pics', { k: 'an-old-chat\u0001x.jpg\u000110', chat: 'an-old-chat', n: 'x.jpg', blob: new Blob(['x'], { type: 'image/jpeg' }), w: 1, h: 1 });
  const before = await previewStats();
  const n = await forgetPreviews(false);
  const after = await previewStats();
  return { n, before: before.pics, after: after.pics, chats: after.chats };
});
check('K6 a chat unopened for 31 days loses its previews by itself; the open chat keeps its own', k6.n === 1 && k6.after === k6.before - 1 && k6.after > 0, JSON.stringify(k6));

// K7 — backups and full photos.
console.log('\nK7  backups hold no preview; full photos stay full');
const k7 = await page.evaluate(async () => {
  const all = await dbGetAll();
  const json = JSON.stringify(all);
  const item = state.imageList[0];
  await showLightboxAt(0);
  await new Promise(r => setTimeout(r, 600));
  const img = document.querySelector('#lb-content img');
  const w = img ? img.naturalWidth : 0;
  closeLightbox();
  return { backupBytes: json.length, hasPreview: /"blob"|image\/jpeg|"pics"/.test(json), fullWidth: w, file: !!item };
});
check('K7 a backup holds no preview, and the full-screen photo is the full 1600 px photo', !k7.hasPreview && k7.fullWidth === 1600, JSON.stringify(k7));

// K5 — Settings: say what is kept; forget it all.
console.log('\nK5  Settings: what is kept, and forgetting it');
await page.evaluate(() => openSettings('data'));     // Settings in pages: "Your data"
await page.waitForFunction(() => /Small previews of \d+ photos/.test($('preview-line').textContent), null, { timeout: 10000 }).catch(() => {});
const line = await page.evaluate(() => ({ text: $('preview-line').textContent, btn: !$('preview-forget').hidden }));
check('K5 Settings says how many previews, how many MB, that they are never in a backup and go after 30 days', /Small previews of \d+ photos \([\d.]+ MB, \d+ chats?\)/.test(line.text) && /never in a backup/.test(line.text) && /30 days/.test(line.text) && line.btn, line.text);
await page.click('#preview-forget');
await page.waitForFunction(() => /No photo previews kept yet/.test($('preview-line').textContent), null, { timeout: 10000 }).catch(() => {});
const k5 = await page.evaluate(async () => ({ stats: await previewStats(), text: $('preview-line').textContent, btn: $('preview-forget').hidden, toast: $('corr-toast').textContent }));
check('K5 "Forget cached previews" removes them all and says so', k5.stats.pics === 0 && k5.btn && /cached previews forgotten/.test(k5.toast), JSON.stringify(k5));
const zh = await page.evaluate(() => { setLanguage('zh'); const r = [$('preview-forget').textContent.trim(), t('cache.none', { days: 30 })]; setLanguage('en'); closeSettings(); return r; });
check('K5 in Chinese too', zh[0] === '忘记缓存的预览' && /30 天/.test(zh[1]), JSON.stringify(zh));

check('K8 zero network requests', net.length === 0, net.join(', '));
check('K8 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
