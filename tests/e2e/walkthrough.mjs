#!/usr/bin/env node
/* ============================================================
   test:walk — what five imagined readers ran into (2026-11-23)

   Lai: "play a few people with real personalities and use the site; see
   what is missing and what the UI could do better." Each finding that held
   up is reproduced here first, then fixed.

     W1  the phone's Back button (Android back, iPhone swipe): closes the top
         photo / panel / dialog — one layer per press, like Esc — instead of
         leaving the site and losing the chat; Esc / ✕ leave no extra steps
         behind; with only the chat open, Back goes to the chat list (option
         E step 1, 2026-11-25) and one tap opens the chat again; Back on the
         list leaves
     W2  search on a phone: the results cover the screen (the chat was
         squeezed to a 110 px strip); tapping one closes them and shows the
         message, with "Back to results"; on a computer they stay side by side
     W3  removing a bookmark (×, or the ☆ in the chat when it has a note) can be
         undone — the note comes back with it, stored
     W4  the first open follows the device's dark / light setting, live, until
         the reader picks a theme; a picked theme stays
     W5  the chat's name and photo in the header are a real button (Tab,
         Enter); "Contact info" is in the ⚙ menu too
     W6  the "where am I" strip names a photo, a voice message, a sticker as
         WhatsApp does, not by file name ("📎 00000002-AUDIO-…")
     W7  Save as PDF with more than 2,000 messages: "The whole chat" saved
         only the first 2,000 and said so in small print; now it is in parts
         — "Part 1 of 3", next / previous, the file named by its part, and
         the dialog stays open on the next part after a download
     W8  a phone keeps more of the screen for the chat: "Jump to date" is in
         the ⚙ menu instead of a row of its own (search, date and timeline
         took 270 of 844 px); a computer keeps the row
     W9  small things: a phone's Settings has no "chat column width" (no
         meaning there); on an iPhone / iPad the start page leads with
         "Pick ZIP" (Safari cannot pick a folder)
     W11 a wrong file dropped: plain words and the export steps first, the
         technical details folded away (no "send it to the maintainer");
         "1 file" said as one
     W10 zero network requests, no page errors

   Usage: node tests/e2e/walkthrough.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { chromium, VIEWER, makeChecker, settle, waitForChat } from './harness.mjs';

const { results, check } = makeChecker();
const FX = 'tests/out/fx-walk';
if (!fs.existsSync(FX + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', FX, '--messages', '1500', '--seed', '11'], { stdio: 'ignore' });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const page = await context.newPage();
const net = [], errors = [];
await page.route('**/*', r => { const u = r.request().url(); if (/^(file|blob|data):/.test(u)) return r.continue(); net.push(u); return r.abort(); });
page.on('pageerror', e => errors.push(String(e.message || e)));
// A page the reader came from, so "leaving" has somewhere to go.
await page.goto('about:blank');
await page.goto(pathToFileURL(VIEWER).href);
await page.setInputFiles('#in-folder', FX);
await waitForChat(page);
await settle(page, 600);

/* The phone's Back: one step back in the browser's history. */
async function back() {
  await page.evaluate(() => history.back()).catch(() => {});
  await page.waitForTimeout(450);
}
const here = () => page.evaluate(() => ({ url: location.href, chat: typeof state !== 'undefined' ? state.messages.length : 0 })).catch(() => ({ url: 'gone', chat: 0 }));
const isOpen = sel => page.evaluate(s => !!document.querySelector(s + '.open'), sel).catch(() => false);

