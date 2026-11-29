#!/usr/bin/env node
/* ============================================================
   test:review — the final review of the whole project (ROADMAP "总审查",
   2026-11-27): an independent reviewer read src/ from the first commit to
   v2.0.0. Every finding that held up, reproduced here first, then fixed.
   Synthetic chats only.

     V1  a save the browser refuses (storage full) is reported, not taken for
         done: dbPut says so, and a bookmark that couldn't be kept says so
     V2  search results: the line above a match is something someone said —
         never a call or notice — and a photo there is named in the UI's own
         language
     V3  ✕ on the open chat in the list stays gone after the chat is saved
         again (a bookmark)
     V4  a folder or .zip with no chat in it, chosen while a chat is open:
         the chat stays, a notice says why (it used to be replaced by an
         error page whose only button reloaded)
     V5  restoring a backup keeps the bookmarks made since the backup
     V6  the kept text of a linked export is forgotten only once the new copy
         is really stored
     V7  the time river is one Tab stop; ← → Home End move between months,
         Enter opens one
     V8  a jump asked for while the chat is still being drawn lands there
     V9  small ones: "2024-02-31" is not a date; 362 days is "12 months ago",
         not "0 years ago"; choosing the same backup file twice works
     V11 the browser itself refuses any request (Content-Security-Policy)
     V12 a button with words is named by them; icon buttons' names follow
         the language
     V13 a group of five (L-17): asked who you are, a colour each, names
         readable, no own avatar, the others named; one word for "me"
     V10 zero network requests, no page errors

   Usage: node tests/e2e/review.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openViewer, dropFiles, dropFolder, loadFixture, settle, makeChecker } from './harness.mjs';

const { results, check } = makeChecker();
const at = (y, mo, d, hm, who, body) => `[${d}/${mo}/${y}, ${hm}:00] ${who}: ${body}`;
// Fourteen months between Ana Silva and Ben Okoro; a call and a photo just
// before two "lighthouse" messages (V2).
const L = [];
for (let k = 0; k < 14; k++) {
  const y = 2024 + Math.floor(k / 12), mo = (k % 12) + 1;
  for (let d = 2; d <= 26; d += 6) {
    L.push(at(y, mo, d, '09:10', 'Ana Silva', `morning note ${k}-${d}`));
    L.push(at(y, mo, d, '09:20', 'Ben Okoro', `reply ${k}-${d}`));
  }
}
L.push(at(2025, 3, 1, '10:00', 'Ana Silva', '‎Missed voice call'));
L.push(at(2025, 3, 1, '10:01', 'Ben Okoro', 'the lighthouse was closed today'));
L.push(at(2025, 3, 2, '10:00', 'Ana Silva', '‎<attached: 00000001-PHOTO-2025-03-02-10-00-00.jpg>'));
L.push(at(2025, 3, 2, '10:01', 'Ben Okoro', 'that lighthouse again'));
const CHAT = Buffer.from(L.join('\n') + '\n');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const files = () => [{ name: '_chat.txt', data: CHAT }, { name: '00000001-PHOTO-2025-03-02-10-00-00.jpg', data: PNG }];

const { browser, page, net, errors } = await openViewer({ viewport: { width: 1280, height: 860 } });
const opened = () => page.waitForFunction(() => document.body.classList.contains('chat-open') && state.messages.length > 0 && state.renderEndIdx >= state.messages.length, null, { timeout: 60000 });
await dropFiles(page, files());
await opened(); await settle(page, 600);
await page.evaluate(() => { const b = [...document.querySelectorAll('.who-note .who-btn')].find(x => x.textContent.includes('Ana Silva')); if (b) b.click(); });
await settle(page, 400);
const toast = () => page.evaluate(() => { const el = $('corr-toast'); return el.classList.contains('open') ? el.textContent : ''; });

/* The browser takes a write and then refuses it when the transaction
   commits — what a full disk does (QuotaExceededError aborts the
   transaction after the request itself succeeded). */
const refuseWrites = store => page.evaluate(store => {
  window.__origPut = window.__origPut || IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...a) {
    const req = window.__origPut.apply(this, a);
    if (this.name === store) { const tx = this.transaction; req.addEventListener('success', () => { try { tx.abort(); } catch (_) {} }); }
    return req;
  };
}, store);
const acceptWrites = () => page.evaluate(() => { if (window.__origPut) IDBObjectStore.prototype.put = window.__origPut; });

