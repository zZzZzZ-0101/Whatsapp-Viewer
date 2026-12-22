#!/usr/bin/env node
/* ============================================================
   test:upgrades — end-to-end verification of Batch 1 & Batch 2 upgrades:
     U1  CSS Custom Highlight API preserves *bold* and <a href> links
     U2  Search 2.0 operators (from:, has:, before:, after:, is:bookmarked,
         AND, "phrase", -exclude, OR), date-range panel filters, BM25 sort
     U3  OpenCC Simplified ⇄ Traditional Chinese search & accented suggestions
     U4  Time River search heatmap lights matching months & jumps on click
     U5  Cross-chat search across kept chats in #cl-cross & jump-to-hit
     U6  Jump history stack (Alt+← / Alt+→) & "Back to reply" pill
     U7  CJK word count in Numbers, dir="auto", GIF .mp4 inline loop
     U8  Voice Note Player 2.0 (32-bar waveform, speed cycle, mini-player)
     U9  Lightbox 2.0 (zoom, rotate, reset, pure-JS JPEG EXIF, filmstrip)
     U10 Gallery Justified layout toggle, multi-year jump bar, Shift+Click
     U11 Zero network requests, no page errors

   Usage: node tests/e2e/upgrades.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { openViewer, loadFixture, dropFiles, waitForChat, settle, makeChecker } from './harness.mjs';

const { results, check } = makeChecker();

const VALID_JPG_B64 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAAEAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDFooorkPhD/9k=';

/* Build a tiny valid 4x4 JPEG with a real APP1 EXIF segment containing
   Make="TestCam", Model="X100", DateTimeOriginal="2025:05:10 14:30:00",
   ExposureTime=1/125, FNumber=2/1, ISO=200, FocalLength=35/1. */
function makeJpegWithExif() {
  const base = Buffer.from(VALID_JPG_B64, 'base64');
  // Build TIFF little-endian EXIF payload
  const parts = [];
  const tiff = Buffer.alloc(512);
  let dv = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  // TIFF header: "II", 42, offset to IFD0 = 8
  tiff.write('II', 0, 'ascii');
  dv.setUint16(2, 42, true);
  dv.setUint32(4, 8, true);

  // IFD0 at offset 8: 3 entries (Make, Model, ExifIFD) -> 2 + 3*12 + 4 = 42 bytes -> ends at 50
  const ifd0Off = 8;
  dv.setUint16(ifd0Off, 3, true);
  let dataOff = 180;
  const writeAscii = (str) => {
    const off = dataOff;
    tiff.write(str + '\0', off, 'ascii');
    dataOff += str.length + 1;
    return [off, str.length + 1];
  };
  const writeRat = (n, d) => {
    const off = dataOff;
    dv.setUint32(off, n, true);
    dv.setUint32(off + 4, d, true);
    dataOff += 8;
    return off;
  };
  const putEntry = (baseOff, idx, tag, type, cnt, val) => {
    const o = baseOff + 2 + idx * 12;
    dv.setUint16(o, tag, true);
    dv.setUint16(o + 2, type, true);
    dv.setUint32(o + 4, cnt, true);
    if (type === 3 && cnt === 1) dv.setUint16(o + 8, val, true);
    else dv.setUint32(o + 8, val, true);
  };

  const [makeOff, makeLen] = writeAscii('TestCam');
  const [modelOff, modelLen] = writeAscii('X100');
  const exifIfdOff = 60;
  putEntry(ifd0Off, 0, 0x010F, 2, makeLen, makeOff);
  putEntry(ifd0Off, 1, 0x0110, 2, modelLen, modelOff);
  putEntry(ifd0Off, 2, 0x8769, 4, 1, exifIfdOff);
  dv.setUint32(ifd0Off + 2 + 3 * 12, 0, true);

  // ExifIFD at offset 60: 5 entries
  dv.setUint16(exifIfdOff, 5, true);
  const [dtOff, dtLen] = writeAscii('2025:05:10 14:30:00');
  const expOff = writeRat(1, 125);
  const fnOff = writeRat(2, 1);
  const flOff = writeRat(35, 1);
  putEntry(exifIfdOff, 0, 0x829A, 5, 1, expOff);
  putEntry(exifIfdOff, 1, 0x829D, 5, 1, fnOff);
  putEntry(exifIfdOff, 2, 0x8827, 3, 1, 200);
  putEntry(exifIfdOff, 3, 0x9003, 2, dtLen, dtOff);
  putEntry(exifIfdOff, 4, 0x920A, 5, 1, flOff);
  dv.setUint32(exifIfdOff + 2 + 5 * 12, 0, true);

  const tiffUsed = tiff.subarray(0, dataOff);
  const exifHdr = Buffer.from('Exif\0\0', 'ascii');
  const app1Len = 2 + exifHdr.length + tiffUsed.length;
  const app1 = Buffer.alloc(4);
  app1.writeUInt16BE(0xFFE1, 0);
  app1.writeUInt16BE(app1Len, 2);
  parts.push(base.subarray(0, 2), app1, exifHdr, tiffUsed, base.subarray(2));
  return Buffer.concat(parts);
}

