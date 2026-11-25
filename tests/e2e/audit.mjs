#!/usr/bin/env node
/* ============================================================
   The 2026-10-17 outside audit (another AI's review, at Lai's request;
   summarised in docs/LEGACY_ISSUES.md L-55…L-57): every finding that held
   up, reproduced here first, then fixed. Synthetic chats only.

     A1  BUG-01  "where am I" (date strip, timeline thumb) is right while an
                 album or a hidden photo copy is inside the rendered window
     A2  BUG-02  a video in Bookmarks plays when tapped
     A3  BUG-03  bookmarks imported from a file show who, when and what
     A4  BUG-04  bookmarks kept aside for one chat never land in another
     A5  BUG-05  after "this was sent by someone else", replies quoting that
                 message name the new sender
     A6  UI-03   Tab stays inside Bookmarks, Memories and an album
     A7  UI-05   no blocking alert() box anywhere; the quiet notice instead
     A9  ALG-02  two-character Chinese/Japanese/Korean searches use the index
                 and find exactly what reading every message finds
     A11 "What the viewer worked out by itself" (Lai: make every operation
                 transparent): replies, albums, a name read as a notice (with
                 a way to the line), the background search index; Chinese
     A10 Save chat as PDF (the audit's own addition, taken in): one ⚙ item,
                 an album is one card, the days are the reader's own, a real
                 PDF downloads, Esc closes, Chinese; and (independent review)
                 a message longer than a page goes on to the next page, "edited"
                 shows, another chat starts fresh, light paper prints light,
                 print mode lasts until printing ends
     A8  zero network requests, no page errors

   Usage: node tests/e2e/audit.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openViewer, loadFixture, dropFolder, settle, makeChecker, fromMenu, VIEWER } from './harness.mjs';

const { results, check } = makeChecker();
const FX = 'tests/out/fx-ios';
if (!fs.existsSync(FX + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', FX, '--messages', '3000'], { stdio: 'ignore' });

/* Two small chats written here: A has a video, an album and a reply; B has
   other people (so it is a different chat). */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
function writeChat(dir, lines, files) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '_chat.txt'), lines.join('\n') + '\n');
  for (const [n, b] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), b);
}
const DA = 'tests/out/fx-audit-a', DB = 'tests/out/fx-audit-b';
{
  const L = [], F = {};
  const at = (d, m, s) => `[0${d}/02/2026, 10:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}]`;
  for (let i = 0; i < 20; i++) L.push(`${at(1, i, 0)} ${i % 2 ? 'Ann Lee' : 'Bo Chen'}: hello number ${i}`);
  L.push(`${at(1, 30, 0)} Weekend Trip: `);          // a group's name leaking as a "sender" (an empty line)
  L.push(`${at(2, 1, 0)} Ann Lee: the pebble beach at dawn was lovely`);
  L.push(`${at(2, 2, 0)} Bo Chen: > the pebble beach at dawn was lovely`, 'yes, let us go back in spring');
  F['00000001-VIDEO-2026-02-02-10-03-00.mp4'] = Buffer.from('not really a video');
  L.push(`${at(2, 3, 0)} Ann Lee: ‎<attached: 00000001-VIDEO-2026-02-02-10-03-00.mp4>`);
  for (let k = 0; k < 4; k++) { const n = `0000000${k + 2}-PHOTO-2026-02-02-10-04-0${k}.jpg`; F[n] = PNG; L.push(`${at(2, 4, k)} Bo Chen: ‎<attached: ${n}>`); }
  for (let i = 0; i < 10; i++) L.push(`${at(3, i, 0)} ${i % 2 ? 'Ann Lee' : 'Bo Chen'}: later note ${i}`);
  writeChat(DA, L, F);
  writeChat(DB, Array.from({ length: 12 }, (_, i) => `[0${1 + (i >> 2)}/03/2026, 09:0${i % 10}:00] ${i % 2 ? 'Cai Wen' : 'Dee Park'}: other chat ${i}`), {});
}