// ---------- W1 ----------
console.log('\nW1  the phone\'s Back button');
await page.evaluate(() => { const i = state.galleryItems ? state.galleryItems.find(it => it.type === 'photo') : null; openGallery(); });
await page.waitForSelector('#gallery.open .gal-clickable');
await page.click('#gallery .gal-clickable');
await page.waitForSelector('#lightbox.open');
await back();
const w1a = { lightbox: await isOpen('#lightbox'), gallery: await isOpen('#gallery'), ...(await here()) };
check('W1 Back closes the photo first; the gallery under it stays', !w1a.lightbox && w1a.gallery && /whatsapp_viewer/.test(w1a.url) && w1a.chat > 0, JSON.stringify(w1a));
await back();
const w1b = { gallery: await isOpen('#gallery'), ...(await here()) };
check('W1 a second Back closes the gallery; the chat is still there', !w1b.gallery && /whatsapp_viewer/.test(w1b.url) && w1b.chat > 0, JSON.stringify(w1b));

// Closed with Esc / ✕: no step is left behind for Back to "close" again.
await page.evaluate(() => openBookmarks());
await page.waitForSelector('#bookmarks.open');
await page.keyboard.press('Escape');
await page.waitForTimeout(450);
await page.evaluate(() => openSettings());
await page.waitForSelector('#settings-modal.open');
await page.click('#settings-close, #settings-modal [id$="-close"]').catch(() => page.evaluate(() => closeSettings()));
await page.waitForTimeout(450);
// Only the chat open (option E step 1, 2026-11-25): Back goes to the chat
// list, as in WhatsApp — the chat is kept, one tap opens it again.
await Promise.all([page.waitForEvent('load', { timeout: 10000 }).catch(() => null), back()]);
await page.waitForSelector('#recent-chats .rc-card', { timeout: 15000 }).catch(() => {});
const w1c = { list: await page.evaluate(() => document.querySelectorAll('#recent-chats .rc-card').length).catch(() => 0), open: await page.evaluate(() => document.body.classList.contains('chat-open')).catch(() => true), ...(await here()) };
check('W1 with only the chat open, Back goes to the chat list (still in the viewer)', /whatsapp_viewer/.test(w1c.url) && !w1c.open && w1c.list > 0, JSON.stringify(w1c));
let chooser = false;
page.once('filechooser', () => { chooser = true; });
await page.tap('#recent-chats .rc-card');
await waitForChat(page); await settle(page, 500);
check('W1 one tap on it opens the chat again, without choosing any file', !chooser && (await here()).chat > 0);
// A search panel on a phone is a layer too.
await page.evaluate(() => { $('search-input').value = 'the'; doSearch('the'); openSearchPanel(); });
await page.waitForTimeout(300);
await back();
const w1d = { panel: await page.evaluate(() => document.body.classList.contains('search-open')), ...(await here()) };
check('W1 Back closes the search results panel; the chat stays', !w1d.panel && w1d.chat > 0, JSON.stringify(w1d));
// Back from the chat goes to the list; Back on the list leaves the viewer.
await Promise.all([page.waitForEvent('load', { timeout: 10000 }).catch(() => null), back()]);
await page.waitForSelector('#recent-chats .rc-card', { timeout: 15000 }).catch(() => {});
const w1f = { open: await page.evaluate(() => document.body.classList.contains('chat-open')).catch(() => true), ...(await here()) };
await page.evaluate(() => history.back()).catch(() => {});
await page.waitForTimeout(900);
const w1e = await here();
check('W1 after a layer closed, Back from the chat goes to the list (does not leave)', /whatsapp_viewer/.test(w1f.url) && !w1f.open, JSON.stringify(w1f));
check('W1 Back on the list leaves the viewer', !/whatsapp_viewer/.test(w1e.url), JSON.stringify(w1e));

// The page never starts a history step of its own when something closes:
// one in flight cancelled a reload that came right after (story suite).
await page.goto(pathToFileURL(VIEWER).href);
await page.setInputFiles('#in-folder', FX);
await waitForChat(page);
await page.evaluate(() => openBookmarks());
await page.waitForSelector('#bookmarks.open');
await page.evaluate(() => closeBookmarks());
let reloaded = true;
await page.reload().catch(e => { reloaded = String(e.message || e).slice(0, 80); });
check('W1 closing a panel and reloading at once: the reload happens', reloaded === true && await page.$('#in-folder') !== null, String(reloaded));