/* Tiny valid 0.25s mono PCM WAV (8 kHz, 16-bit) so Web Audio decodes cleanly. */
function makeWav() {
  const sr = 8000, n = 2000;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(Math.sin(i * 0.25) * 12000), 44 + i * 2);
  }
  return buf;
}

const DIR_A = 'tests/out/fx-upgrades-a';
const DIR_B = 'tests/out/fx-upgrades-b';
fs.rmSync(DIR_A, { recursive: true, force: true });
fs.rmSync(DIR_B, { recursive: true, force: true });
fs.mkdirSync(DIR_A, { recursive: true });
fs.mkdirSync(DIR_B, { recursive: true });

// Write synthetic media into DIR_A
const jpgExif = makeJpegWithExif();
const jpgPlain = Buffer.from(VALID_JPG_B64, 'base64');
fs.writeFileSync(`${DIR_A}/IMG-20240310-WA0001.jpg`, jpgPlain);
fs.writeFileSync(`${DIR_A}/IMG-20250510-WA0002.jpg`, jpgExif);
fs.writeFileSync(`${DIR_A}/IMG-20250511-WA0003.jpg`, jpgPlain);
fs.writeFileSync(`${DIR_A}/PTT-20250512-WA0004.wav`, makeWav());
fs.writeFileSync(`${DIR_A}/VID-20250512-WA0005-GIF.mp4`, Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex'));

const linesA = [
  '[10/03/2024, 09:00:00] Alice: <attached: IMG-20240310-WA0001.jpg>',
  '[10/03/2024, 09:05:00] Alice: morning coffee at the old place',
  '[10/03/2024, 09:06:00] Bob: I prefer decaf coffee usually',
  '[10/03/2024, 09:07:00] Alice: latte is great too',
  '[10/03/2024, 09:08:00] Bob: matcha beats everything',
  '[10/03/2024, 09:10:00] Alice: espresso once',
  '[10/03/2024, 09:11:00] Bob: espresso espresso espresso triple shot',
  '[10/03/2024, 09:12:00] Alice: 今天我們一起學習繁體中文語法真的很有趣',
  '[10/03/2024, 09:13:00] Bob: 这个简体中文软件开发得非常好用',
  '[10/03/2024, 09:14:00] Alice: Meet at the café soon',
  '[10/03/2024, 09:15:00] Bob: Meet at the café tomorrow',
  '[10/03/2024, 09:16:00] Alice: Another café recommendation',
  '[10/03/2024, 09:17:00] Alice: Unique cross-chat secret phrase pineapple-aurora',
];
// Add 45 messages on 15/08/2024 (forms a burst day with distinctive topic
// "stargazing telescope" for U12, and gives jump distance >= 15 for U6 history stack)
const burstPhrases = [
  'watching the sky tonight', 'did you see that', 'pretty clear outside',
  'grab a blanket too', 'looks amazing right now', 'so quiet out here',
];
for (let i = 0; i < 45; i++) {
  const topic = i < 24 ? ' stargazing telescope' : '';
  linesA.push(`[15/08/2024, 12:${String(i).padStart(2, '0')}:00] ${i % 2 ? 'Bob' : 'Alice'}: ${burstPhrases[i % burstPhrases.length]}${topic} ${i}`);
}
linesA.push(
  '[10/05/2025, 14:30:00] Alice: <attached: IMG-20250510-WA0002.jpg>',
  '[11/05/2025, 15:00:00] Bob: <attached: IMG-20250511-WA0003.jpg>',
  '[12/05/2025, 16:00:00] Alice: <attached: PTT-20250512-WA0004.wav>',
  '[12/05/2025, 16:02:00] Bob: <attached: VID-20250512-WA0005-GIF.mp4>',
  '[12/05/2025, 16:05:00] Alice: Grab *bold coffee* and check https://example.com/coffee today',
  '[12/05/2025, 16:06:00] Bob: morning coffee at the new café',
  '[12/05/2025, 16:06:10] Bob: > latte is great too\nOat milk version is the best!',
  '[12/05/2025, 16:06:20] Alice: > latte is great too\nTotally agree on oat milk!',
  '[12/05/2025, 16:07:00] Alice: > morning coffee at the old place\nThat was such a good morning!'
);
fs.writeFileSync(`${DIR_A}/_chat.txt`, linesA.join('\n') + '\n');

const linesB = [
  '[01/06/2025, 10:00:00] Carol: Hey there from another chat',
  '[01/06/2025, 10:01:00] Dave: Talking about hiking and mountains',
];
fs.writeFileSync(`${DIR_B}/_chat.txt`, linesB.join('\n') + '\n');

const { browser, page, net, errors } = await openViewer();
await loadFixture(page, DIR_A);
await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
await page.waitForFunction(() => !!state.trigramIndex && !!state.wordFreq, null, { timeout: 30000 });
await settle(page, 600);

const search = q => page.evaluate(async q => {
  $('search-input').value = q;
  doSearch(q);
  await new Promise(r => setTimeout(r, 350));
  return state.matches.map(i => state.messages[i].text || state.messages[i].attachment || '');
}, q);

// ---------- U1: CSS Custom Highlight API preserves *bold* & <a> ----------
const u1 = await page.evaluate(async () => {
  $('search-input').value = 'coffee';
  doSearch('coffee');
  await new Promise(r => setTimeout(r, 400));
  const richIdx = state.messages.findIndex(m => (m.text || '').includes('*bold coffee*'));
  const pos = state.matches.indexOf(richIdx);
  if (pos >= 0) await goToMatch(pos);
  await new Promise(r => setTimeout(r, 300));
  const row = state.messageEls[richIdx];
  const strong = row && row.querySelector('.msg-text strong');
  const link = row && row.querySelector('.msg-text a[href]');
  const domHl = row && row.querySelector('.highlight');
  const curRanges = window.CSS && CSS.highlights && CSS.highlights.get('wa-search-current')
    ? [...CSS.highlights.get('wa-search-current')].map(r => r.toString()) : [];
  const allCount = window.CSS && CSS.highlights && CSS.highlights.get('wa-search-all')
    ? CSS.highlights.get('wa-search-all').size : 0;
  return { strong: strong && strong.textContent, href: link && link.href, domHl: !!domHl, curRanges, allCount };
});
check('U1 CSS Custom Highlight API preserves *bold* and clickable <a> links and paints multiple matches',
  u1.strong === 'bold coffee' && u1.href === 'https://example.com/coffee' && !u1.domHl &&
  u1.curRanges.length >= 2 && u1.curRanges.every(x => x.toLowerCase() === 'coffee') && u1.allCount >= 3,
  JSON.stringify(u1));

// ---------- U2: Search 2.0 operators, date range panel, BM25 sort ----------
await page.evaluate(() => {
  const idx = state.messages.findIndex(m => (m.text || '').includes('matcha'));
  if (idx >= 0) toggleBookmark(idx);
});
const u2 = {
  fromAlice: (await search('from:Alice coffee')).length,
  hasPhoto: (await search('has:photo')).length,
  hasVoice: (await search('has:voice')).length,
  hasLink: (await search('has:link')).length,
  before2024: (await search('before:2024-06-01 coffee')).length,
  after2025: (await search('after:2025-01-01 coffee')).length,
  bookmarked: (await search('is:bookmarked')).length,
  phrase: (await search('"morning coffee"')).length,
  exclude: (await search('coffee -decaf')).length,
  orOp: (await search('latte OR matcha')).length,
};
const u2Bm25 = await page.evaluate(async () => {
  $('search-input').value = 'espresso';
  doSearch('espresso');
  await new Promise(r => setTimeout(r, 350));
  state.searchPanelSort = 'relevant';
  buildSearchPanelView();
  return state.searchPanelMatchesView.map(i => state.messages[i].text);
});
const u2PanelDate = await page.evaluate(async () => {
  $('search-input').value = 'coffee';
  doSearch('coffee');
  await new Promise(r => setTimeout(r, 350));
  state.searchPanelFilterFrom = '2025-01-01';
  state.searchPanelFilterTo = '2025-12-31';
  buildSearchPanelView();
  const n = state.searchPanelMatchesView.length;
  state.searchPanelFilterFrom = '';
  state.searchPanelFilterTo = '';
  state.searchPanelSort = 'newest';
  return n;
});
check('U2 Search 2.0 operators (from:, has:, before:, after:, is:bookmarked, "phrase", -exclude, OR) work',
  u2.fromAlice === 2 && u2.hasPhoto === 3 && u2.hasVoice === 1 && u2.hasLink === 1 &&
  u2.before2024 === 2 && u2.after2025 === 2 && u2.bookmarked === 1 &&
  u2.phrase === 2 && u2.exclude === 3 && u2.orOp === 2,
  JSON.stringify(u2));
check('U2 BM25 relevant sort ranks higher-TF message first and date-range panel filter narrows results',
  u2Bm25.length === 2 && u2Bm25[0].includes('triple shot') && u2PanelDate === 2,
  JSON.stringify({ u2Bm25, u2PanelDate }));

// ---------- U3: OpenCC T2S/S2T & accented suggestions ----------
const u3 = {
  simpFindsTrad: (await search('繁体中文')).length,
  tradFindsSimp: (await search('簡體中文軟件')).length,
  exactTrad: (await search('學習繁體')).length,
};
const u3Acc = await page.evaluate(async () => {
  const hasFolded = !!(state.wordFreq && state.wordFreq.get('cafe') >= 3);
  const ac = getSuggestions('caf').map(x => x.text || x.word || x);
  const didYouMean = searchSuggestions('cfae', 3).map(x => x.w);
  return { hasFolded, ac, didYouMean };
});
check('U3 OpenCC Simplified ⇄ Traditional Chinese search matches both ways',
  u3.simpFindsTrad === 1 && u3.tradFindsSimp === 1 && u3.exactTrad === 1,
  JSON.stringify(u3));
check('U3 Accented words are indexed folded for both autocomplete and "Did you mean…?"',
  u3Acc.hasFolded && u3Acc.ac.some(w => String(w).includes('cafe')) && u3Acc.didYouMean.includes('cafe'),
  JSON.stringify(u3Acc));

// ---------- U4: Time River search heatmap ----------
const u4 = await page.evaluate(async () => {
  buildRiver();
  $('search-input').value = 'coffee';
  doSearch('coffee');
  await new Promise(r => setTimeout(r, 350));
  const host = $('tl-river');
  const hasSearch = host.classList.contains('has-search');
  const lit = [...host.querySelectorAll('.tl-bar.has-hits')];
  const litCount = lit.length;
  if (lit.length) lit[0].click();
  await new Promise(r => setTimeout(r, 300));
  const jumpedMatch = state.currentMatch;
  $('search-input').value = '';
  doSearch('');
  await new Promise(r => setTimeout(r, 200));
  const cleared = !host.classList.contains('has-search') && host.querySelectorAll('.tl-bar.has-hits').length === 0;
  return { hasSearch, litCount, jumpedMatch, cleared };
});
check('U4 Time River search heatmap lights matching months, jumps on click, and clears',
  u4.hasSearch && u4.litCount === 2 && u4.jumpedMatch === 0 && u4.cleared,
  JSON.stringify(u4));

// ---------- U6: Jump history stack (Alt+← / Alt+→) & Back-to-reply pill ----------
const u6 = await page.evaluate(async () => {
  resetNavHistory();
  await navigateTo(state.messages.length - 1);
  await new Promise(r => setTimeout(r, 250));
  const startTop = getTopVisibleMsgIdx();
  await navigateTo(2);
  await new Promise(r => setTimeout(r, 250));
  const afterJump = getTopVisibleMsgIdx();
  return { startTop, afterJump, stackLen: _navHist.stack.length };
});
await page.keyboard.press('Alt+ArrowLeft');
await settle(page, 400);
const u6Back = await page.evaluate(() => getTopVisibleMsgIdx());
await page.keyboard.press('Alt+ArrowRight');
await settle(page, 400);
const u6Fwd = await page.evaluate(() => getTopVisibleMsgIdx());
check('U6 Alt+ArrowLeft / Alt+ArrowRight navigate jump history stack',
  u6.stackLen >= 2 && u6Back > u6.afterJump + 10 && u6Fwd < u6Back - 10,
  JSON.stringify({ u6, u6Back, u6Fwd }));

const u6Reply = await page.evaluate(async () => {
  const replyIdx = state.messages.length - 1;
  await navigateTo(replyIdx);
  await new Promise(r => setTimeout(r, 250));
  const row = state.messageEls[replyIdx];
  const q = row && row.querySelector('.quoted.clickable');
  if (!q) return { hasQuote: false };
  q.click();
  await new Promise(r => setTimeout(r, 350));
  const pill = $('chat-back-pill');
  const shown = pill && !pill.hidden;
  const label = pill && pill.querySelector('.cbp-label').textContent;
  pill.click();
  await new Promise(r => setTimeout(r, 350));
  const returnedIdx = getTopVisibleMsgIdx();
  return { hasQuote: true, shown, label, hiddenAfter: pill.hidden, returnedNearReply: returnedIdx > 20 };
});
check('U6 Clicking a quoted reply shows "Back to reply" pill and returns on click',
  u6Reply.hasQuote && u6Reply.shown && /reply/i.test(u6Reply.label) && u6Reply.hiddenAfter && u6Reply.returnedNearReply,
  JSON.stringify(u6Reply));

// ---------- U7: CJK word count, dir="auto", GIF .mp4 inline loop ----------
const u7 = await page.evaluate(async () => {
  const cjkCount = _countWords('今天我們一起學習繁體中文語法真的很有趣');
  const latCount = _countWords('hello world test');
  await navigateTo(state.messages.length - 1);
  await new Promise(r => setTimeout(r, 400));
  const dirAuto = document.querySelectorAll('.msg-text[dir="auto"]').length > 0;
  const gifBox = document.querySelector('.media-gif-box');
  const gifBadge = gifBox && gifBox.querySelector('.gif-badge');
  const gifVid = gifBox && gifBox.querySelector('video');
  return {
    cjkCount,
    latCount,
    dirAuto,
    hasGif: !!gifBox && gifBadge && gifBadge.textContent === 'GIF' && gifVid && gifVid.muted && gifVid.loop,
  };
});
check('U7 CJK word count segments Han words, messages set dir="auto", and GIF .mp4 renders inline loop',
  u7.cjkCount >= 5 && u7.latCount === 3 && u7.dirAuto && u7.hasGif,
  JSON.stringify(u7));

// ---------- U8: Voice Note Player 2.0 ----------
const u8 = await page.evaluate(async () => {
  const vn = document.querySelector('.vn-player');
  if (!vn) return { mounted: false };
  const bars = vn.querySelectorAll('.vn-bar').length;
  const speed = vn.querySelector('.vn-speed');
  const r0 = speed.textContent;
  speed.click();
  const r1 = speed.textContent;
  speed.click();
  const r2 = speed.textContent;
  speed.click();
  const r3 = speed.textContent;
  vn.querySelector('.vn-play').click();
  await new Promise(r => setTimeout(r, 350));
  const miniShown = !$('voice-mini-bar').hidden;
  $('vn-mini-close').click();
  await new Promise(r => setTimeout(r, 150));
  const miniClosed = $('voice-mini-bar').hidden;
  return { mounted: true, bars, rates: [r0, r1, r2, r3], miniShown, miniClosed };
});
check('U8 Voice Note Player 2.0 renders 32-bar waveform, cycles 1×/1.5×/2×, and controls floating mini-player',
  u8.mounted && u8.bars === 32 && u8.rates.join(',') === '1×,1.5×,2×,1×' && u8.miniShown && u8.miniClosed,
  JSON.stringify(u8));

// ---------- U9: Lightbox 2.0 (zoom, rotate, EXIF drawer, filmstrip) ----------
const u9 = await page.evaluate(async () => {
  openLightboxFor('IMG-20250510-WA0002.jpg');
  await new Promise(r => setTimeout(r, 300));
  const thumbs = document.querySelectorAll('#lb-strip .lb-thumb').length;
  $('lb-zoom-in').click();
  const zoomedPct = $('lb-zoom-reset').textContent;
  $('lb-rotate').click();
  const rotTransform = document.querySelector('#lb-content img').style.transform;
  $('lb-exif-btn').click();
  await new Promise(r => setTimeout(r, 300));
  const exifText = $('lb-exif').hidden ? '' : $('lb-exif').textContent;
  $('lb-zoom-reset').click();
  const resetPct = $('lb-zoom-reset').textContent;
  closeLightbox();
  return { thumbs, zoomedPct, rotTransform, exifText, resetPct };
});
check('U9 Lightbox 2.0 zooms, rotates, resets, shows filmstrip, and parses JPEG EXIF offline',
  u9.thumbs === 3 && u9.zoomedPct === '135%' && u9.rotTransform.includes('rotate(90deg)') &&
  u9.resetPct === '100%' && u9.exifText.includes('TestCam') && u9.exifText.includes('X100') &&
  u9.exifText.includes('ISO 200') && u9.exifText.includes('35 mm'),
  JSON.stringify(u9));

// ---------- U10: Gallery Justified layout, multi-year jump bar, Shift+Click ----------
const u10 = await page.evaluate(async () => {
  openGallery();
  await new Promise(r => setTimeout(r, 300));
  const years = [...document.querySelectorAll('#gal-years .gal-year-btn')].map(b => b.textContent);
  $('gal-layout-btn').click();
  await new Promise(r => setTimeout(r, 150));
  const isJust = $('gallery').classList.contains('gal-justified');
  const hasWidth = [...document.querySelectorAll('#gal-body .gal-item')].some(el => !!el.style.width);
  $('gal-layout-btn').click();
  const backToSquare = !$('gallery').classList.contains('gal-justified');
  // Shift+Click range selection across first 3 tiles
  $('gal-select-btn').click();
  const tiles = [...document.querySelectorAll('#gal-body .gal-clickable')];
  tiles[0].click();
  tiles[2].dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
  const selCount = gallerySelection.set.size;
  closeGallery();
  return { years, isJust, hasWidth, backToSquare, selCount };
});
check('U10 Gallery renders multi-year jump bar, toggles Justified rows, and supports Shift+Click range select',
  u10.years.includes('2025') && u10.years.includes('2024') && u10.isJust && u10.hasWidth &&
  u10.backToSquare && u10.selCount === 3,
  JSON.stringify(u10));

// ---------- U12: Auto-titled burst days & Story chapters (P1 #8) ----------
const u12 = await page.evaluate(async () => {
  const model = memModel();
  const burst = model.bursts.find(b => b.topics && b.topics.length);
  const topicsBefore = burst ? [...burst.topics] : [];
  openAnalytics('today');
  for (let i = 0; i < 40 && document.querySelector('#an-body .an-loading'); i++) {
    await new Promise(r => setTimeout(r, 50));
  }
  const chipTopics = [...document.querySelectorAll('#an-body .mem-burst-topics')].map(el => el.dataset.memTopic);
  memShowPage('story');
  for (let i = 0; i < 40 && document.querySelector('#an-body .an-loading'); i++) {
    await new Promise(r => setTimeout(r, 50));
  }
  const storyTopics = [...document.querySelectorAll('#an-body .mem-imp .mem-burst-topics')].map(el => el.dataset.memTopic);
  // Hide top topic as a correction and confirm memLabelBursts respects hiddenWords()
  const toHide = topicsBefore[0];
  if (toHide) {
    await changeCorrections(c => { c.words[toHide.toLowerCase()] = Date.now(); }, '', null, true);
  }
  const afterModel = memModel();
  const afterTopics = afterModel.bursts.flatMap(b => b.topics || []);
  // Restore so later tests stay clean
  if (toHide) {
    await changeCorrections(c => { delete c.words[toHide.toLowerCase()]; }, '', null, true);
  }
  closeAnalytics();
  return { topicsBefore, chipTopics, storyTopics, hiddenRemoved: !!toHide && !afterTopics.includes(toHide) };
});
check('U12 Auto-titled burst days extract Dunning G² topics, show in Today & Story, and respect hiddenWords',
  u12.topicsBefore.some(t => /stargazing|telescope/.test(t)) &&
  u12.chipTopics.length >= 1 && u12.storyTopics.length >= 1 && u12.hiddenRemoved,
  JSON.stringify(u12));

// ---------- U13: Reply Thread Drawer & Multi-Message Selection (P2 #9) ----------
const u13 = await page.evaluate(async () => {
  const rootIdx = state.messages.findIndex(m => (m.text || '') === 'latte is great too');
  await navigateTo(rootIdx);
  await new Promise(r => setTimeout(r, 250));
  const row = state.messageEls[rootIdx];
  const chip = row && row.querySelector('.reply-thread-chip');
  if (!chip) return { hasChip: false, rootIdx, replies: state.repliesByIdx.get(rootIdx) || null };
  const chipText = chip.textContent;
  chip.click();
  await new Promise(r => setTimeout(r, 200));
  const drawerOpen = $('thread-drawer').classList.contains('open');
  const tdItems = [...document.querySelectorAll('#td-body .td-item')].map(el => el.textContent);
  closeThreadDrawer();
  // Multi-message selection + Shift+Click range + PDF selection mode + Copy for AI
  enterMsgSelectMode(rootIdx);
  const barVisible = !$('msg-sel-bar').hidden;
  const targetRow = state.messageEls[rootIdx + 2];
  if (targetRow) targetRow.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
  const selectedCount = state.selectedMsgs.size;
  $('msb-pdf').click();
  await new Promise(r => setTimeout(r, 200));
  const pdfOpen = $('pdf-modal').classList.contains('open');
  const pdfRange = $('pdf-range').value;
  const pdfSelCount = _pdfSelectedIndices.length;
  closeChatPdfModal();
  // Enter again and batch-bookmark
  enterMsgSelectMode(rootIdx);
  $('msb-bm').click();
  await new Promise(r => setTimeout(r, 200));
  const bmAdded = !!(state.chatMeta && state.chatMeta.bookmarks && state.chatMeta.bookmarks[rootIdx]);
  const barHiddenAfter = $('msg-sel-bar').hidden;
  return { hasChip: true, chipText, drawerOpen, tdCount: tdItems.length, barVisible, selectedCount, pdfOpen, pdfRange, pdfSelCount, bmAdded, barHiddenAfter };
});
check('U13 Reply thread chip opens #thread-drawer, and multi-message selection supports Shift+Click, PDF export, and batch bookmark',
  u13.hasChip && /2/.test(u13.chipText) && u13.drawerOpen && u13.tdCount === 3 &&
  u13.barVisible && u13.selectedCount === 3 && u13.pdfOpen && u13.pdfRange === 'selection' &&
  u13.pdfSelCount === 3 && u13.bmAdded && u13.barHiddenAfter,
  JSON.stringify(u13));

// ---------- U14: Bookmark tags, search & Markdown export (P2 #10) ----------
const u14 = await page.evaluate(async () => {
  const bms = (state.chatMeta && state.chatMeta.bookmarks) || {};
  const keys = Object.keys(bms).map(Number).sort((a, b) => a - b);
  if (keys.length >= 2) {
    bms[keys[0]].note = 'Great spot #coffee #favorite';
    bms[keys[1]].note = 'Remember for #trip planning';
    await _bmSave();
  }
  openBookmarks();
  await new Promise(r => setTimeout(r, 150));
  const filterVisible = !$('bm-filter-bar').hidden;
  const tagBtns = [...document.querySelectorAll('#bm-tags .bm-tag-btn')].map(b => b.textContent);
  // Click #trip tag pill
  const tripBtn = document.querySelector('#bm-tags .bm-tag-btn[data-bm-tag="trip"]');
  if (tripBtn) tripBtn.click();
  const afterTagCount = document.querySelectorAll('#bm-body .bm-item').length;
  // Clear tag, filter via #bm-search
  const allBtn = document.querySelector('#bm-tags .bm-tag-btn');
  if (allBtn) allBtn.click();
  $('bm-search').value = 'favorite';
  $('bm-search').dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
  const afterSearchCount = document.querySelectorAll('#bm-body .bm-item').length;
  const mdOut = buildBookmarksMarkdown(keys).md;
  $('bm-search').value = '';
  $('bm-search').dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise(r => setTimeout(r, 100));
  closeBookmarks();
  return { filterVisible, tagBtns, afterTagCount, afterSearchCount, mdValid: mdOut.startsWith('# ') && mdOut.includes('> ') && mdOut.includes('#trip') };
});
check('U14 Bookmarks auto-extract #tag pills, filter by tag & text search, and build Markdown export',
  u14.filterVisible && u14.tagBtns.some(s => s.includes('#coffee')) && u14.tagBtns.some(s => s.includes('#trip')) &&
  u14.afterTagCount === 1 && u14.afterSearchCount === 1 && u14.mdValid,
  JSON.stringify(u14));

// ---------- U15: Storage health readout & gentle backup nudge (P2 #11) ----------
const u15 = await page.evaluate(async () => {
  openSettings('data');
  await new Promise(r => setTimeout(r, 250));
  const healthText = ($('storage-health-line') && $('storage-health-line').textContent) || '';
  closeSettings();
  // Trigger backup nudge with >= 20 changes and no recent nudge
  localStorage.setItem('wa_backup_meta', JSON.stringify({ changes: 22, lastBackupAt: 0, lastNudgeAt: 0 }));
  maybeShowBackupNudge();
  const nudgeEl = document.getElementById('backup-nudge-note');
  const nudgeShown = !!nudgeEl;
  const nudgeText = nudgeEl ? nudgeEl.textContent : '';
  // Dismiss via "Later" and verify cooldown suppresses re-show
  const laterBtn = nudgeEl && nudgeEl.querySelector('.note-dismiss');
  if (laterBtn) laterBtn.click();
  maybeShowBackupNudge();
  const suppressedAfterDismiss = !document.getElementById('backup-nudge-note');
  // Clean up test meta
  localStorage.removeItem('wa_backup_meta');
  return { healthText, nudgeShown, nudgeText, suppressedAfterDismiss };
});
check('U15 Settings shows storage health line and gentle backup nudge appears at ≥ 20 edits & respects dismiss cooldown',
  /KB|MB|unavailable/i.test(u15.healthText) && u15.nudgeShown && u15.nudgeText.includes('22') && u15.suppressedAfterDismiss,
  JSON.stringify(u15));

// ---------- U16: Inline Blob Web Worker off-thread indexing parity (P3 #12) ----------
const u16 = await page.evaluate(async () => {
  const usedWorker = !!state._indexWorkerUsed;
  const wIdx = state.trigramIndex;
  const wFreq = state.wordFreq;
  const wList = state.wordList;
  const mainIdx = await buildSearchIndex(dataGen());
  // Compare postings counts & exact postings for ASCII, accented, CJK bigram, and OpenCC T2S keys
  const samePostings = !!wIdx && !!mainIdx && wIdx.postings === mainIdx.postings && wIdx.ids.size === mainIdx.ids.size;
  let allMatch = samePostings;
  if (allMatch) {
    for (const [k, id] of mainIdx.ids) {
      const pMain = mainIdx.post.subarray(mainIdx.off[id], mainIdx.off[id + 1]);
      const wid = wIdx.ids.get(k);
      if (wid === undefined) { allMatch = false; break; }
      const pWork = wIdx.post.subarray(wIdx.off[wid], wIdx.off[wid + 1]);
      if (pMain.length !== pWork.length) { allMatch = false; break; }
      for (let i = 0; i < pMain.length; i++) if (pMain[i] !== pWork[i]) { allMatch = false; break; }
      if (!allMatch) break;
    }
  }
  const hasWordFreq = !!(wFreq && wFreq.get('cafe') >= 3 && Array.isArray(wList) && wList.length > 10);
  return { usedWorker, samePostings, allMatch, hasWordFreq, postings: wIdx ? wIdx.postings : 0, words: wList ? wList.length : 0 };
});
check('U16 Inline Blob Web Worker builds trigram + word indexes off-thread with bit-for-bit parity',
  u16.usedWorker && u16.samePostings && u16.allMatch && u16.hasWordFreq,
  JSON.stringify(u16));

// ---------- U5: Cross-chat search across kept chats ----------
await page.waitForTimeout(300); // ensure chat A text was persisted by keepOpenChatText
await loadFixture(page, DIR_B);
await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
await settle(page, 600);
const u5 = await page.evaluate(async () => {
  await runCrossChatSearch('pineapple-aurora');
  const hits = [...document.querySelectorAll('#cl-cross .cl-cross-hit')];
  if (!hits.length) return { count: 0 };
  const snip = hits[0].textContent;
  hits[0].click();
  await new Promise(r => setTimeout(r, 900));
  const landedHasPhrase = state.messages.some(m => (m.text || '').includes('pineapple-aurora'));
  return { count: hits.length, snip, landedHasPhrase };
});
check('U5 Cross-chat search finds messages inside kept chats and jumps directly into that chat',
  u5.count >= 1 && u5.snip.includes('pineapple-aurora') && u5.landedHasPhrase,
  JSON.stringify(u5));

// ---------- U17: the Chinese dictionary reaches the engine in this browser (2026-12-22) ----------
// WebKit cannot read a Blob inside a Worker of a page opened from a file: the dictionary was
// silently missing there. The same words must come out of the Worker and of the page's thread.
const zhChat = Array.from({ length: 40 }, (_, i) => `[${1 + (i % 28)}/3/2025, 9:${10 + i}:00 am] ${i % 2 ? 'Ann Lee' : 'Jo Tan'}: ${['明天去跑马拉松', '好久不见', '我想喝红糖姜茶', '马拉松好累'][i % 4]}`).join('\n') + '\n';
await page.evaluate(() => { window.__old17 = state.messages; });
await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(zhChat, 'utf8') }]);
await page.waitForFunction(() => state.messages !== window.__old17 && state.messages.length === 40, null, { timeout: 60000 });
await waitForChat(page, { timeout: 60000 }); await settle(page, 400);
const u17 = await page.evaluate(async () => {
  const list = mc => mc.words({ k: 40 }).map(w => `${w.head} ${w.count}`).join(' · ');
  const inWorker = _mcRunInWorker; let ran = 0;
  _mcRunInWorker = (...a) => { ran++; return inWorker(...a); };
  resetMemCore(); const mc = await memCore();
  const o = { ran, dict: !!(_mc.raw.zd && _mc.raw.zd.dict), words: list(mc) };
  _mcRunInWorker = (input, gen, onPct) => _mcRunHere(input, onPct);
  resetMemCore(); o.here = list(await memCore()); o.dictHere = !!(_mc.raw.zd && _mc.raw.zd.dict);
  _mcRunInWorker = inWorker; resetMemCore();
  return o;
});
check('U17 the Chinese dictionary is unpacked inside the Worker in this browser; same words as on the page', u17.ran === 1 && u17.dict && u17.dictHere && u17.words.length > 0 && u17.words === u17.here, JSON.stringify(u17));

// ---------- U11: Zero network, zero errors ----------
check('U11 zero network requests and no page errors', net.length === 0 && errors.length === 0,
  net.concat(errors).slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