const { browser, page, net, errors } = await openViewer();
await page.evaluate(() => { window.__alerts = []; window.alert = m => window.__alerts.push(String(m)); });

// ---------- A1 · BUG-01 ----------
console.log('\nA1  "where am I" with albums in the rendered window');
await loadFixture(page, FX);
await settle(page, 1200);
const a1 = await page.evaluate(async () => {
  const ca = state.chatArea;
  // What the reader sees: the first row (that takes space) crossing the top edge.
  const truth = () => {
    const top = ca.getBoundingClientRect().top;
    for (const el of ca.querySelectorAll('.msg-row[data-msg-idx]')) {
      if (el.offsetParent === null) continue;
      if (el.getBoundingClientRect().bottom > top + 1) return +el.dataset.msgIdx;
    }
    return -1;
  };
  let n = 0, far = 0, worst = 0, ghosts = 0, ex = null;
  const max = ca.scrollHeight - ca.clientHeight;
  for (let k = 1; k <= 120; k++) {
    ca.scrollTop = Math.round(max * k / 121);
    messageTopCache.dirty = true;
    await new Promise(r => requestAnimationFrame(r));
    if (ca.querySelector('.bundle-ghost')) ghosts++;
    const got = getTopVisibleMsgIdx(), want = truth();
    n++;
    const d = Math.abs(got - want);
    if (d > 1) { far++; if (d > worst) { worst = d; ex = { got, want }; } }
  }
  return { n, far, worst, ghosts, ex };
});
check(`A1 the reading matches the screen at ${a1.n} scroll positions (${a1.ghosts} with album rows in the window); ${a1.far} off by more than one`, a1.ghosts > 0 && a1.far === 0, JSON.stringify(a1));

// ---------- the small chat ----------
await page.reload();
await page.waitForSelector('#in-folder', { state: 'attached' });
await page.evaluate(() => { window.__alerts = []; window.alert = m => window.__alerts.push(String(m)); });
await loadFixture(page, DA);
await settle(page, 800);
const idxOf = pred => page.evaluate(src => state.messages.findIndex(new Function('m', 'return ' + src)), pred);

// ---------- A2 · BUG-02 ----------
console.log('\nA2  a bookmarked video plays when tapped');
const vid = await idxOf("/VIDEO/.test(m.attachment || '')");
await page.evaluate(async i => { await toggleBookmark(i); openBookmarks(); }, vid);
await page.waitForSelector('#bookmarks.open .bm-thumb-video', { timeout: 10000 }).catch(() => {});
await page.click('#bookmarks .bm-thumb-video').catch(() => {});
await page.waitForSelector('#media-player.open', { timeout: 5000 }).catch(() => {});
const a2 = await page.evaluate(() => {
  const mp = $('media-player');
  const r = mp.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { open: mp.classList.contains('open'), onTop: !!(top && mp.contains(top)), video: !!$('mp-content').querySelector('video') };
});
check('A2 tapping the video in Bookmarks opens the player, on top', a2.open && a2.onTop && a2.video, JSON.stringify(a2));
await page.evaluate(() => { closeMediaPlayer(); $('bookmarks').classList.remove('open'); });