// ---------- V1 ----------
console.log('\nV1  a refused save is reported');
{
  await refuseWrites('chats');
  const r = await page.evaluate(async () => {
    const ok = await dbPut(state.chatMeta);
    const i = state.messages.findIndex(m => (m.text || '').startsWith('reply 3-8'));
    $('corr-toast').classList.remove('open');
    await toggleBookmark(i);
    await new Promise(r => setTimeout(r, 100));
    return { ok, i, toast: $('corr-toast').classList.contains('open') ? $('corr-toast').textContent : '' };
  });
  await acceptWrites();
  const stored = await page.evaluate(async i => { const rec = await dbGet(state.chatId); return Object.keys((rec && rec.bookmarks) || {}).length; }, r.i);
  check('V1 dbPut reports a save the browser refused at commit', r.ok === false, JSON.stringify(r));
  check('V1 a bookmark that could not be kept says so', /couldn.t save/i.test(r.toast) && stored === 0, JSON.stringify({ ...r, stored }));
  await page.evaluate(async i => { if (state.chatMeta.bookmarks[i]) delete state.chatMeta.bookmarks[i]; await dbPut(state.chatMeta); $('corr-toast').classList.remove('open'); }, r.i);
}

// ---------- V2 ----------
console.log('\nV2  search results: the line above');
{
  const ctx = async () => {
    await page.evaluate(() => { $('search-input').value = 'lighthouse'; doSearch('lighthouse'); });
    await settle(page, 500);
    return page.evaluate(() => [...document.querySelectorAll('.sp-result-context')].map(e => e.textContent));
  };
  const en = await ctx();
  await page.evaluate(() => setLanguage('zh'));
  const zh = await ctx();
  await page.evaluate(() => { setLanguage('en'); $('search-input').value = ''; doSearch(''); if (typeof closeSearchPanel === 'function') closeSearchPanel(); });
  check('V2 never a call or notice above a match', en.length >= 1 && en.every(s => !/call/i.test(s)), JSON.stringify(en));
  check('V2 a photo above a match is named in the UI\'s language (中文: [媒体])', en.some(s => s.includes('[Media]')) && zh.some(s => s.includes('[媒体]')) && !zh.some(s => s.includes('[Media]')), JSON.stringify({ en, zh }));
}

// ---------- V3 ----------
console.log('\nV3  ✕ on the open chat stays');
{
  await page.waitForSelector('#cl-list .rc-card');
  const id = await page.evaluate(() => state.chatId);
  await page.hover(`#cl-list .rc-card[data-chat-id="${id}"]`);        // ✕ shows on hover (a hidden ✕ takes no clicks, 2026-11-29)
  await page.click(`#cl-list .rc-card[data-chat-id="${id}"] .rc-remove`);
  await settle(page, 400);
  await page.evaluate(async () => { const i = state.messages.findIndex(m => (m.text || '').startsWith('reply 5-2')); await toggleBookmark(i); });
  await settle(page, 600);
  const r = await page.evaluate(async id => ({ stored: !!(await dbGet(id)).hiddenFromRecents, row: !!document.querySelector(`#cl-list .rc-card[data-chat-id="${id}"]`) }), id);
  check('V3 removed from the list, still removed after the next save', r.stored && !r.row, JSON.stringify(r));
}

// ---------- V4 ----------
console.log('\nV4  a folder with no chat, while a chat is open');
{
  const before = await page.evaluate(() => ({ id: state.chatId, n: state.messages.length }));
  const empty = 'tests/out/fx-review-nochat';
  fs.rmSync(empty, { recursive: true, force: true }); fs.mkdirSync(empty, { recursive: true });
  fs.writeFileSync(path.join(empty, 'holiday.jpg'), PNG);
  fs.writeFileSync(path.join(empty, 'notes.pdf'), Buffer.from('%PDF-1.4 not a chat'));
  await page.setInputFiles('#in-folder', empty);
  await settle(page, 900);
  const a = await page.evaluate(() => ({ id: state.chatId, n: state.messages.length, rows: document.querySelectorAll('#chat-area .msg-row').length, err: !!document.querySelector('.load-error'), toast: $('corr-toast').classList.contains('open') ? $('corr-toast').textContent : '' }));
  await page.setInputFiles('#in-zip', { name: 'photos.zip', mimeType: 'application/zip', buffer: Buffer.from('PK\u0005\u0006' + '\0'.repeat(18), 'binary') });
  await settle(page, 900);
  const b = await page.evaluate(() => ({ id: state.chatId, n: state.messages.length, rows: document.querySelectorAll('#chat-area .msg-row').length, err: !!document.querySelector('.load-error'), toast: $('corr-toast').classList.contains('open') ? $('corr-toast').textContent : '' }));
  check('V4 a folder with no chat: the open chat stays, a notice says why', a.id === before.id && a.n === before.n && a.rows > 0 && !a.err && a.toast.length > 0, JSON.stringify({ before, a }));
  check('V4 a .zip with no chat: the same', b.id === before.id && b.n === before.n && b.rows > 0 && !b.err && b.toast.length > 0, JSON.stringify(b));
}

