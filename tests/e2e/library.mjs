#!/usr/bin/env node
/* ============================================================
   test:library — option E step 1 (Lai, 2026-11-25): the chat list beside the
   chat, and the chat's text kept on this device so the list opens it.

     L1  an opened chat's text is kept, byte for byte (one part per export)
     L2  after a reload the list (left pane) has it; a click opens it at once —
         no file chooser, the same messages, the bookmark still there
     L3  opened from the kept text: a note says photos are not kept, with
         "Choose the export"; a photo's place says so too
     L4  choosing the export again brings the photos back; the note goes
     L5  ✕ in the list removes the chat and its kept text; its bookmark stays
     L6  Settings off: a newly opened chat is not kept; its row says to choose
         its export, and a click asks for it
     L7  a combined chat (two exports) is kept as two parts and reopens combined
     L8  the wide layout: rail + list on the left (on the start page too),
         search inside the one header, the timeline at the bottom, "where am I"
         floating over the chat
     L9  a phone: the start page leads with the list; ‹ and Back return to it
     L10 zero network requests, no page errors
     L12 a kept place (Chrome / Edge): the chat reopens with its photos; ✕
         forgets it
     L11 the list follows what you change: "Which one are you?" and a rename
         rename its row; it counts messages as the header does

   Usage: node tests/e2e/library.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, VIEWER, openViewer, loadZip, dropFiles, waitForChat, settle, makeChecker } from './harness.mjs';
import { pathToFileURL } from 'node:url';
import { zipDir } from '../zip-writer.mjs';

const { results, check } = makeChecker();
const ONE = 'tests/out/fx-library';
if (!fs.existsSync(ONE + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', ONE, '--messages', '600', '--media', '10', '--seed', '77'], { stdio: 'ignore' });
fs.writeFileSync(ONE + '.zip', zipDir(ONE, { prefix: 'WhatsApp Chat - Library/' }));
const OTHER = 'tests/out/fx-library-b';
if (!fs.existsSync(OTHER + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', OTHER, '--messages', '300', '--media', '4', '--seed', '78', '--format', 'android-zh'], { stdio: 'ignore' });
fs.writeFileSync(OTHER + '.zip', zipDir(OTHER, { prefix: 'WhatsApp Chat - Other/' }));
const TWO = 'tests/out/fx-two';
if (!fs.existsSync(TWO + '/A/_chat.txt')) execFileSync('node', ['tests/gen-two-exports.mjs', '--out', TWO, '--messages', '3000', '--offset', '60'], { stdio: 'ignore' });
fs.writeFileSync(`${TWO}/A.zip`, zipDir(`${TWO}/A`, { prefix: 'WhatsApp Chat - Li Lai/' }));
fs.writeFileSync(`${TWO}/B.zip`, zipDir(`${TWO}/B`, { prefix: 'WhatsApp Chat - Chung Chen/' }));

const { browser, page, net, errors } = await openViewer({ viewport: { width: 1280, height: 860 } });
const opened = () => page.waitForFunction(() => document.body.classList.contains('chat-open') && state.messages.length > 0, null, { timeout: 60000 });
let choosers = 0;
page.on('filechooser', () => { choosers++; });
const snap = () => page.evaluate(() => ({ id: state.chatId, n: state.messages.length, first: state.messages[0] && state.messages[0].raw, last: state.messages[state.messages.length - 1].raw, media: state.fileMap.size, bm: Object.keys(state.chatMeta && state.chatMeta.bookmarks || {}).length }));

// ---------- L1 ----------
console.log('\nL1  the text is kept');
await loadZip(page, ONE + '.zip');
await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
await settle(page, 400);
const i = await page.evaluate(async () => { const i = state.messages.findIndex((m, j) => j > 20 && m.text && !m.isSystem); await toggleBookmark(i); return i; });
const a = await snap();
await page.waitForFunction(async () => !!(await getChatText(state.chatId)), null, { timeout: 10000 }).catch(() => {});
const rec = await page.evaluate(async () => { const r = await getChatText(state.chatId); return r && { parts: r.parts.length, name: r.parts[0].name, bytes: r.bytes, text: await r.parts[0].blob.text() }; });
const orig = fs.readFileSync(ONE + '/_chat.txt', 'utf8');
check('L1 the chat\'s text is kept, byte for byte, one part', !!rec && rec.parts === 1 && rec.text === orig && rec.bytes === Buffer.byteLength(orig), JSON.stringify(rec && { ...rec, text: rec.text.length }));

// ---------- L2 ----------
console.log('\nL2  the list opens it');
await page.reload(); await settle(page, 600);
const rows = await page.evaluate(() => [...document.querySelectorAll('#cl-list .rc-card')].map(c => ({ id: c.dataset.chatId, meta: c.querySelector('.rc-meta').textContent })));
check('L2 after a reload the list beside the chat has it', rows.some(r => r.id === a.id), JSON.stringify(rows));
const ch0 = choosers;
await page.click(`#cl-list .rc-card[data-chat-id="${a.id}"]`);
await opened(); await settle(page, 500);
const b = await snap();
check('L2 one click opens it — no file chooser, the same messages, the bookmark kept', choosers === ch0 && b.id === a.id && b.n === a.n && b.first === a.first && b.last === a.last && b.bm === 1, JSON.stringify({ choosers: choosers - ch0, a: { n: a.n }, b: { n: b.n, bm: b.bm } }));
check('L2 the open chat is marked in the list', await page.evaluate(id => { const c = document.querySelector(`#cl-list .rc-card[data-chat-id="${id}"]`); return !!c && c.classList.contains('open'); }, a.id));

// ---------- L3 ----------
console.log('\nL3  photos are not kept, and the reader is told');
const l3 = await page.evaluate(async () => {
  const note = document.getElementById('kept-note');
  const i = state.messages.findIndex(m => m.attachment && hasMedia(m.attachment) === false && !m.attachmentMissing);
  if (i >= 0) { await navigateTo(i); await new Promise(r => setTimeout(r, 600)); }
  const miss = [...document.querySelectorAll('.media-missing')].map(e => e.textContent);
  return { note: !!note, pick: !!(note && note.querySelector('.pm-btn.primary')), miss: miss.slice(0, 2), kept: miss.some(t => t.includes(window.t('media.notKept'))) };
});
check('L3 a note says photos are not kept, with "Choose the export"; a photo\'s place says so too', l3.note && l3.pick && l3.kept, JSON.stringify(l3));

// ---------- L4 ----------
console.log('\nL4  the export again brings the photos back');
await loadZip(page, ONE + '.zip'); await settle(page, 500);
const c = await snap();
check('L4 choosing the export again: the same chat with its photos, no note, the bookmark kept', c.id === a.id && c.media > 0 && c.bm === 1 && !(await page.$('#kept-note')), JSON.stringify(c));

// ---------- L6 (before L5: needs two chats) ----------
console.log('\nL6  Settings off');
await page.evaluate(() => { settings.keepChatText = false; saveSettings(settings); });
await loadZip(page, OTHER + '.zip'); await settle(page, 400);
const other = await page.evaluate(async () => ({ id: state.chatId, kept: !!(await getChatText(state.chatId)) }));
await page.reload(); await settle(page, 600);
const otherRow = await page.evaluate(id => { const r = document.querySelector(`#cl-list .rc-card[data-chat-id="${id}"]`); return r && r.querySelector('.rc-meta').textContent; }, other.id);
const ch1 = choosers;
const fc = page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null);
await page.click(`#cl-list .rc-card[data-chat-id="${other.id}"]`);
const asked = await fc;
check('L6 off: a newly opened chat is not kept; its row says to choose its export, and a click asks for it', !other.kept && !!otherRow && otherRow.includes(await page.evaluate(() => t('list.needsFile'))) && !!asked && choosers > ch1, JSON.stringify({ other, otherRow }));
await page.evaluate(() => { settings.keepChatText = true; saveSettings(settings); });

// ---------- L5 ----------
console.log('\nL5  ✕ removes the chat and its kept text');
await page.hover(`#cl-list .rc-card[data-chat-id="${a.id}"]`);
await page.click(`#cl-list .rc-card[data-chat-id="${a.id}"] .rc-remove`);
await settle(page, 400);
const l5 = await page.evaluate(async id => ({ row: !!document.querySelector(`#cl-list .rc-card[data-chat-id="${id}"]`), kept: !!(await getChatText(id)), bm: Object.keys(((await dbGet(id)) || {}).bookmarks || {}).length }), a.id);
check('L5 ✕: gone from the list and its text forgotten; what the reader saved (the bookmark) stays', !l5.row && !l5.kept && l5.bm === 1, JSON.stringify(l5));

// ---------- L7 ----------
console.log('\nL7  a combined chat');
await loadZip(page, [`${TWO}/A.zip`, `${TWO}/B.zip`], { waitChat: false });
await page.waitForSelector('#chat-chooser.open .cc-combine', { timeout: 30000 });
await page.click('#chat-chooser .cc-combine');
await waitForChat(page, { timeout: 60000 }); await settle(page, 600);
const comb = await snap();
const cRec = await page.evaluate(async () => { const r = await getChatText(state.chatId); return r && r.parts.length; });
await page.reload(); await settle(page, 600);
await page.click(`#cl-list .rc-card[data-chat-id="${comb.id}"]`);
await opened(); await settle(page, 600);
const comb2 = await snap();
check('L7 a combined chat is kept as its two exports and reopens combined', cRec === 2 && comb2.id === comb.id && comb2.n === comb.n && comb2.first === comb.first, JSON.stringify({ cRec, n: [comb.n, comb2.n] }));

// ---------- L8 ----------
console.log('\nL8  the wide layout');
const l8 = await page.evaluate(() => {
  const r = id => document.getElementById(id).getBoundingClientRect();
  // (A note — media left out, two exports combined — may sit at the top of
  // the chat; the bands are measured against the chat's whole column.)
  const pane = r('chat-list-pane'), top = r('topbar'), tl = r('timeline-bar'), ca = r('main-content'), strip = r('position-strip');
  return {
    pane: pane.left === 0 && pane.width >= 300 && getComputedStyle($('chat-list-pane')).display === 'flex',
    rail: !!document.querySelector('#chat-list-pane .cl-rail #rail-settings'),
    searchInHeader: $('topbar').contains($('search-input')) && r('search-input').top >= top.top && r('search-input').bottom <= top.bottom,
    oneBand: Math.round(ca.top - top.bottom) <= 1,
    timelineAtBottom: tl.top >= ca.bottom - 1 && Math.abs(tl.bottom - innerHeight) <= 1,
    stripFloats: strip.top >= ca.top && strip.bottom <= ca.top + 60 && strip.width < ca.width,
    headerH: Math.round(top.height),
  };
});
check('L8 rail + list on the left; search inside the one header; the timeline at the bottom; "where am I" floating', l8.pane && l8.rail && l8.searchInHeader && l8.oneBand && l8.timelineAtBottom && l8.stripFloats && l8.headerH <= 64, JSON.stringify(l8));
await page.click('#refresh-menu-btn'); await page.click('#reset-btn');
await page.waitForSelector('#landing'); await settle(page, 400);
const l8b = await page.evaluate(() => ({ pane: getComputedStyle($('chat-list-pane')).display, rows: document.querySelectorAll('#cl-list .rc-card').length, lib: getComputedStyle(document.querySelector('#landing > .landing-library')).display, how: document.querySelectorAll('#drop-zone .landing-how li').length }));
check('L8 the start page keeps the list on the left and shows one card with the export steps', l8b.pane === 'flex' && l8b.rows >= 2 && l8b.lib === 'none' && l8b.how === 3, JSON.stringify(l8b));

// ---------- L11 ----------
// 2026-11-25 (README screenshots): the list kept the name it drew when the
// chat opened — answering "Which one are you?" or renaming someone left the
// row showing the other person until a reload.
console.log('\nL11  the list follows what you change');
{
  const t2 = n => n + ' message';
  const L = ['[3/1/2025, 08:59:00] Pat Lee: ‎Missed voice call', '[3/1/2025, 09:00:00] Pat Lee: morning', '[3/1/2025, 09:01:00] Sam Wu: hi Pat', '[3/1/2025, 09:02:00] Pat Lee: tea?', '[3/1/2025, 09:03:00] Sam Wu: yes please'];
  await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(L.join('\n') + '\n') }]);
  await opened(); await settle(page, 500);
  const rowName = () => page.evaluate(() => { const c = document.querySelector(`#cl-list .rc-card[data-chat-id="${state.chatId}"] .rc-name`); return c && c.textContent; });
  await page.evaluate(() => { const b = [...document.querySelectorAll('.who-note .who-btn')].find(x => x.textContent.includes('Pat Lee')); if (b) b.click(); });
  await page.waitForFunction(() => $('contact-name').textContent.includes('Sam Wu'), null, { timeout: 5000 }).catch(() => {});
  await settle(page, 700);
  const a = { header: await page.evaluate(() => $('contact-name').textContent), row: await rowName() };
  await page.evaluate(async () => { state.chatMeta.displayNames = { ...(state.chatMeta.displayNames || {}), 'Sam Wu': 'Sammy' }; await dbPut(state.chatMeta); });
  await settle(page, 700);
  const b = await rowName();
  check('L11 the list row names the other person after "Which one are you?", and after a rename', a.header.includes('Sam Wu') && a.row === 'Sam Wu' && b === 'Sammy', JSON.stringify({ a, b }));
  const cnt = await page.evaluate(() => ({ row: document.querySelector(`#cl-list .rc-card[data-chat-id="${state.chatId}"] .rc-meta`).textContent, header: $('contact-sub').textContent, said: state.saidCount, all: state.messages.length }));
  check('L11 the row counts messages as the header does (what people said, not notices)', cnt.said < cnt.all && cnt.row.startsWith(t2(cnt.said)) && cnt.header.startsWith(t2(cnt.said)), JSON.stringify(cnt));
}

// ---------- L9 ----------
console.log('\nL9  a phone');
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(String(e.message || e)));
  await p.route('**/*', r => { const u = r.request().url(); if (/^(file|blob|data):/.test(u)) return r.continue(); net.push(u); return r.abort(); });
  await p.goto(pathToFileURL(VIEWER).href);
  await loadZip(p, ONE + '.zip');
  await p.reload(); await p.waitForSelector('#recent-chats .rc-card', { timeout: 15000 });
  const s = await p.evaluate(() => ({ listTop: Math.round(document.querySelector('#recent-chats').getBoundingClientRect().top), hero: getComputedStyle($('brand-hero')).display, pane: getComputedStyle($('chat-list-pane')).display }));
  check('L9 phone: the start page leads with the list (no big welcome above it), no side pane', s.listTop < 200 && s.hero === 'none' && s.pane === 'none', JSON.stringify(s));
  await p.tap('#recent-chats .rc-card');
  await p.waitForFunction(() => document.body.classList.contains('chat-open'), null, { timeout: 60000 });
  await settle(p, 400);
  const back = await p.evaluate(() => { const r = $('back-to-list').getBoundingClientRect(); return { w: Math.round(r.width), shown: getComputedStyle($('back-to-list')).display !== 'none' }; });
  await Promise.all([p.waitForEvent('load'), p.tap('#back-to-list')]);
  await p.waitForSelector('#recent-chats .rc-card', { timeout: 15000 });
  const afterBack = await p.evaluate(() => !document.body.classList.contains('chat-open'));
  check('L9 phone: ‹ in the chat\'s header (40 px) goes back to the list', back.shown && back.w >= 40 && afterBack, JSON.stringify({ back, afterBack }));
  await p.tap('#recent-chats .rc-card');
  await p.waitForFunction(() => document.body.classList.contains('chat-open'), null, { timeout: 60000 });
  await settle(p, 600);
  await Promise.all([p.waitForEvent('load', { timeout: 10000 }).catch(() => null), p.goBack().catch(() => null)]);
  await p.waitForSelector('#recent-chats .rc-card', { timeout: 15000 }).catch(() => {});
  const viaBack = await p.evaluate(() => !document.body.classList.contains('chat-open') && document.querySelectorAll('#recent-chats .rc-card').length > 0);
  check('L9 phone: the Back gesture from a chat goes to the list too', viaBack);
  await ctx.close();
}