// ---------- A3 · BUG-03 ----------
console.log('\nA3  imported bookmarks show who, when and what');
const reply = await idxOf("/let us go back in spring/.test(m.text || '')");
const file = path.resolve('tests/out/audit-bookmarks.json');
const exported = await page.evaluate(i => {
  const m = state.messages[i];
  return { type: 'whatsapp-chat-viewer-bookmarks', version: 1, bookmarks: [{ idx: i, added: 1, note: 'our beach', date: m.date, time: m.time, sender: m.sender, text: m.text, attachment: null }] };
}, reply);
fs.writeFileSync(file, JSON.stringify(exported));
await page.evaluate(async () => { for (const k of Object.keys(state.chatMeta.bookmarks || {})) await toggleBookmark(+k); });
await page.setInputFiles('#bm-import-input', file);
await page.waitForFunction(() => $('bookmarks').classList.contains('open') && $('bm-body').querySelector('.bm-item'), null, { timeout: 10000 }).catch(() => {});
const a3 = await page.evaluate(i => {
  const card = $('bm-body').querySelector('.bm-item');
  const m = state.messages[i];
  return { text: card ? card.textContent : '', who: getResolvedDisplayName(m.sender) || m.sender, stored: state.chatMeta.bookmarks[i] };
}, reply);
check('A3 the imported bookmark names the sender and shows the message and its note', a3.text.includes(a3.who) && a3.text.includes('let us go back in spring') && a3.text.includes('our beach') && !/System ·/.test(a3.text), JSON.stringify(a3).slice(0, 400));
await page.evaluate(() => $('bookmarks').classList.remove('open'));

// ---------- A5 · BUG-05 ----------
console.log('\nA5  replies follow a corrected sender');
const quoted = await idxOf("m.text === 'the pebble beach at dawn was lovely'");
const a5 = await page.evaluate(async ([q, r]) => {
  const before = { quotedIdx: state.messages[r].quotedIdx, quotedSender: state.messages[r].quotedSender };
  await changeCorrections(c => { c.msgs[fpOf(q)] = { sender: 'Bo Chen' }; });
  await new Promise(res => setTimeout(res, 400));
  const after = { sender: state.messages[q].sender, quotedSender: state.messages[r].quotedSender };
  const el = state.messageEls[r];
  const shown = el ? (el.querySelector('.quoted-sender') || {}).textContent || '' : null;
  await changeCorrections(c => { delete c.msgs[fpOf(q)]; });
  await new Promise(res => setTimeout(res, 400));
  return { before, after, shown, back: state.messages[r].quotedSender };
}, [quoted, reply]);
check('A5 the reply quotes the corrected sender (and goes back on undo)', a5.before.quotedIdx === quoted && a5.after.sender === 'Bo Chen' && a5.after.quotedSender === 'Bo Chen' && a5.back === 'Ann Lee' && (a5.shown == null || a5.shown.includes('Bo')), JSON.stringify(a5));

// ---------- A6 · UI-03 ----------
console.log('\nA6  Tab stays inside the open overlay');
async function tabStaysIn(open, sel, close) {
  await page.evaluate(open);
  await page.waitForSelector(sel + '.open', { timeout: 10000 });
  await settle(page, 500);
  const escaped = [];
  for (let k = 0; k < 30; k++) {
    await page.keyboard.press('Tab');
    const out = await page.evaluate(s => { const a = document.activeElement; const o = document.querySelector(s); return a && a !== document.body && !o.contains(a) ? (a.id || a.className || a.tagName) : null; }, sel);
    if (out) escaped.push(out);
  }
  await page.evaluate(close);
  return escaped;
}
await page.evaluate(async i => { await toggleBookmark(i); }, reply);
const bmEsc = await tabStaysIn(() => openBookmarks(), '#bookmarks', () => $('bookmarks').classList.remove('open'));
check('A6 Bookmarks: 30 Tabs never leave the panel', bmEsc.length === 0, bmEsc.slice(0, 4).join(', '));
const memEsc = await tabStaysIn(() => openAnalytics(), '#analytics', () => closeAnalytics());
check('A6 Memories: 30 Tabs never leave it', memEsc.length === 0, memEsc.slice(0, 4).join(', '));
const albEsc = await tabStaysIn(() => openBundleGallery(state.bundles[0]), '#bundle-gallery', () => closeBundleGallery());
check('A6 an album: 30 Tabs never leave it', albEsc.length === 0, albEsc.slice(0, 4).join(', '));
const back = await page.evaluate(async () => {
  $('bookmarks-btn').focus();
  $('bookmarks-btn').click();
  await new Promise(r => setTimeout(r, 300));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await new Promise(r => setTimeout(r, 300));
  return { open: $('bookmarks').classList.contains('open'), focus: document.activeElement && document.activeElement.id };
});
check('A6 Esc closes Bookmarks and gives focus back to the button that opened it', !back.open && back.focus === 'bookmarks-btn', JSON.stringify(back));