// ---------- V5 ----------
console.log('\nV5  restoring a backup keeps newer bookmarks');
{
  const backupPath = 'tests/out/review-backup.json';
  const backup = await page.evaluate(async () => {
    const rec = await dbGet(state.chatId);
    return { type: 'whatsapp-viewer-backup', version: 1, exportedAt: new Date().toISOString(), settings: null, chats: [rec] };
  });
  fs.writeFileSync(backupPath, JSON.stringify(backup));
  const before = await page.evaluate(async () => { const i = state.messages.findIndex(m => (m.text || '').startsWith('reply 9-14')); await toggleBookmark(i); return Object.keys((await dbGet(state.chatId)).bookmarks || {}).length; });
  page.once('dialog', d => d.accept());
  await page.setInputFiles('#data-import-file', backupPath);
  await page.waitForFunction(() => /restored|imported/i.test($('corr-toast').textContent), null, { timeout: 15000 }).catch(() => {});
  await settle(page, 800);
  const after = await page.evaluate(async () => Object.keys((await dbGet(state.chatId)).bookmarks || {}).length);
  check('V5 a restored backup keeps the bookmark made after it', after === before && before >= 2, JSON.stringify({ before, after }));
  // V9: the same file chosen again works (the picker lets go of it).
  const val = await page.evaluate(() => $('data-import-file').value);
  check('V9 the backup picker lets go of the file (the same one can be chosen again)', val === '', JSON.stringify(val));
}

// ---------- V6 ----------
console.log('\nV6  a linked export\'s kept text');
{
  const r = await page.evaluate(async () => {
    const other = 'review-linked-export';
    await _txRun('readwrite', st => st.put({ chatId: other, parts: [{ name: '_chat.txt', blob: new Blob(['x']) }], bytes: 1, savedAt: Date.now() }));
    await forgetChatText(state.chatId);
    state.chatLinkedFrom = other;
    return other;
  });
  await refuseWrites('texts');
  await page.evaluate(() => keepOpenChatText());
  await settle(page, 300);
  await acceptWrites();
  const kept = await page.evaluate(async id => !!(await getChatText(id)), r);
  check('V6 the linked export\'s copy stays when the new copy could not be stored', kept, JSON.stringify({ kept }));
  await page.evaluate(async id => { state.chatLinkedFrom = null; await forgetChatText(id); await keepOpenChatText(); }, r);
}

// ---------- V7 ----------
console.log('\nV7  the time river and the keyboard');
{
  const r = await page.evaluate(() => {
    const bars = [...document.querySelectorAll('#tl-river .tl-bar')];
    const stops = [...document.querySelectorAll('#tl-river button')].filter(b => b.tabIndex >= 0);
    return { bars: bars.length, stops: stops.length, stopIsCurrent: stops.length === 1 && stops[0].classList.contains('on') };
  });
  await page.focus('#tl-river .tl-bar[tabindex="0"]');
  const startIdx = await page.evaluate(() => [...document.querySelectorAll('#tl-river .tl-bar')].indexOf(document.activeElement));
  await page.keyboard.press('Home');
  const home = await page.evaluate(() => [...document.querySelectorAll('#tl-river .tl-bar')].indexOf(document.activeElement));
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  const two = await page.evaluate(() => [...document.querySelectorAll('#tl-river .tl-bar')].indexOf(document.activeElement));
  await page.keyboard.press('Enter');
  await settle(page, 900);
  const went = await page.evaluate(() => { const b = [...document.querySelectorAll('#tl-river .tl-bar')][2]; return state.messages[getTopVisibleMsgIdx()].date.slice(0, 7) === state.messages[+b.dataset.idx].date.slice(0, 7); });
  await page.keyboard.press('End');
  const end = await page.evaluate(() => [...document.querySelectorAll('#tl-river .tl-bar')].indexOf(document.activeElement));
  check('V7 the river is one Tab stop (the month being read), not one per month', r.bars >= 12 && r.stops === 1 && r.stopIsCurrent, JSON.stringify(r));
  check('V7 Home, ← →, End move between months; Enter opens the month', startIdx >= 0 && home === 0 && two === 2 && went && end === r.bars - 1, JSON.stringify({ startIdx, home, two, went, end }));
}