// ---------- W2 ----------
console.log('\nW2  search on a phone');
await page.goto(pathToFileURL(VIEWER).href);
await page.setInputFiles('#in-folder', FX);
await waitForChat(page);
await settle(page, 400);
await page.fill('#search-input', 'song');
await page.press('#search-input', 'Enter');
await page.waitForFunction(() => document.body.classList.contains('search-open') && document.querySelector('#sp-list .sp-result'), null, { timeout: 15000 });
await settle(page, 300);
const w2a = await page.evaluate(() => ({ panel: $('search-panel').getBoundingClientRect().width, vw: innerWidth }));
check('W2 on a phone the results use the whole width', w2a.panel >= w2a.vw - 2, JSON.stringify(w2a));
const target = await page.evaluate(() => +document.querySelector('#sp-list .sp-result').dataset.matchIdx);
await page.click('#sp-list .sp-result');
await page.waitForTimeout(900);
const w2b = await page.evaluate(i => {
  const row = state.messageEls[i], r = row && row.getBoundingClientRect(), ca = $('chat-area').getBoundingClientRect();
  const pill = $('chat-back-pill');
  return { panel: document.body.classList.contains('search-open'), visible: !!r && r.bottom > ca.top && r.top < ca.bottom && r.width > 0, chatW: Math.round(ca.width), pill: !pill.hidden && pill.textContent.trim() };
}, target);
check('W2 tapping a result closes the results and shows that message across the screen', !w2b.panel && w2b.visible && w2b.chatW >= 380, JSON.stringify(w2b));
check('W2 a "Back to results" button appears', /results/i.test(w2b.pill || ''), JSON.stringify(w2b));
await page.click('#chat-back-pill .cbp-label').catch(() => page.click('#chat-back-pill'));
await page.waitForTimeout(400);
const w2c = await page.evaluate(() => ({ panel: document.body.classList.contains('search-open'), cards: document.querySelectorAll('#sp-list .sp-result').length, pill: !$('chat-back-pill').hidden }));
check('W2 it brings the same results back', w2c.panel && w2c.cards > 0 && !w2c.pill, JSON.stringify(w2c));
await page.setViewportSize({ width: 1280, height: 800 });
await page.waitForTimeout(300);
const w2d = await page.evaluate(() => ({ panel: $('search-panel').getBoundingClientRect().width, chat: $('chat-area').getBoundingClientRect().width }));
await page.click('#sp-list .sp-result');
await page.waitForTimeout(600);
const w2e = await page.evaluate(() => ({ open: document.body.classList.contains('search-open'), pill: !$('chat-back-pill').hidden }));
check('W2 on a computer the results stay beside the chat (the sidebar too at 1280 px), open after a tap', w2d.panel < 500 && w2d.chat >= 560 && w2e.open && !w2e.pill, JSON.stringify({ ...w2d, ...w2e }));
await page.setViewportSize({ width: 390, height: 844 });
await page.evaluate(() => closeSearchPanel());