/* A6b (2026-11-23 scan): a dialog opened and closed on top of a panel gives
   the panel its keyboard boundary back. Before, the viewer held one trap at
   a time: after the ⓘ box closed over Bookmarks, 24 of 30 Tabs went to the
   toolbar behind it. Strict here: focus on <body> (out of the page) counts
   as escaped too. */
async function tabStrict(sel) {
  const escaped = [];
  for (let k = 0; k < 30; k++) {
    await page.keyboard.press('Tab');
    const out = await page.evaluate(s => { const a = document.activeElement; return a && document.querySelector(s).contains(a) ? null : (a ? a.id || a.className || a.tagName : 'none'); }, sel);
    if (out) escaped.push(out);
  }
  return escaped;
}
const stacked = {};
await page.evaluate(async i => { await toggleBookmark(i); }, reply);
for (const [name, open, close, sel] of [
  ['Bookmarks', () => openBookmarks(), () => closeBookmarks(), '#bookmarks'],
  ['Memories', () => openAnalytics(), () => closeAnalytics(), '#analytics'],
]) {
  await page.evaluate(open);
  await page.waitForSelector(sel + '.open', { timeout: 10000 });
  await settle(page, 500);
  await page.evaluate(() => openInfoModal());
  await settle(page, 300);
  const inInfo = await tabStrict('#info-modal');
  await page.evaluate(() => closeInfoModal());
  await settle(page, 300);
  const focusBack = await page.evaluate(s => document.querySelector(s).contains(document.activeElement), sel);
  stacked[name] = { inInfo: inInfo.length, focusBack, escaped: await tabStrict(sel) };
  await page.evaluate(close);
  await settle(page, 300);
}
check('A6b a dialog over Bookmarks keeps Tab inside it, and closing it gives Bookmarks its boundary back', stacked.Bookmarks.inInfo === 0 && stacked.Bookmarks.focusBack && stacked.Bookmarks.escaped.length === 0, JSON.stringify(stacked.Bookmarks).slice(0, 200));
check('A6b the same over Memories', stacked.Memories.inInfo === 0 && stacked.Memories.focusBack && stacked.Memories.escaped.length === 0, JSON.stringify(stacked.Memories).slice(0, 200));
const reset = await page.evaluate(async () => {
  openBookmarks(); await new Promise(r => setTimeout(r, 200));
  openInfoModal(); await new Promise(r => setTimeout(r, 200));
  closeInfoModal(); closeBookmarks(); await new Promise(r => setTimeout(r, 200));
  closeBookmarks(); closeInfoModal();          // closing twice must not take anyone else's boundary
  return { open: !!document.querySelector('#bookmarks.open, #info-modal.open') };
});
const free = await tabStrict('body');
check('A6b with everything closed, Tab moves through the page again (no boundary left behind)', !reset.open && free.length === 0 && await page.evaluate(() => document.activeElement !== document.body), JSON.stringify(reset));
await page.evaluate(async i => { await toggleBookmark(i); }, reply);