// ---------- L12 ----------
// 2026-11-27 (MARKET idea 2): where the export is on this computer is kept
// (Chrome / Edge: a folder or .zip handle), so a kept chat reopens WITH its
// photos. Real handles need a secure page: the viewer is served from
// localhost, and the export is put in the browser's own private storage
// (OPFS), whose handles are real and need no picker. (The native picker and
// the "Allow on every visit" question can't be driven here.)
console.log('\nL12  reopening with photos (a kept place)');
{
  const http = await import('node:http');
  const server = http.createServer((req, res) => {
    if (req.url.split('?')[0] === '/viewer.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(fs.readFileSync(VIEWER)); return; }
    res.writeHead(404); res.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://localhost:${server.address().port}/viewer.html`;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(String(e.message || e)));
  await p.goto(url);
  const files = fs.readdirSync(ONE).filter(n => n === '_chat.txt' || /PHOTO/.test(n)).slice(0, 8).map(n => [n, fs.readFileSync(path.join(ONE, n)).toString('base64')]);
  const first = await p.evaluate(async files => {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle('WhatsApp Chat - Library', { create: true });
    for (const [name, b64] of files) {
      const fh = await dir.getFileHandle(name, { create: true }), w = await fh.createWritable();
      await w.write(Uint8Array.from(atob(b64), c => c.charCodeAt(0))); await w.close();
    }
    const ok = await openFromHandle(dir);                       // as "Choose the export" does
    await new Promise(r => setTimeout(r, 1500));
    const h = await getExportHandle(state.chatId);
    return { ok, id: state.chatId, media: state.fileMap.size, kept: !!h, kind: h && h.kind };
  }, files);
  await p.reload();
  await p.waitForSelector('#cl-list .rc-card', { timeout: 15000 });
  await p.click(`#cl-list .rc-card[data-chat-id="${first.id}"]`);
  await p.waitForFunction(() => document.body.classList.contains('chat-open') && state.messages.length > 0, null, { timeout: 30000 });
  await p.waitForTimeout(800);
  const again = await p.evaluate(() => ({ id: state.chatId, media: state.fileMap.size, note: !!document.getElementById('kept-note'), stored: currentSources().some(s => s.stored) }));
  check('L12 a chat whose export place is kept reopens from the list WITH its photos (no "photos not kept" note)',
    first.ok && first.kept && first.kind === 'directory' && first.media > 0 && again.id === first.id && again.media === first.media && !again.note && !again.stored, JSON.stringify({ first, again }));
  await p.click(`#cl-list .rc-card[data-chat-id="${first.id}"] .rc-remove`);
  await p.waitForTimeout(500);
  const gone = await p.evaluate(async id => ({ handle: !!(await getExportHandle(id)), text: !!(await getChatText(id)) }), first.id);
  check('L12 ✕ forgets the place with the text; no page errors', !gone.handle && !gone.text && errs.length === 0, JSON.stringify({ gone, errs: errs.slice(0, 2) }));
  await ctx.close();
  server.close();
}

// ---------- L10 ----------
console.log('\nL10  privacy and errors');
check('L10 zero network requests', net.length === 0, net.slice(0, 3).join(', '));
check('L10 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