// ---------- W3 ----------
console.log('\nW3  removing a bookmark can be undone');
const bmI = await page.evaluate(async () => { const i = state.messages.findIndex((m, j) => j > 20 && !m.isSystem && m.text); await toggleBookmark(i); state.chatMeta.bookmarks[i].note = 'our first trip'; await dbPut(state.chatMeta); openBookmarks(); return i; });
await page.waitForSelector('#bookmarks.open .bm-remove');
await page.click('#bookmarks .bm-remove');
await page.waitForTimeout(300);
const w3a = await page.evaluate(i => ({ gone: !state.chatMeta.bookmarks[i], undo: [...document.querySelectorAll('#corr-toast.open .corr-toast-undo')].map(b => b.textContent) }), bmI);
check('W3 × removes the bookmark and offers Undo', w3a.gone && w3a.undo.length === 1, JSON.stringify(w3a));
await page.click('#corr-toast .corr-toast-undo');
await page.waitForTimeout(400);
const w3b = await page.evaluate(async i => { const r = await dbGet(state.chatId); const k = 'f' + state.fps[i].toString(36); return { mem: state.chatMeta.bookmarks[i] && state.chatMeta.bookmarks[i].note, db: r.bookmarks[k] && r.bookmarks[k].note, card: (document.querySelector('#bookmarks .bm-note') || {}).textContent || null }; }, bmI);
check('W3 Undo brings the bookmark back with its note, stored', w3b.mem === 'our first trip' && w3b.db === 'our first trip' && w3b.card === 'our first trip', JSON.stringify(w3b));
await page.evaluate(() => closeBookmarks());
await page.evaluate(i => toggleBookmark(i), bmI);           // the ☆ in the chat (or B)
await page.waitForTimeout(300);
const w3c = await page.evaluate(i => ({ gone: !state.chatMeta.bookmarks[i], undo: !!document.querySelector('#corr-toast.open .corr-toast-undo') }), bmI);
await page.click('#corr-toast .corr-toast-undo').catch(() => {});
await page.waitForTimeout(400);
const w3d = await page.evaluate(i => state.chatMeta.bookmarks[i] && state.chatMeta.bookmarks[i].note, bmI);
check('W3 un-starring a bookmark with a note offers Undo too, and it works', w3c.gone && w3c.undo && w3d === 'our first trip', JSON.stringify({ ...w3c, w3d }));

// ---------- W4 ----------
console.log('\nW4  the device\'s dark / light setting');
{
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  const p2 = await ctx2.newPage();
  await p2.route('**/*', r => { const u = r.request().url(); if (/^(file|blob|data):/.test(u)) return r.continue(); net.push(u); return r.abort(); });
  p2.on('pageerror', e => errors.push(String(e.message || e)));
  await p2.goto(pathToFileURL(VIEWER).href);
  const theme = () => p2.evaluate(() => ({ s: settings.theme, dark: document.body.classList.contains('theme-dark') }));
  const a = await theme();
  // 2026-11-29 (Lai): a new reader lands on the panda green page whatever the
  // device says; following the device's dark mode is a switch in Settings → Look.
  const look = () => p2.evaluate(() => ({ s: settings.theme, skin: settings.skin, accent: settings.accent, dark: document.body.classList.contains('theme-dark'), follow: $('set-theme-follow').checked }));
  const a1 = await look();
  check('W4 a dark phone opens the viewer on Light + Panda + Bamboo the first time', a.s === 'light' && !a.dark && a1.skin === 'panda' && a1.accent === 'bamboo' && !a1.follow, JSON.stringify(a1));
  await p2.evaluate(() => openSettings('look'));
  await p2.tap('#set-theme-follow');
  await p2.waitForTimeout(200);
  const a2 = await look();
  check('W4 the switch "Follow this device’s dark mode" turns it dark on a dark device', a2.follow && a2.s === 'dark' && a2.dark, JSON.stringify(a2));
  await p2.emulateMedia({ colorScheme: 'light' });
  await p2.waitForTimeout(300);
  const b = await theme();
  check('W4 following, it changes to light with the device', b.s === 'light' && !b.dark, JSON.stringify(b));
  await p2.evaluate(() => { document.querySelector('#wp-grid .theme-tile[data-theme="clean"]').click(); closeSettings(); });
  await p2.emulateMedia({ colorScheme: 'dark' });
  await p2.reload();
  const c = await theme();
  check('W4 tapping a theme stops following: it stays, whatever the device says', c.s === 'clean' && !c.dark, JSON.stringify(c));
  await ctx2.close();
}

