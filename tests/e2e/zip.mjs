#!/usr/bin/env node
/* ============================================================
   ZIP suite (real Chromium) — Phase 1, L-04.

   The viewer reads .zip exports with its own built-in reader
   (central directory + DecompressionStream). Every archive here is
   written by tests/zip-writer.mjs (node:zlib), which shares no code
   with the viewer, and the gallery's own ZIP output is verified by
   Python's zipfile module — two independent implementations.

     Z1  Real-sized export as .zip (deflate, folder prefix): same messages
         as the folder; media is NOT extracted at load, only on view
     Z2  STORE + UTF-8 names with spaces/CJK (flag set)
     Z3  Forced ZIP64 records + data descriptors
     Z4  Names without the UTF-8 flag: macOS-style UTF-8 and CP437
     Z5  UTF-16 chat text inside a zip
     Z6  A zip inside a zip (single chat) opens directly
     Z7  Two zips dropped at once → "Which chat?" chooser, switch back and forth
     Z8  A zip of two chat zips → chooser; Z8b a folder of two chat folders
     Z9  Unsupported compression on one media entry → chat still opens
     Z10 Not a zip at all → a clear error, no crash
     Z11 Gallery "Download selected" writes a valid STORE zip (Python-verified)
     Z12 60k-message export with 1,500 media opens from a zip, lazily
   Plus: zero network requests and no page errors in every scenario.

   Usage: node tests/e2e/zip.mjs        (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openViewer, loadFixture, loadZip, dropFiles, waitForChat, makeChecker } from './harness.mjs';
import { writeZip, zipDir } from '../zip-writer.mjs';

const OUT = 'tests/out/zips';
fs.mkdirSync(OUT, { recursive: true });
for (const [dir, flags] of [
  ['tests/out/fx-ios', ['--messages', '3000']],
  ['tests/out/fx-big', ['--messages', '60000', '--media', '1500']],
]) {
  if (!fs.existsSync(dir + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', dir, ...flags], { stdio: 'inherit' });
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/* A tiny iOS-format chat between two people that attaches the given files. */
function miniChat(a, b, attachments, extra = 0) {
  const L = [];
  let min = 0;
  const stamp = () => { const m = min++; return `[6/1/2025, ${9 + Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:00 am]`; };
  L.push(`${stamp()} ${a}: hello from ${a}`);
  L.push(`${stamp()} ${b}: hi ${a}!`);
  for (const f of attachments) L.push(`${stamp()} ${b}: ‎<attached: ${f}>`);
  for (let i = 0; i < extra; i++) L.push(`${stamp()} ${i % 2 ? a : b}: line ${i}`);
  L.push(`${stamp()} ${a}: bye`);
  return L.join('\n') + '\n';
}
const write = (name, buf) => { const p = path.join(OUT, name); fs.writeFileSync(p, buf); return p; };

const { results, check } = makeChecker();
const metrics = {};

/* Run one scenario in a fresh browser and apply the global rules. */
async function scenario(title, fn) {
  console.log('\n' + title);
  const ctx = await openViewer();
  ctx.page.on('dialog', d => d.accept());
  try { await fn(ctx); }
  catch (e) { check(`${title.split(' ')[0]} ran without exception`, false, String(e && e.message || e).split('\n')[0]); }
  check(`${title.split(' ')[0]} zero network requests`, ctx.net.length === 0, ctx.net.join(', '));
  const errs = ctx.errors.filter(e => !/ERR_FILE_NOT_FOUND|net::ERR_FAILED|Failed to load resource/.test(e));
  check(`${title.split(' ')[0]} no page errors`, errs.length === 0, errs.join(' | ').slice(0, 300));
  await ctx.browser.close();
}

const chatInfo = page => page.evaluate(() => ({
  n: state.messages.length,
  senders: state.senders.slice().sort(),
  missing: document.querySelectorAll('#chat-area .media-missing').length,
}));
/* Wait until every chat media element currently mounted has finished loading
   and report how many actually decoded (naturalWidth > 0). */