// ---------- A7 · UI-05 ----------
console.log('\nA7  no blocking alert() boxes');
await page.evaluate(async () => { for (const k of Object.keys(state.chatMeta.bookmarks || {})) await toggleBookmark(+k); openBookmarks(); });
await page.click('#bm-export');
await settle(page, 300);
const a7 = await page.evaluate(() => ({ alerts: window.__alerts.slice(), toast: $('corr-toast').classList.contains('open') ? $('corr-toast').textContent : '' }));
check('A7 "Export" with no bookmarks says so in the quiet notice, not an alert box', a7.alerts.length === 0 && /no bookmarks|nothing/i.test(a7.toast), JSON.stringify(a7));
await page.evaluate(() => $('bookmarks').classList.remove('open'));
const html = fs.readFileSync(VIEWER, 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
const alertCalls = (scripts.match(/(^|[^\w.$])alert\(/g) || []).length;
check(`A7 the viewer's code calls alert() nowhere (${alertCalls} found)`, alertCalls === 0, String(alertCalls));

// ---------- A4 · BUG-04 ----------
console.log('\nA4  bookmarks kept aside for one chat stay in that chat');
const chatA = await page.evaluate(async () => {
  // A bookmark on a message this export does not contain (kept aside, L-25).
  const raw = await dbGet(state.chatId);
  raw.bookmarks = { ...(raw.bookmarks || {}), fzzzzzz: { added: 1, note: 'kept aside', text: 'from a newer export' } };
  await dbPut(raw);
  return state.chatId;
});
await page.reload();
await page.waitForSelector('#in-folder', { state: 'attached' });
await loadFixture(page, DA);          // chat A again: its kept-aside bookmark is read
await settle(page, 600);
// Then the reader drops chat B onto the open page (no reload) and bookmarks something.
await dropFolder(page, DB);
await settle(page, 600);
const a4 = await page.evaluate(async a => {
  await toggleBookmark(2);
  const b = await dbGet(state.chatId);
  const aRec = await dbGet(a);
  return { chatB: state.chatId, chatA: a, bKeys: Object.keys(b.bookmarks || {}), aKept: !!(aRec.bookmarks || {}).fzzzzzz };
}, chatA);
check("A4 chat B's bookmarks hold only its own; chat A still keeps its kept-aside one", a4.chatB !== a4.chatA && a4.bKeys.length === 1 && !a4.bKeys.includes('fzzzzzz') && a4.aKept, JSON.stringify(a4));

// ---------- A11 · what the viewer decided on its own ----------
console.log('\nA11 what the viewer worked out by itself');
await page.reload();
await page.waitForSelector('#in-folder', { state: 'attached' });
await loadFixture(page, DA);
await settle(page, 600);
const a11 = await page.evaluate(async () => {
  await new Promise(r => { const w = () => state.trigramIndex ? r() : setTimeout(w, 100); w(); });
  openCorrModal();
  const sec = document.querySelector('#corr-modal .corr-read');
  const text = sec ? sec.textContent : '';
  const btn = sec && [...sec.querySelectorAll('button')].find(b => /Show the line/.test(b.textContent));
  return { text, hasBtn: !!btn };
});
check('A11 it says what it decided: replies linked, albums, the search index', /Replies linked to the message they quote: 1/.test(a11.text) && /Albums made from photos sent together: 1/.test(a11.text) && /search index of \d+ messages/.test(a11.text), a11.text);
check('A11 a name it read as a notice is named, with a way to that line', /“Weekend Trip” appears only in group-notice lines \(1\)/.test(a11.text) && a11.hasBtn, a11.text);
await page.click('#corr-modal .corr-read button');
await page.waitForSelector('#corr-sheet.open', { timeout: 5000 }).catch(() => {});
const a11b = await page.evaluate(() => {
  const open = $('corr-sheet').classList.contains('open');
  closeCorrSheet();
  setLanguage('zh'); openCorrModal();
  const zh = document.querySelector('#corr-modal .corr-read').textContent;
  closeCorrModal(); setLanguage('en');
  return { open, zh };
});
check('A11 "Show the line" opens "Not right?" on it; in Chinese too', a11b.open && /查看器自己判断的事/.test(a11b.zh) && /“?"?Weekend Trip"?”?只出现在 1 行群通知里/.test(a11b.zh), JSON.stringify(a11b));

// ---------- A10 · Save chat as PDF ----------
console.log('\nA10 Save chat as PDF');
// Lai's time zone: east of Greenwich a UTC date is the day before.
await (await page.context().newCDPSession(page)).send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Shanghai' });
await page.reload();
await page.waitForSelector('#in-folder', { state: 'attached' });
await loadFixture(page, DA);
await settle(page, 600);
await fromMenu(page, 'export-pdf-item');
await page.waitForSelector('#pdf-modal.open', { timeout: 5000 }).catch(() => {});
const a10 = await page.evaluate(() => {
  const last = state.messages[state.messages.length - 1], first = state.messages[0];
  const day = d => { const x = new Date(parseDateMs(d)); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const prev = $('pdf-preview').textContent;
  return {
    open: $('pdf-modal').classList.contains('open'), menuClosed: !$('refresh-dropdown').classList.contains('open'),
    albumCards: (prev.match(/Album · 4 photos/g) || []).length, photoCards: (prev.match(/Photo\b/g) || []).length,
    from: $('pdf-from').value, to: $('pdf-to').value, wantFrom: day(first.date), wantTo: day(last.date),
    summary: $('pdf-summary').textContent, n: state.messages.length,
    noToolbarButton: !document.getElementById('export-pdf-btn') && !document.getElementById('pm-pdf-btn'),
  };
});
check('A10 ⚙ → Save chat as PDF opens it (the menu closes); no extra header or profile button', a10.open && a10.menuClosed && a10.noToolbarButton, JSON.stringify(a10));
check('A10 an album of 4 photos is one card, as in the chat', a10.albumCards === 1 && a10.photoCards === 0 && new RegExp(`^${a10.n - 3} messages`).test(a10.summary), JSON.stringify(a10));
check('A10 the days offered are the chat\'s own first and last day (local time)', a10.from === a10.wantFrom && a10.to === a10.wantTo, JSON.stringify(a10));
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#pdf-download-btn')]);
const pdfPath = path.resolve('tests/out/audit-chat.pdf');
await dl.saveAs(pdfPath);
const pdf = fs.readFileSync(pdfPath);
const pages = (pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length;
const a10b = await page.evaluate(() => ({ closed: !$('pdf-modal').classList.contains('open'), toast: $('corr-toast').textContent }));
check(`A10 "Download PDF" saves a real PDF (${pages} page(s), ${Math.round(pdf.length / 1024)} KB) and says so`, pdf.slice(0, 8).toString() === '%PDF-1.4' && pages >= 1 && /\.pdf$/.test(dl.suggestedFilename()) && a10b.closed && /PDF/.test(a10b.toast), JSON.stringify({ name: dl.suggestedFilename(), a10b }));
const a10c = await page.evaluate(async () => {
  openChatPdfModal();
  setLanguage('zh');
  const zh = [$('pdf-title').textContent, $('pdf-preview').textContent.includes('相册 · 4 张照片') || renderChatPdfPreview() || $('pdf-preview').textContent.includes('相册 · 4 张照片')];
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const closed = !$('pdf-modal').classList.contains('open');
  setLanguage('en');
  return { zh, closed };
});
check('A10 in Chinese too; Esc closes it', a10c.zh[0] === '把聊天保存为 PDF' && a10c.zh[1] && a10c.closed, JSON.stringify(a10c));

// A10b — what the independent review found in it.
const DP = 'tests/out/fx-audit-pdf';
writeChat(DP, [
  '[05/04/2026, 09:00:00] Ann Lee: a short hello',
  '[05/04/2026, 09:01:00] Bo Chen: ' + Array.from({ length: 140 }, (_, i) => `line ${i + 1} of a long letter`).join('\n'),
  '[05/04/2026, 09:02:00] Ann Lee: changed my mind <This message was edited>',
], {});
const a10d = await page.evaluate(async () => {
  // Chat A's dialog left on "dates" …
  openChatPdfModal();
  $('pdf-range').value = 'dates'; $('pdf-from').value = '2026-02-02'; $('pdf-to').value = '2026-02-02';
  renderChatPdfPreview();
  return { range: $('pdf-range').value };
});
await dropFolder(page, DP);                      // … and another chat is opened while it is open
await settle(page, 600);
const a10e = await page.evaluate(async () => {
  const closedOnLoad = !$('pdf-modal').classList.contains('open');
  openChatPdfModal();
  const fresh = { range: $('pdf-range').value, from: $('pdf-from').value, to: $('pdf-to').value, edited: /edited/.test($('pdf-preview').textContent) };
  const long = state.messages.findIndex(m => /line 140 of/.test(m.text || ''));
  const pages = b => (new TextDecoder('latin1').decode(b).match(/\/Type \/Page\b/g) || []).length;
  const longPages = pages(await buildChatPdfBytes([long], { lightPaper: true }));
  // Print mode: lasts until afterprint, however print() behaves.
  const realPrint = window.print; window.print = () => {};
  $('pdf-theme').value = 'light';
  printChatPdf();
  document.body.classList.add('theme-dark');
  const them = document.querySelector('#chat-print-view .pdf-msg-row.them .pdf-bubble');
  const bubble = them ? getComputedStyle(them).backgroundColor : '';
  await new Promise(r => setTimeout(r, 2000));
  const still = document.body.classList.contains('print-chat');
  window.dispatchEvent(new Event('afterprint'));
  const after = document.body.classList.contains('print-chat');
  document.body.classList.remove('theme-dark'); window.print = realPrint; $('pdf-theme').value = 'current';
  return { closedOnLoad, fresh, longPages, bubble, still, after };
});
check('A10 another chat opened: the dialog closed, and it starts again with that chat (whole chat, its own days)', a10d.range === 'dates' && a10e.closedOnLoad && a10e.fresh.range === 'all' && a10e.fresh.from === '2026-04-05' && a10e.fresh.to === '2026-04-05', JSON.stringify({ a10d, a10e }));
check(`A10 a 140-line message goes on over ${a10e.longPages} pages (none of it cut off); "edited" shows`, a10e.longPages >= 3 && a10e.fresh.edited, JSON.stringify(a10e));
check('A10 printing on light paper from the dark theme: light bubbles; print mode lasts until printing ends', a10e.bubble === 'rgb(255, 255, 255)' && a10e.still && !a10e.after, JSON.stringify(a10e));

// ---------- A9 · ALG-02 ----------
console.log('\nA9  two-character CJK searches: indexed, and exactly right');
const DZ = 'tests/out/fx-audit-zh';
if (!fs.existsSync(DZ + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', DZ, '--format', 'android-zh', '--messages', '3000', '--media', '5'], { stdio: 'ignore' });
await page.reload();
await page.waitForSelector('#in-folder', { state: 'attached' });
await loadFixture(page, DZ);
await page.waitForFunction(() => !!state.trigramIndex, null, { timeout: 60000 });
const a9 = await page.evaluate(() => {
  // Every two-character window of real messages (plus Japanese, Korean and
  // mixed pairs that occur nowhere), searched with and without the index.
  const qs = new Set(['사랑', 'ありがと'.slice(0, 2), 'a好', '好a', '吃饭', 'ok']);
  for (let i = 0; i < state.messages.length && qs.size < 80; i += 37) {
    const t = state.messages[i].text || '';
    for (let p = 0; p + 2 <= t.length && qs.size < 80; p += 3) qs.add(t.slice(p, p + 2));
  }
  const idx = state.trigramIndex;
  let used = 0, wrong = [];
  for (const q of qs) {
    const ql = searchFold(q).trim();
    if (ql.length !== 2) continue;
    if (searchCandidates(ql)) used++;
    doSearch(q); const a = state.matches.slice();
    state.trigramIndex = null; doSearch(q); const b = state.matches.slice(); state.trigramIndex = idx;
    if (a.length !== b.length || a.some((x, k) => x !== b[k])) wrong.push(q);
  }
  doSearch('');
  return { tried: qs.size, used, wrong };
});
check(`A9 ${a9.tried} two-character searches: ${a9.used} used the index, every one equals a full read`, a9.used >= 20 && a9.wrong.length === 0, JSON.stringify(a9));

check('A8 zero network requests', net.length === 0, net.join(', '));
check('A8 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