// ---------- W5 ----------
console.log('\nW5  the header name is a button');
await page.setViewportSize({ width: 1280, height: 800 });
await page.evaluate(() => document.activeElement && document.activeElement.blur());
let reached = null;
for (let k = 0; k < 6 && !reached; k++) {
  await page.keyboard.press('Tab');
  reached = await page.evaluate(() => { const a = document.activeElement; return a && (a.id === 'contact-info' || a.id === 'avatar' || a.closest('#contact-info')) ? (a.getAttribute('role') || a.tagName) : null; });
}
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
// Since option E step 2 the name opens This day; Contact info is its button.
const w5d = await isOpen('#day-panel');
await page.evaluate(() => { const b = document.querySelector('#day-body .day-info-btn'); if (b) b.click(); });
await page.waitForTimeout(400);
const w5a = { reached, day: w5d, open: await isOpen('#profile-modal') };
check('W5 Tab reaches the chat\'s name; Enter opens This day, and Contact info from there', !!reached && w5a.day && w5a.open, JSON.stringify(w5a));
await page.evaluate(() => { closeProfileModal(); closeDayPanel(true); });
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.click('#refresh-menu-btn');
const item = await page.$('#refresh-dropdown [data-i18n="menu.contactInfo"]');
if (item) await item.click();
await page.waitForTimeout(400);
check('W5 "Contact info" in the ⚙ menu opens it', !!item && await isOpen('#profile-modal'));
await page.keyboard.press('Escape');
await page.setViewportSize({ width: 390, height: 844 });

// ---------- W6 ----------
console.log('\nW6  the "where am I" strip');
const strip = await page.evaluate(() => {
  const at = (re, cap) => state.messages.find(m => re.test(m.attachment || '') && (cap ? m.text : !m.text));
  const P = m => m ? positionPreview(m) : null;
  return { photo: P(at(/PHOTO/)), voice: P(at(/AUDIO/, true)), sticker: P(at(/STICKER/)), fake: positionPreview({ attachment: '00000002-AUDIO-2023-09-04.opus', text: '' }), doc: positionPreview({ attachment: 'Week 3 (Statistics).pdf', text: '' }) };
});
const onScreen = await page.evaluate(async () => {
  const i = state.messages.findIndex(m => /PHOTO/.test(m.attachment || '') && !m.text);
  await navigateTo(i);
  await new Promise(r => setTimeout(r, 600));
  return $('ps-msg').textContent;
});
check('W6 a photo, a voice message (with its caption) and a sticker are named, not shown as file names', strip.photo === '📷 Photo' && /^🎤 I love this song/.test(strip.voice || '') && strip.sticker === '✨ Sticker' && strip.fake === '🎤 Voice message' && /^📄 Week 3/.test(strip.doc) && !/PHOTO|AUDIO|STICKER/.test(Object.values(strip).join(' ')), JSON.stringify(strip));
check('W6 the strip itself shows it', !/PHOTO|AUDIO|STICKER|📎/.test(onScreen), onScreen);