const mediaLoaded = page => page.waitForFunction(() => {
  const ca = document.getElementById('chat-area').getBoundingClientRect();
  const imgs = [...document.querySelectorAll('#chat-area .media-wrap img, #chat-area .album-tile img')].filter(i => {
    const b = i.getBoundingClientRect();
    return i.getAttribute('src') && b.bottom > ca.top && b.top < ca.bottom;   // lazy images off screen never load
  });
  return imgs.length > 0 && imgs.every(i => i.complete) ? imgs.filter(i => i.naturalWidth > 0).length : false;
}, null, { timeout: 15000 }).then(h => h.jsonValue()).catch(() => 0);

// ---- fixtures ------------------------------------------------------------
const iosZip = write('fx-ios.zip', zipDir('tests/out/fx-ios', { prefix: 'WhatsApp Chat - Alex Tan/' }));
const cjkNames = ['照片 001.jpg', 'IMG 2025-01-06 at 9.00.jpg', '小明的贴纸.webp'];
const storeZip = write('store-utf8.zip', writeZip([
  { name: '_chat.txt', data: miniChat('Alex Tan', 'Mei Ling', cjkNames), method: 'store' },
  ...cjkNames.map(n => ({ name: n, data: PNG, method: 'store' })),
]));
const z64Zip = write('zip64.zip', writeZip([
  { name: '_chat.txt', data: miniChat('Alex Tan', 'Mei Ling', ['a1.jpg', 'a2.jpg']), descriptor: true },
  { name: 'a1.jpg', data: PNG, descriptor: true },
  { name: 'a2.jpg', data: PNG, method: 'store' },
], { zip64: true }));
const legacyZip = write('legacy-names.zip', writeZip([
  { name: '_chat.txt', data: miniChat('Alex Tan', 'Mei Ling', ['café.jpg', '日记.jpg', 'dog.jpg', 'notes.txt']) },
  { name: 'x', nameBytes: Buffer.from([0x63, 0x61, 0x66, 0x82, 0x2e, 0x6a, 0x70, 0x67]), data: PNG },  // "café.jpg" in CP437
  { name: '日记.jpg', data: PNG, utf8Flag: false },                                                  // UTF-8 bytes, no flag (macOS)
  { name: 'Media\\dog.jpg', data: PNG },                                                            // Windows-style separator
  { name: 'notes.txt', data: 'a shared text document' },                                             // a .txt attachment, not the chat
  { name: '__MACOSX/._日记.jpg', data: 'resource fork' },                                             // macOS junk, ignored
]));
const utf16 = Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(miniChat('张伟', 'Lily', [], 3), 'utf16le')]);
const utf16Zip = write('utf16.zip', writeZip([{ name: 'WhatsApp Chat with 张伟.txt', data: utf16 }]));
const chatA = writeZip([{ name: '_chat.txt', data: miniChat('Ana', 'Ben', ['a.jpg'], 4) }, { name: 'a.jpg', data: PNG }]);
const chatB = writeZip([{ name: '_chat.txt', data: miniChat('Cleo', 'Dan', ['b.jpg'], 8) }, { name: 'b.jpg', data: PNG, method: 'store' }]);
const zipA = write('WhatsApp Chat - Ana.zip', chatA);
const zipB = write('WhatsApp Chat - Cleo.zip', chatB);
const nestedOne = write('nested-one.zip', writeZip([{ name: 'WhatsApp Chat - Ana.zip', data: chatA }]));
const nestedTwo = write('nested-two.zip', writeZip([
  { name: 'exports/WhatsApp Chat - Ana.zip', data: chatA },
  { name: 'exports/WhatsApp Chat - Cleo.zip', data: chatB, method: 'store' },
]));
const multiDir = path.join(OUT, 'multi-folder');
fs.rmSync(multiDir, { recursive: true, force: true });
for (const [sub, a, b, img] of [['WhatsApp Chat - Ana', 'Ana', 'Ben', 'a.jpg'], ['WhatsApp Chat - Cleo', 'Cleo', 'Dan', 'b.jpg']]) {
  fs.mkdirSync(path.join(multiDir, sub), { recursive: true });
  fs.writeFileSync(path.join(multiDir, sub, '_chat.txt'), miniChat(a, b, [img], 4));
  fs.writeFileSync(path.join(multiDir, sub, img), PNG);
}
const badMethodZip = write('bad-method.zip', writeZip([
  { name: '_chat.txt', data: miniChat('Alex Tan', 'Mei Ling', ['ok.jpg', 'weird.jpg']) },
  { name: 'ok.jpg', data: PNG },
  { name: 'weird.jpg', data: PNG, method: 99 },
]));
const notZip = write('not-a-zip.zip', Buffer.from('this is not a zip file at all, just text pretending'));
const bigZip = path.join(OUT, 'fx-big.zip');
if (!fs.existsSync(bigZip) || fs.statSync(bigZip).mtimeMs < fs.statSync('tests/out/fx-big/_chat.txt').mtimeMs) {
  fs.writeFileSync(bigZip, zipDir('tests/out/fx-big', { prefix: 'WhatsApp Chat - Alex Tan/' }));
}

