#!/usr/bin/env node
/* ============================================================
   "The same photo is shown twice" (Lai, 2026-10-14) — every photo, video,
   voice note, sticker and document must appear exactly as often as the
   export lists it: once per line that attaches it.

   Exports (synthetic, built here):
     E1  iPhone (EN): photo, photo + caption on the same line, an album of
         five, an album of three, video, voice, sticker, PDF, a photo with
         a two-line caption, and the SAME picture sent twice (two lines, two
         files with identical bytes — that one really is in the export twice)
     E2  Android (EN): the same chat as Android writes it ("IMG-… (file
         attached)", caption on the next line)
     E3  E1 + E2 opened together (one chat from two phones): every photo
         once, the forwarded one twice
     E4  a big generated chat (6,000 lines, 300 files, many albums)

   Checks, for each:
     D1  each file name is attached by exactly one message, and there are as
         many media messages as attachment lines in the export
     D2  while scrolling to the top and back, jumping to random messages and
         dragging the timeline: no message is ever on screen twice, and no
         file is shown by two different rows
     D3  the gallery lists each file once (and all of them)
     D4  zero network requests, no page errors

   Usage: node tests/e2e/media-once.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openViewer, loadFixture, loadZip, dropFiles, waitForChat, settle, dragSlider, makeChecker } from './harness.mjs';
import { zipDir } from '../zip-writer.mjs';

const { results, check } = makeChecker();
const png = n => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(`fake-image-${n}`)]);
const SAME = png('forwarded');

// One conversation, as each phone writes it.
const CONV = [
  // [d, hh:mm:ss, who, kind, file-tag, caption]
  [1, '09:00:00', 'Mei Ling', 'text', null, 'good morning'],
  [1, '09:01:10', 'Mei Ling', 'photo', 'p1', ''],
  [1, '09:01:40', 'Mei Ling', 'photo', 'p2', 'look at this'],
  ...[0, 1, 2, 3, 4].map(k => [1, `09:05:0${k}`, 'Alex Tan', 'photo', `a${k}`, '']),
  [1, '09:06:00', 'Alex Tan', 'text', null, 'the trip!'],
  ...[0, 1, 2].map(k => [1, `10:00:1${k}`, 'Mei Ling', 'photo', `b${k}`, '']),
  [1, '10:02:00', 'Alex Tan', 'video', 'v1', ''],
  [1, '10:03:00', 'Mei Ling', 'audio', 'o1', ''],
  [1, '10:04:00', 'Alex Tan', 'sticker', 's1', ''],
  [1, '10:05:00', 'Mei Ling', 'doc', 'd1', ''],
  [2, '08:00:00', 'Alex Tan', 'photo', 'p3', 'first line\nsecond line'],
  [2, '08:10:00', 'Mei Ling', 'photo', 'same1', ''],
  [2, '08:11:00', 'Mei Ling', 'text', null, 'oops sent it again'],
  [2, '08:11:30', 'Mei Ling', 'photo', 'same2', ''],
  [2, '09:00:00', 'Alex Tan', 'text', null, 'haha'],
];
const EXT = { photo: 'jpg', video: 'mp4', audio: 'opus', sticker: 'webp', doc: 'pdf' };
const IOS_TYPE = { photo: 'PHOTO', video: 'VIDEO', audio: 'AUDIO', sticker: 'STICKER', doc: 'DOC' };
const bytesOf = tag => (tag.startsWith('same') ? SAME : png(tag));

function iosExport() {
  const lines = [], files = {};
  let n = 0;
  for (const [d, tm, who, kind, tag, cap] of CONV) {
    const head = `[0${d}/03/2026, ${tm}] ${who}: `;
    if (kind === 'text') { lines.push(head + cap); continue; }
    n++;
    const name = `${String(n).padStart(8, '0')}-${IOS_TYPE[kind]}-2026-03-0${d}-${tm.replace(/:/g, '-')}.${EXT[kind]}`;
    files[name] = bytesOf(tag);
    const [c1, ...rest] = (cap || '').split('\n');
    lines.push(head + `‎<attached: ${name}>` + (c1 ? ' ' + c1 : ''));
    lines.push(...rest);
  }
  return { text: lines.join('\n') + '\n', files, n };
}
function androidExport() {
  const lines = [], files = {};
  let n = 0;
  for (const [d, tm, who, kind, tag, cap] of CONV) {
    const [h, m] = tm.split(':').map(Number);
    const head = `0${d}/03/2026, ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} - ${who}: `;
    if (kind === 'text') { lines.push(head + cap); continue; }
    n++;
    const pre = { photo: 'IMG', video: 'VID', audio: 'PTT', sticker: 'STK', doc: 'DOC' }[kind];
    const name = `${pre}-2026030${d}-WA${String(n).padStart(4, '0')}.${EXT[kind]}`;
    files[name] = bytesOf(tag);
    lines.push(head + `${name} (file attached)`);
    if (cap) lines.push(...cap.split('\n'));
  }
  return { text: lines.join('\n') + '\n', files, n };
}
const asFiles = (e, prefix = '') => [{ name: prefix + '_chat.txt', data: Buffer.from(e.text) }, ...Object.entries(e.files).map(([name, data]) => ({ name: prefix + name, data }))];

const { browser, page, net, errors } = await openViewer();

/* D1–D3 for whatever chat is open. `expect` = media lines in the export. */
async function audit(label, expect) {
  const m = await page.evaluate(() => {
    const per = new Map();
    let media = 0;
    state.messages.forEach((x, i) => { if (x.attachment) { media++; per.set(x.attachment, (per.get(x.attachment) || []).concat(i)); } });
    return { media, dup: [...per].filter(([, v]) => v.length > 1).map(([k, v]) => `${k}×${v.length}`) };
  });
  check(`D1 ${label}: one message per attached file`, m.dup.length === 0, m.dup.slice(0, 4).join(', '));
  if (expect != null) check(`D1 ${label}: ${expect} media messages, as in the export`, m.media === expect, String(m.media));

  // D2: a journey through the chat, checked after every step.
  const seen = [];
  const look = async step => {
    await settle(page, 120);
    const r = await page.evaluate(() => {
      const rows = [...state.chatArea.querySelectorAll('.msg-row[data-msg-idx]')].map(e => e.dataset.msgIdx);
      const dupRows = rows.filter((x, i) => rows.indexOf(x) !== i);
      const byFile = new Map();
      for (const el of state.chatArea.querySelectorAll('[data-fname]')) {
        const row = el.closest('.msg-row');
        const key = row ? (row.dataset.msgIdx || row.className) : '?';
        const s = byFile.get(el.dataset.fname) || new Set();
        s.add(key); byFile.set(el.dataset.fname, s);
      }
      const dupFiles = [...byFile].filter(([, s]) => s.size > 1).map(([f, s]) => `${f} in ${[...s].join('+')}`);
      return { dupRows, dupFiles };
    });
    if (r.dupRows.length || r.dupFiles.length) seen.push(`${step}: rows ${r.dupRows.slice(0, 3).join(',')} files ${r.dupFiles.slice(0, 2).join(' | ')}`);
  };
  await look('bottom');
  const N = await page.evaluate(() => state.messages.length);
  for (let k = 0; k < 40; k++) {                       // to the top by scrolling (lazy loads backward)
    await page.evaluate(() => { state.chatArea.scrollTop = 0; });
    await page.waitForTimeout(60);
    if (await page.evaluate(() => state.renderStartIdx === 0 && state.chatArea.scrollTop === 0)) break;
  }
  await look('top');
  for (let k = 0; k < 40; k++) {                       // and back down
    await page.evaluate(() => { state.chatArea.scrollTop = state.chatArea.scrollHeight; });
    await page.waitForTimeout(60);
    if (await page.evaluate(() => state.renderEndIdx >= state.messages.length)) break;
  }
  await look('back at the bottom');
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 12; k++) {
    const i = Math.floor(rnd() * N);
    await page.evaluate(i => goToMessageByIdx(i), i);
    await look(`jump ${i}`);
    await page.mouse.move(640, 500);
    await page.mouse.wheel(0, (rnd() - 0.5) * 3000);
    await look(`wheel after ${i}`);
  }
  if (N > 500) {
    await dragSlider(page, 90, 10, 10, 30);
    await look('drag up');
    await dragSlider(page, 10, 70, 10, 30);
    await look('drag down');
  }
  check(`D2 ${label}: nothing on screen twice while scrolling, jumping, dragging`, seen.length === 0, seen.slice(0, 3).join(' || '));

  // D3: the gallery.
  await page.evaluate(() => openGallery());
  await page.waitForTimeout(300);
  const g = await page.evaluate(() => {
    const names = galleryState.items.map(x => x.filename);
    const dup = names.filter((x, i) => names.indexOf(x) !== i);
    const tiles = [...document.querySelectorAll('#gal-body [data-idx]')].map(e => e.dataset.idx);
    const dupTiles = tiles.filter((x, i) => tiles.indexOf(x) !== i);
    return { n: names.length, dup, dupTiles };
  });
  await page.evaluate(() => closeGallery());
  check(`D3 ${label}: the gallery lists each file once`, g.dup.length === 0 && g.dupTiles.length === 0, `${g.dup.slice(0, 3)} ${g.dupTiles.slice(0, 3)}`);
  if (expect != null) check(`D3 ${label}: …and all ${expect} of them`, g.n === expect, String(g.n));
}