// ---------- W7 ----------
console.log('\nW7  Save as PDF in parts');
{
  const FXP = 'tests/out/fx-walk-pdf';
  if (!fs.existsSync(FXP + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', FXP, '--messages', '4600', '--media', '20', '--seed', '12'], { stdio: 'ignore' });
  const ctx3 = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  const p3 = await ctx3.newPage();
  await p3.route('**/*', r => { const u = r.request().url(); if (/^(file|blob|data):/.test(u)) return r.continue(); net.push(u); return r.abort(); });
  p3.on('pageerror', e => errors.push(String(e.message || e)));
  await p3.goto(pathToFileURL(VIEWER).href);
  await p3.setInputFiles('#in-folder', FXP);
  await waitForChat(p3);
  await p3.evaluate(() => openChatPdfModal());
  await p3.waitForSelector('#pdf-modal.open');
  const s1 = await p3.evaluate(() => ({ sum: $('pdf-summary').textContent, parts: !$('pdf-parts').hidden, first: _pdfSelectedIndices[0], n: _pdfSelectedIndices.length }));
  check('W7 "The whole chat" over 2,000 messages says "Part 1 of 3" and offers the next part', /^Part 1 of 3: messages 1–2,000 of 4,\d{3}/.test(s1.sum) && s1.parts && s1.n === 2000, JSON.stringify(s1));
  await p3.click('#pdf-part-next');
  const s2 = await p3.evaluate(() => ({ sum: $('pdf-summary').textContent, first: _pdfSelectedIndices[0], n: _pdfSelectedIndices.length }));
  await p3.click('#pdf-part-next');
  const s3 = await p3.evaluate(() => ({ sum: $('pdf-summary').textContent, n: _pdfSelectedIndices.length, next: $('pdf-part-next').disabled, last: _pdfSelectedIndices[_pdfSelectedIndices.length - 1], lastMsg: (() => { for (let i = state.messages.length - 1; i >= 0; i--) if (!_pdfSkip(i)) return i; })() }));
  check('W7 the parts follow on and the last one ends with the last message', s2.first > s1.first && /^Part 2 of 3: messages 2,001–4,000/.test(s2.sum) && /^Part 3 of 3/.test(s3.sum) && s3.next && s3.last === s3.lastMsg, JSON.stringify({ s2, s3 }));
  await p3.click('#pdf-part-prev');
  await p3.click('#pdf-part-prev');
  const [dl] = await Promise.all([p3.waitForEvent('download', { timeout: 180000 }), p3.click('#pdf-download-btn')]);
  await p3.waitForTimeout(500);
  const after = await p3.evaluate(() => ({ open: $('pdf-modal').classList.contains('open'), sum: $('pdf-summary').textContent }));
  check('W7 the file is named by its part, and the dialog stays open on part 2', / \(part 1 of 3\)\.pdf$/.test(dl.suggestedFilename()) && after.open && /^Part 2 of 3/.test(after.sum), JSON.stringify({ file: dl.suggestedFilename(), ...after }));
  await ctx3.close();
}

// ---------- W8 ----------
console.log('\nW8  the phone\'s toolbar');
{
  const geo = () => page.evaluate(() => ({ dateRow: getComputedStyle(document.querySelector('.tb-date')).display, chromeBottom: Math.round($('position-strip').getBoundingClientRect().bottom), item: (() => { const it = $('date-jump-item'); return !!it && getComputedStyle(it).display !== 'none'; })() }));
  const before = await geo();
  check('W8 on a phone the date row is gone: header, search, timeline and strip end by 235 px (were 275)', before.dateRow === 'none' && before.chromeBottom <= 235, JSON.stringify(before));
  await page.click('#refresh-menu-btn');
  const shown = await page.evaluate(() => { const it = $('date-jump-item'); return !!it && getComputedStyle(it).display !== 'none'; });
  await page.click('#date-jump-item');
  await page.waitForTimeout(300);
  const opened = await page.evaluate(() => ({ row: getComputedStyle(document.querySelector('.tb-date')).display, focus: document.activeElement && document.activeElement.id }));
  const target = await page.evaluate(() => state.messages[Math.floor(state.messages.length / 2)].date);
  const iso = await page.evaluate(d => { const x = new Date(parseDateMs(d)); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }, target);
  await page.evaluate(v => { const dp = $('date-picker'); dp.value = v; dp.dispatchEvent(new Event('change', { bubbles: true })); }, iso);
  await page.waitForTimeout(900);
  const jumped = await page.evaluate(() => ({ row: getComputedStyle(document.querySelector('.tb-date')).display, strip: $('ps-date').textContent }));
  check('W8 ⚙ → "Jump to date…" shows the date box (focused); choosing a day jumps there and puts it away', shown && opened.row !== 'none' && opened.focus === 'date-picker' && jumped.row === 'none' && jumped.strip.length > 0, JSON.stringify({ shown, opened, jumped, iso }));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(200);
  const desk = await geo();
  check('W8 a computer keeps the date box in the toolbar, and no menu item for it', desk.dateRow !== 'none' && !desk.item, JSON.stringify(desk));
  await page.setViewportSize({ width: 390, height: 844 });
}

// ---------- W9 ----------
console.log('\nW9  small things');
{
  await page.evaluate(() => openSettings());
  await page.waitForSelector('#settings-modal.open');
  const rows = await page.evaluate(() => ({ chatWidth: getComputedStyle($('set-chat-width').closest('.setting-row')).display, bubble: getComputedStyle($('set-bubble-width').closest('.setting-row')).display }));
  await page.evaluate(() => closeSettings());
  check('W9 a phone\'s Settings hides "chat column width", keeps "bubble max width"', rows.chatWidth === 'none' && rows.bubble !== 'none', JSON.stringify(rows));
  const primaryOf = async ua => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: ua });
    const p = await c.newPage();
    await p.route('**/*', r => { const u = r.request().url(); if (/^(file|blob|data):/.test(u)) return r.continue(); net.push(u); return r.abort(); });
    p.on('pageerror', e => errors.push(String(e.message || e)));
    await p.goto(pathToFileURL(VIEWER).href);
    const r = await p.evaluate(() => ({ zip: !$('btn-zip').classList.contains('ghost'), folder: !$('btn-folder').classList.contains('ghost'), first: document.querySelector('.drop-options .opt-btn').id }));
    await c.close();
    return r;
  };
  const ios = await primaryOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1');
  const android = await primaryOf('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36');
  check('W9 on an iPhone "Pick ZIP" is the main button, first; elsewhere "Choose folder" stays', ios.zip && !ios.folder && ios.first === 'btn-zip' && android.folder && !android.zip && android.first === 'btn-folder', JSON.stringify({ ios, android }));
}