// ---- scenarios -------------------------------------------------------------
let folderCount = 0, folderMissing = -1;
await scenario('Z1 export as .zip (deflate, folder prefix)', async ({ browser, page }) => {
  const folderPage = await browser.newPage();
  await folderPage.goto(page.url());
  await loadFixture(folderPage, 'tests/out/fx-ios');
  folderCount = await folderPage.evaluate(() => state.messages.length);
  folderMissing = (await chatInfo(folderPage)).missing;   // "<Media omitted>" lines are in the fixture on purpose
  await folderPage.close();
  const mediaFiles = fs.readdirSync('tests/out/fx-ios').length - 1;
  const ms = await loadZip(page, iosZip);
  metrics.iosZipLoadMs = ms;
  const info = await chatInfo(page);
  check('Z1 same message count as the folder', info.n === folderCount && info.n > 0, `zip=${info.n} folder=${folderCount}`);
  const st = await page.evaluate(() => ({ ...zipStats, mounted: document.querySelectorAll('#chat-area [data-mounted="1"]').length }));
  check('Z1 media not extracted at load (only what is on screen)', st.extracted <= st.mounted + 1 && st.extracted < mediaFiles / 4,
    `extracted=${st.extracted} mounted=${st.mounted} mediaInZip=${mediaFiles}`);
  check('Z1 same media placeholders as the folder', info.missing === folderMissing, `zip=${info.missing} folder=${folderMissing}`);
  // Jump to the first photo (none sits near the newest messages) — it is
  // extracted only now, when it scrolls into view.
  const before = await page.evaluate(() => zipStats.extracted);
  await page.evaluate(() => navigateTo(state.messages.findIndex(m => m.attachment && /PHOTO.*\.jpg$/.test(m.attachment) && hasMedia(m.attachment))));
  const shown = await mediaLoaded(page);
  const after = await page.evaluate(() => zipStats.extracted);
  check('Z1 a photo decodes from the zip when it comes into view', shown > 0 && after > before, `decoded=${shown} extracted ${before}→${after}`);
});

await scenario('Z2 STORE + UTF-8 names', async ({ page }) => {
  await loadZip(page, storeZip);
  const info = await chatInfo(page);
  check('Z2 opens', info.n >= 6, JSON.stringify(info));
  check('Z2 CJK/space file names resolve', info.missing === 0 && (await mediaLoaded(page)) === cjkNames.length, `missing=${info.missing}`);
});

await scenario('Z3 forced ZIP64 + data descriptors', async ({ page }) => {
  await loadZip(page, z64Zip);
  const info = await chatInfo(page);
  check('Z3 opens', info.n >= 5, JSON.stringify(info));
  check('Z3 media resolves', info.missing === 0 && (await mediaLoaded(page)) === 2, `missing=${info.missing}`);
});