// ---------- V8 ----------
console.log('\nV8  a jump while the chat is still being drawn');
{
  const FX = 'tests/out/fx-review-big';
  if (!fs.existsSync(FX + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', FX, '--messages', '20000', '--media', '0', '--seed', '91'], { stdio: 'ignore' });
  // The jump is asked the moment the first draw starts (2026-11-29). Before,
  // the test polled every frame for a half-drawn window and asked then — on a
  // fast machine the first draw finished inside one frame, the moment was
  // never seen, and the jump was never asked (CI on main: "asked": null).
  await page.evaluate(() => {
    window.__jump = null;
    const draw = window.renderAllMessages;
    window.renderAllMessages = function (...a) {
      window.renderAllMessages = draw;
      const p = draw.apply(this, a);
      if (state.messages.length >= 20000) {
        window.__jump = { idx: 40, during: isDomBusy() || state.renderEndIdx < state.messages.length || state.renderEndIdx === 0 };
        navigateTo(40, { block: 'start' }).then(() => { window.__jump.done = true; });
      }
      return p;
    };
  });
  const drop = dropFolder(page, FX);
  const asked = await page.waitForFunction(() => !!window.__jump, null, { timeout: 60000 }).then(() => true, () => false);
  await drop;
  await page.waitForFunction(() => window.__jump && window.__jump.done, null, { timeout: 30000 }).catch(() => {});
  await settle(page, 900);
  const r = await page.evaluate(() => {
    const ws = state.renderStartIdx, we = state.renderEndIdx;
    let inv = true;
    for (let i = Math.max(0, ws - 50); i < Math.min(state.messages.length, we + 50); i++) if (!!state.messageEls[i] !== (i >= ws && i < we)) { inv = false; break; }
    const top = getTopVisibleMsgIdx();
    return { asked: window.__jump, ws, we, top, inv, thumb: +$('tl-slider').value };
  });
  check('V8 asked while drawing; it lands on the message (within a few rows), the window intact, the thumb there', asked && r.asked && r.asked.during && r.inv && r.top >= 30 && r.top <= 50 && r.thumb < 500, JSON.stringify(r));
}

// ---------- V9 ----------
console.log('\nV9  small ones');
{
  const r = await page.evaluate(() => ({
    feb31: cmdkDate('2024-02-31'), feb29: cmdkDate('2024-02-29'), feb29b: cmdkDate('2023-02-29'),
    ago: timeAgo(Date.now() - 362 * 86400000),
  }));
  check('V9 "2024-02-31" and "2023-02-29" are not dates; "2024-02-29" is', r.feb31 === null && r.feb29b === null && r.feb29 === '2024-02-29', JSON.stringify(r));
  check('V9 362 days ago reads as months, not "0 years ago"', !/^0/.test(r.ago) && /mo/i.test(r.ago), JSON.stringify(r));
  const manifest = fs.readFileSync('app/manifest.webmanifest', 'utf8');
  check('V9 the app\'s own description is what it does, not "lost"', !/lost/i.test(manifest), manifest.match(/"description":[^\n]*/)[0]);
}

// ---------- V11 ----------
// The browser itself refuses any request (Content-Security-Policy, the
// 2026-11-27 repository scan): what a mistake in a future change would try.
console.log('\nV11  the browser enforces the offline rule');
{
  const before = net.length;
  const r = await page.evaluate(async () => {
    const out = { csp: !!document.querySelector('meta[http-equiv="Content-Security-Policy"]') };
    out.fetch = await fetch('https://csp-probe.invalid/x').then(() => 'sent', () => 'refused');
    out.img = await new Promise(res => { const i = new Image(); i.onload = () => res('loaded'); i.onerror = () => res('refused'); i.src = 'https://csp-probe.invalid/p.png'; });
    out.workerFetch = await new Promise(res => {
      try {
        const b = new Blob(['fetch("https://csp-probe.invalid/w").then(() => postMessage("sent"), () => postMessage("refused"));'], { type: 'application/javascript' });
        const u = URL.createObjectURL(b);
        const w = new Worker(u);
        const done = v => { try { w.terminate(); URL.revokeObjectURL(u); } catch (_) {} res(v); };
        w.onmessage = e => done(e.data);
        w.onerror = () => done('refused');
        setTimeout(() => done('refused'), 3000);
      } catch (_) { res('refused'); }
    });
    out.violations = 0;
    return out;
  });
  const reached = net.slice(before).filter(u => u.includes('csp-probe')).length;
  // The browser logs each refusal as a console error: those probes are expected.
  for (let k = errors.length - 1; k >= 0; k--) if (errors[k].includes('csp-probe')) errors.splice(k, 1);
  check('V11 a request the page tries is refused by the browser before it leaves (fetch, image, blob worker)', r.csp && r.fetch === 'refused' && r.img === 'refused' && r.workerFetch === 'refused' && reached === 0, JSON.stringify({ ...r, reached }));
}

// ---------- V12 ----------
// The repository scan (axe-core 4.14, WCAG 2.5.3 "label in name"): a button
// with words on it is called by those words; an icon button's name follows
// the language.
console.log('\nV12  names a screen reader and voice control use');
{
  const r = await page.evaluate(() => {
    const name = id => $(id).getAttribute('aria-label') || $(id).textContent.trim();
    const out = { exportName: name('bm-export'), exportText: $('bm-export').textContent.trim(), prevEn: name('search-prev') };
    setLanguage('zh');
    out.prevZh = name('search-prev'); out.exportZh = name('bm-export'); out.exportTextZh = $('bm-export').textContent.trim();
    setLanguage('en');
    out.prevBack = name('search-prev');
    return out;
  });
  check('V12 a button with words on it is named by them (Export, Import)', r.exportName.includes(r.exportText) && r.exportZh.includes(r.exportTextZh), JSON.stringify(r));
  check('V12 an icon button\'s name follows the language (中文 and back)', /match/i.test(r.prevEn) && /[\u4e00-\u9fff]/.test(r.prevZh) && r.prevBack === r.prevEn, JSON.stringify(r));
}

// ---------- V13 ----------
// L-17 (group chats, Lai 2026-10-11), re-checked 2026-11-27: the October
// review's problems stay fixed in a five-person group.
console.log('\nV13  a group of five');
{
  const FXG = 'tests/out/fx-review-group';
  if (!fs.existsSync(FXG + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', FXG, '--messages', '800', '--group', '--seed', '17'], { stdio: 'ignore' });
  await loadFixture(page, FXG); await settle(page, 700);
  const g = await page.evaluate(async () => {
    const rgb = s => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const who = document.querySelector('.who-note');
    const out = { senders: state.senders.length, asked: !!who, justReading: !!who && /just reading/i.test(who.textContent) };
    const idx = state.senders.map(s => getSenderColorIndex(s)); out.unique = new Set(idx).size === idx.length;
    out.contrast = {};
    for (const th of ['light', 'dark']) {
      settings.theme = th; applySettings(settings); await new Promise(r => setTimeout(r, 450));
      const names = [...document.querySelectorAll('#chat-area .msg-row.them .sender-name')].slice(0, 60);
      out.contrast[th] = names.length ? Math.min(...names.map(n => ratio(rgb(getComputedStyle(n).color), rgb(getComputedStyle(n.closest('.bubble') || n.parentElement).backgroundColor)))) : 0;
    }
    settings.theme = 'light'; applySettings(settings);
    const me = document.querySelector('#chat-area .msg-row.me .msg-avatar');
    out.ownAvatar = !!me && me.getBoundingClientRect().width > 0 && getComputedStyle(me).visibility !== 'hidden';
    out.sub = $('contact-sub').textContent;
    out.subNames = state.senders.filter(s => s !== state.myName).every(s => out.sub.includes(getResolvedDisplayName(s) || s));
    // One way of saying it: the ⚙ entry, the picker and Group info all ask "which one is me".
    out.words = { swap: t('btn.swap'), picker: t('userSwitcher.title'), info: t('profile.markAsMe') };
    return out;
  });
  check('V13 a group asks "Which one are you?" with "just reading"; everyone has their own colour', g.senders === 5 && g.asked && g.justReading && g.unique, JSON.stringify(g));
  check('V13 names readable on their bubbles (≥ 4.5, light and dark); no avatar on my own bubbles; the header names the others', g.contrast.light >= 4.5 && g.contrast.dark >= 4.5 && !g.ownAvatar && g.subNames, JSON.stringify(g));
  check('V13 one way of saying "me": ⚙, the picker and Group info', /which one is me/i.test(g.words.swap) && /which one is me/i.test(g.words.picker) && /this is me/i.test(g.words.info), JSON.stringify(g.words));
}

// ---------- V10 ----------
console.log('\nV10  privacy and errors');
check('V10 zero network requests', net.length === 0, net.slice(0, 3).join(', '));
check('V10 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