// ---------- W11 ----------
console.log('\nW11 a wrong file dropped');
{
  const { dropFiles } = await import('./harness.mjs');
  const D = 'tests/out/fx-walk-wrong';
  fs.mkdirSync(D, { recursive: true });
  fs.writeFileSync(D + '/shopping list.txt', 'milk\neggs\nbread\n');
  fs.writeFileSync(D + '/IMG-1.jpg', 'x');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(pathToFileURL(VIEWER).href);
  await dropFiles(page, [{ name: 'shopping list.txt', path: D + '/shopping list.txt' }]);
  await page.waitForSelector('.parse-diag', { timeout: 15000 });
  const a = await page.evaluate(() => ({ h: document.querySelector('.parse-diag h2').textContent, how: document.querySelectorAll('.parse-diag .err-how li').length, folded: !document.querySelector('.parse-diag details').open, maint: /maintainer|维护者/.test(document.querySelector('.parse-diag').textContent) }));
  check('W11 a shopping list: "doesn\'t look like a WhatsApp chat", the steps, details folded, no "send to the maintainer"', /look like a WhatsApp chat/.test(a.h) && a.how === 3 && a.folded && !a.maint, JSON.stringify(a));
  await page.goto(pathToFileURL(VIEWER).href);
  await dropFiles(page, [{ name: 'IMG-1.jpg', path: D + '/IMG-1.jpg' }]);
  await page.waitForSelector('#loading .load-error', { timeout: 15000 });
  const b = await page.evaluate(() => ({ msg: document.querySelector('#loading .load-error').textContent, how: document.querySelectorAll('#loading .err-how li').length }));
  check('W11 a photo alone: "the file you dropped" (not "1 items"), with the steps', /the file you dropped/.test(b.msg) && !/1 items/.test(b.msg) && b.how === 3, JSON.stringify(b));
  await page.setViewportSize({ width: 390, height: 844 });
}

// ---------- W10 ----------
console.log('\nW10 privacy and errors');
check('W10 zero network requests', net.length === 0, net.slice(0, 3).join(', '));
check('W10 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