await scenario('Z4 names without the UTF-8 flag (macOS UTF-8, CP437)', async ({ page }) => {
  await loadZip(page, legacyZip);
  const info = await chatInfo(page);
  check('Z4 opens', info.n >= 5, JSON.stringify(info));
  check('Z4 café.jpg (CP437), 日记.jpg (unflagged UTF-8), Media\\dog.jpg resolve', info.missing === 0 && (await mediaLoaded(page)) === 3, `missing=${info.missing}`);
  check('Z4 a .txt attachment is a file, not a second chat', !(await page.evaluate(() => document.getElementById('chat-chooser').classList.contains('open')))
    && (await page.locator('#chat-area .media-file', { hasText: 'notes.txt' }).count()) === 1);
});

await scenario('Z5 UTF-16 chat text inside a zip', async ({ page }) => {
  await loadZip(page, utf16Zip);
  const info = await chatInfo(page);
  check('Z5 decodes UTF-16 with BOM', info.senders.includes('张伟') && info.senders.includes('Lily'), JSON.stringify(info));
});

await scenario('Z6 zip inside a zip (one chat)', async ({ page }) => {
  await loadZip(page, nestedOne);
  const info = await chatInfo(page);
  check('Z6 opens the inner chat directly', JSON.stringify(info.senders) === '["Ana","Ben"]' && info.missing === 0, JSON.stringify(info));
  check('Z6 no chooser for a single chat', !(await page.evaluate(() => document.getElementById('chat-chooser').classList.contains('open'))));
});

const chooserNames = page => page.$$eval('#chat-chooser.open .cc-item:not(.cc-combine) .cc-name', els => els.map(e => e.textContent.trim()));
const pick = async (page, label) => {
  await page.locator('#chat-chooser.open .cc-item', { hasText: label }).first().click();
  await waitForChat(page);
};

await scenario('Z7 two zips dropped → chooser', async ({ page }) => {
  await dropFiles(page, [{ name: path.basename(zipA), path: zipA }, { name: path.basename(zipB), path: zipB }]);
  await page.waitForSelector('#chat-chooser.open .cc-item', { timeout: 15000 });
  const names = await chooserNames(page);
  check('Z7 chooser lists both chats', names.length === 2 && names.some(n => /Ana/.test(n)) && names.some(n => /Cleo/.test(n)), JSON.stringify(names));
  await pick(page, 'Cleo');
  let info = await chatInfo(page);
  check('Z7 picked chat opens with its own media', JSON.stringify(info.senders) === '["Cleo","Dan"]' && info.missing === 0, JSON.stringify(info));
  // "Switch chat" is in the ⚙ menu (2026-10-16), shown only when the drop had more than one chat.
  await page.click('#refresh-menu-btn');
  check('Z7 "Switch chat" is in the ⚙ menu', await page.isVisible('#refresh-dropdown [data-proxy="switch-chat-btn"]'));
  await page.click('#refresh-dropdown [data-proxy="switch-chat-btn"]');
  await page.waitForSelector('#chat-chooser.open .cc-item');
  await pick(page, 'Ana');
  info = await chatInfo(page);
  check('Z7 switching back opens the other chat', JSON.stringify(info.senders) === '["Ana","Ben"]' && info.missing === 0, JSON.stringify(info));
  check('Z7 media of the re-opened chat decodes', (await mediaLoaded(page)) === 1);
});

await scenario('Z8 zip of two chat zips', async ({ page }) => {
  await loadZip(page, nestedTwo, { waitChat: false });
  await page.waitForSelector('#chat-chooser.open .cc-item', { timeout: 15000 });
  check('Z8 zip-of-zips → chooser with 2 chats', (await chooserNames(page)).length === 2, JSON.stringify(await chooserNames(page)));
  await pick(page, 'Cleo');
  check('Z8 STORE inner zip opens', JSON.stringify((await chatInfo(page)).senders) === '["Cleo","Dan"]');
});

await scenario('Z8b folder of two chat folders', async ({ page }) => {
  await page.setInputFiles('#in-folder', path.resolve(multiDir));
  await page.waitForSelector('#chat-chooser.open .cc-item', { timeout: 15000 });
  const names = await chooserNames(page);
  check('Z8 folder with two chat folders → chooser named after folders', names.length === 2 && names.some(n => /Ana/.test(n)), JSON.stringify(names));
  await pick(page, 'Ana');
  const info = await chatInfo(page);
  check('Z8 folder chat keeps its own media', JSON.stringify(info.senders) === '["Ana","Ben"]' && info.missing === 0, JSON.stringify(info));
});