const ios = iosExport(), android = androidExport();

console.log('\nE1  iPhone');
await dropFiles(page, asFiles(ios));
await waitForChat(page, { timeout: 30000 });
await settle(page, 400);
await audit('iPhone', ios.n);

console.log('\nE2  Android');
await dropFiles(page, asFiles(android));
await waitForChat(page, { timeout: 30000 });
await settle(page, 400);
await audit('Android', android.n);

console.log('\nE3  both exports as one chat');
{
  const dir = 'tests/out/fx-media-combine';
  for (const [k, e] of [['A', ios], ['B', android]]) {
    fs.rmSync(`${dir}/${k}`, { recursive: true, force: true });
    fs.mkdirSync(`${dir}/${k}`, { recursive: true });
    for (const f of asFiles(e)) fs.writeFileSync(`${dir}/${k}/${f.name}`, f.data);
    fs.writeFileSync(`${dir}/${k}.zip`, zipDir(`${dir}/${k}`, { prefix: `WhatsApp Chat - Trip ${k}/` }));
  }
  await page.reload();                                  // back to the start page (its file pickers)
  await page.waitForSelector('#in-zip', { state: 'attached' });
  await loadZip(page, [`${dir}/A.zip`, `${dir}/B.zip`], { waitChat: false });
  await page.waitForSelector('#chat-chooser.open .cc-combine', { timeout: 30000 });
  await page.click('#chat-chooser .cc-combine');
  await waitForChat(page, { timeout: 60000 });
  await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
  await settle(page, 600);
}
const combined = await page.evaluate(() => ({ n: state.messages.length, media: state.messages.filter(m => m.attachment).length, report: state.combineReport }));
console.log('   ', JSON.stringify(combined));
await audit('two exports combined', ios.n);

console.log('\nE4  a big generated chat');
const FX = 'tests/out/fx-media-once';
if (!fs.existsSync(FX + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', FX, '--messages', '6000', '--media', '300', '--group'], { stdio: 'ignore' });
const lines = fs.readFileSync(FX + '/_chat.txt', 'utf8').split('\n').filter(l => /<attached: /.test(l)).length;
await page.reload();
await page.waitForSelector('#in-folder', { state: 'attached' });
await loadFixture(page, FX);
await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
await settle(page, 500);
await audit('generated 6,000 lines', lines);

check('D4 zero network requests, no page errors', net.length === 0 && errors.length === 0, net.concat(errors).slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