await scenario('Z9 unsupported compression on one entry', async ({ page }) => {
  await loadZip(page, badMethodZip);
  const info = await chatInfo(page);
  check('Z9 chat still opens', info.n >= 5, JSON.stringify(info));
  await page.waitForFunction(() => document.querySelectorAll('#chat-area .media-missing').length === 1, null, { timeout: 10000 }).catch(() => {});
  const after = await chatInfo(page);
  check('Z9 only the unsupported entry is shown as missing', after.missing === 1, JSON.stringify(after));
});

await scenario('Z10 not a zip', async ({ page }) => {
  await loadZip(page, notZip, { waitChat: false });
  const msg = await page.waitForSelector('.load-error', { timeout: 10000 }).then(h => h.textContent()).catch(() => '');
  check('Z10 shows a clear error', msg.length > 10, msg);
});

await scenario('Z11 gallery "Download selected" → valid ZIP', async ({ page }) => {
  await loadZip(page, iosZip);
  await page.evaluate(() => {
    window.__saved = null;
    window.showSaveFilePicker = async (opts) => ({
      createWritable: async () => ({
        write: async (blob) => {
          const b = new Uint8Array(await blob.arrayBuffer());
          let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
          window.__saved = { name: opts.suggestedName, b64: btoa(s) };
        },
        close: async () => {},
      }),
    });
  });
  await page.click('#gallery-btn');
  await page.waitForSelector('#gal-body .gal-clickable');
  await page.click('#gal-select-btn');
  const tiles = page.locator('#gal-body img.gal-clickable');
  const picked = [];
  for (let i = 0; i < 3; i++) { await tiles.nth(i).click(); picked.push(await tiles.nth(i).getAttribute('data-fname')); }
  await page.click('#gal-download-zip');
  const saved = await page.waitForFunction(() => window.__saved, null, { timeout: 20000 }).then(h => h.jsonValue());
  const outZip = write('gallery-download.zip', Buffer.from(saved.b64, 'base64'));
  let py = '';
  try {
    py = execFileSync('python3', ['-c',
      'import zipfile,sys,json; z=zipfile.ZipFile(sys.argv[1]); bad=z.testzip(); ' +
      'print(json.dumps({"bad":bad,"names":z.namelist(),"methods":[i.compress_type for i in z.infolist()],"sizes":[len(z.read(n)) for n in z.namelist()]}))',
      outZip]).toString();
  } catch (e) { py = JSON.stringify({ error: String(e.message).slice(0, 200) }); }
  const r = JSON.parse(py);
  check('Z11 Python zipfile reads it with valid CRCs', r.bad === null && Array.isArray(r.names), py.trim());
  check('Z11 contains exactly the 3 selected files, STORE', r.names && r.names.length === 3 && r.methods.every(m => m === 0)
    && picked.every(p => r.names.includes(p)) && r.sizes.every(s => s === PNG.length), JSON.stringify({ picked, ...r }));
  check('Z11 suggested name ends in .zip', /\.zip$/.test(saved.name), saved.name);
});

await scenario('Z12 60k messages + 1,500 media from a zip', async ({ page }) => {
  const ms = await loadZip(page, bigZip, { timeout: 300000 });
  metrics.bigZipLoadMs = ms;
  const st = await page.evaluate(() => ({ n: state.messages.length, ...zipStats }));
  metrics.bigZipExtractedAtLoad = st.extracted;
  check('Z12 opens', st.n > 50000, `messages=${st.n} in ${ms} ms`);
  check('Z12 extracts only a handful of entries at load', st.extracted < 60, `extracted=${st.extracted} of ${st.entries}`);
  metrics.bigZipHeapMB = await page.evaluate(() => performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null);
});

console.log('\nmetrics:', JSON.stringify(metrics));
const failed = results.filter(r => !r.ok);
console.log(`${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
