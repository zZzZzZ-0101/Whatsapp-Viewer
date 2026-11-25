#!/usr/bin/env node
/* ============================================================
   What the screen says, it does (L-43; the user manual relies on these).
   Each line here was a place where the screen, the ⓘ panel and the code
   disagreed before the manual was written.

     T1  "How this viewer works" is in the ⋮ menu with a chat open and opens
         the ⓘ panel
     T2  B bookmarks the message in the middle of the chat — but not while
         something covers the chat (Settings, Memories), not with Ctrl/⌘+B,
         and never a system line
     T3  in Chinese, the date dividers are written the Chinese way (and go
         back when the language goes back); "Back" is translated
     T4  the photo viewer names the sender as the reader renamed them
     T5  a big wallpaper is made smaller before it is kept (≤ 1600 px); if
         the browser can't keep it, the reader is told
     T6  a photo the reader set for a contact, themselves, the group or a
         participant can be removed again (their own annotation)
     T7  a word in the word cloud closes Memories and searches the chat
     T8  zero network requests, no page errors

   Usage: node tests/e2e/truth.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openViewer, loadFixture, settle, makeChecker, fromMenu } from './harness.mjs';

const { results, check } = makeChecker();
const FX = 'tests/out/fx-truth', FXG = 'tests/out/fx-truth-group';
if (!fs.existsSync(FX + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', FX, '--messages', '800', '--media', '20'], { stdio: 'ignore' });
if (!fs.existsSync(FXG + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', FXG, '--messages', '800', '--group', '--media', '10'], { stdio: 'ignore' });

const { browser, page, net, errors } = await openViewer();
const dialogs = [];
page.on('dialog', d => { dialogs.push(d.message()); d.accept().catch(() => {}); });
await loadFixture(page, FX);
await settle(page, 600);

// T1 — the ⓘ panel from the ⋮ menu.
console.log('\nT1  "How this viewer works" in the menu');
await page.click('#refresh-menu-btn');
await page.click('#about-item');
await settle(page, 300);
const t1 = await page.evaluate(() => ({ info: $('info-modal').classList.contains('open'), menu: $('refresh-dropdown').classList.contains('open') }));
check('T1 the menu item opens the ⓘ panel and closes the menu', t1.info && !t1.menu, JSON.stringify(t1));
await page.keyboard.press('Escape');
await settle(page, 200);

// T2 — the B shortcut.
console.log('\nT2  B bookmarks only what the reader can see');
const bmCount = () => page.evaluate(() => Object.keys(state.chatMeta.bookmarks || {}).length);
await page.evaluate(() => document.activeElement && document.activeElement.blur());
const b0 = await bmCount();
await page.keyboard.press('b');
await settle(page, 200);
const b1 = await bmCount();
const added = await page.evaluate(() => { const bm = state.chatMeta.bookmarks || {}; const k = Object.keys(bm).sort((a, b) => bm[b].added - bm[a].added)[0]; const m = k != null && state.messages[+k]; return m ? { sender: !!m.sender, kind: m.kind || 'text', event: isEventKind(m.kind) } : null; });
check('T2 B bookmarks the message in the middle of the chat (someone\'s words)', b1 === b0 + 1 && added && added.sender && !added.event, JSON.stringify({ b0, b1, added }));
await page.evaluate(() => openSettings());
await settle(page, 200);
await page.evaluate(() => document.activeElement && document.activeElement.blur());
await page.keyboard.press('b');
await settle(page, 150);
const b2 = await bmCount();
await page.evaluate(() => closeSettings());
await page.evaluate(() => openAnalytics('today'));
await settle(page, 300);
await page.evaluate(() => document.activeElement && document.activeElement.blur());
await page.keyboard.press('b');
await settle(page, 150);
const b3 = await bmCount();
await page.evaluate(() => closeAnalytics());
await page.keyboard.press('Control+b');
await settle(page, 150);
const b4 = await bmCount();
check('T2 B does nothing behind Settings or Memories, nor as Ctrl+B', b2 === b1 && b3 === b1 && b4 === b1, JSON.stringify({ b1, b2, b3, b4 }));

// T3 — Chinese dates.
console.log('\nT3  Chinese dates and labels');
const dividers = () => page.evaluate(() => [...state.chatArea.querySelectorAll('.date-divider[data-date] > span')].slice(0, 3).map(e => e.textContent));
const enDiv = await dividers();
await page.evaluate(() => setLanguage('zh'));
await settle(page, 200);
const zhDiv = await dividers();
const zhPill = await page.evaluate(() => t('pill.back'));
await page.evaluate(() => setLanguage('en'));
await settle(page, 200);
const enAgain = await dividers();
check('T3 date dividers are written the Chinese way in Chinese (年月日), and back in English',
  enDiv.length > 0 && zhDiv.every(s => /^\d{4}年\d{1,2}月\d{1,2}日$/.test(s)) && JSON.stringify(enAgain) === JSON.stringify(enDiv) && !/年/.test(enDiv.join('')),
  JSON.stringify({ enDiv, zhDiv, enAgain }));
check('T3 "Back" is translated', zhPill === '返回', zhPill);
// The rest of the chat view follows a language change too (Lai, 2026-10-15:
// "when I change to the English version the top left remains Chinese").
const chrome = () => page.evaluate(() => ({ sub: $('contact-sub').textContent, start: $('tl-start').textContent, end: $('tl-end').textContent, strip: $('ps-date').textContent }));
await page.evaluate(() => setLanguage('zh'));
await settle(page, 300);
const zhC = await chrome();
await page.evaluate(() => setLanguage('en'));
await settle(page, 300);
const enC = await chrome();
const han = s => /[\u4e00-\u9fff]/.test(s);
check('T3 header line, timeline ends and date strip switch language both ways',
  han(zhC.sub) && han(zhC.start) && han(zhC.end) && han(zhC.strip) && !han(enC.sub) && !han(enC.start) && !han(enC.end) && !han(enC.strip),
  JSON.stringify({ zhC, enC }));

// T4 — the photo viewer uses the reader's name for a sender.
console.log('\nT4  the photo viewer uses the name the reader gave');
const t4 = await page.evaluate(async () => {
  const item = state.imageList[0];
  if (!item) return { none: true };
  const sender = state.messages[item.msgIdx].sender;
  state.chatMeta.displayNames = state.chatMeta.displayNames || {};
  state.chatMeta.displayNames[sender] = 'Renamed Person';
  invalidateNameAvatarCache();
  openLightboxFor(item.filename);
  await new Promise(r => setTimeout(r, 300));
  const title = $('lb-title').textContent;
  closeLightbox();
  delete state.chatMeta.displayNames[sender];
  invalidateNameAvatarCache();
  return { title, sender };
});
check('T4 the photo viewer title shows the renamed sender', !t4.none && t4.title.startsWith('Renamed Person'), JSON.stringify(t4));

// T5 — the wallpaper.
console.log('\nT5  a big wallpaper is made smaller; a failure is said');
const bigPng = await page.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = 4000; c.height = 3000;
  const g = c.getContext('2d');
  for (let i = 0; i < 40; i++) { g.fillStyle = `hsl(${i * 9},70%,60%)`; g.fillRect(i * 100, 0, 100, 3000); }
  const b = await new Promise(r => c.toBlob(r, 'image/png'));
  return Array.from(new Uint8Array(await b.arrayBuffer()));
});
const setWp = async () => {
  await page.setInputFiles('#global-wp-file', { name: 'wall.png', mimeType: 'image/png', buffer: Buffer.from(bigPng) });
  await page.waitForFunction(() => settings.globalBg && settings.globalBg.startsWith('data:image/jpeg'), null, { timeout: 10000 }).catch(() => {});
  await settle(page, 200);
};
await page.evaluate(() => openSettings());
await setWp();
const t5 = await page.evaluate(async () => {
  const src = settings.globalBg || '';
  const img = new Image(); img.src = src; await img.decode().catch(() => {});
  return { jpeg: src.startsWith('data:image/jpeg'), w: img.naturalWidth, h: img.naturalHeight, kept: (localStorage.getItem(SETTINGS_KEY) || '').includes(src.slice(-40)) };
});
check('T5 a 4000×3000 wallpaper is kept as a JPEG at most 1600 px', t5.jpeg && Math.max(t5.w, t5.h) === 1600 && t5.kept, JSON.stringify(t5));
await page.evaluate(() => { settings.globalBg = null; window.__realSet = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; });
dialogs.length = 0;
await setWp();
await page.evaluate(() => { Storage.prototype.setItem = window.__realSet; });
const told = await page.evaluate(() => t('alert.wallpaperNotKept'));
const toast = await page.evaluate(() => $('corr-toast').textContent);
check('T5 when the browser can\'t keep it, the reader is told', toast.includes(told) && !dialogs.length, JSON.stringify({ toast, dialogs }));
await page.evaluate(() => { $('clear-global-wp').click(); closeSettings(); });

// T6 — removing a photo the reader set.
console.log('\nT6  a photo the reader set can be removed');
const DOT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const t6a = await page.evaluate(async dot => {
  state.chatMeta.avatars = state.chatMeta.avatars || {};
  state.chatMeta.avatars[state.theirName] = dot;
  state.chatMeta.avatars[state.myName] = dot;
  invalidateNameAvatarCache();
  await dbPut(state.chatMeta);
  openProfileModal();
  await new Promise(r => setTimeout(r, 200));
  const shown = [$('pm-avatar-remove').hidden, $('pm-me-avatar-remove').hidden];
  $('pm-avatar-remove').click(); $('pm-me-avatar-remove').click();
  const letters = [!!$('pm-avatar').querySelector('#pm-avatar-letter'), !!$('pm-me-avatar').querySelector('#pm-me-avatar-letter')];
  const hiddenAfter = [$('pm-avatar-remove').hidden, $('pm-me-avatar-remove').hidden];
  $('pm-save').click();
  await new Promise(r => setTimeout(r, 400));
  const saved = await dbGet(state.chatId);
  return { shown, letters, hiddenAfter, mem: Object.keys(state.chatMeta.avatars || {}).length, db: Object.keys((saved && saved.avatars) || {}).length };
}, DOT);
check('T6 contact and "you": Remove photo shows only with a photo, goes back to the letter, and Save forgets it',
  JSON.stringify(t6a.shown) === '[false,false]' && JSON.stringify(t6a.letters) === '[true,true]' && JSON.stringify(t6a.hiddenAfter) === '[true,true]' && t6a.mem === 0 && t6a.db === 0,
  JSON.stringify(t6a));
const t6b = await page.evaluate(async () => {
  openProfileModal();
  await new Promise(r => setTimeout(r, 200));
  const r = [$('pm-avatar-remove').hidden, $('pm-me-avatar-remove').hidden];
  $('pm-cancel').click();
  return r;
});
check('T6 with no photo, there is nothing to remove', JSON.stringify(t6b) === '[true,true]', JSON.stringify(t6b));

await page.reload(); await page.waitForSelector('#in-folder', { state: 'attached' });
await loadFixture(page, FXG);
await settle(page, 600);
const t6c = await page.evaluate(async dot => {
  const someone = state.senders.find(s => s !== state.myName);
  state.chatMeta.groupPhoto = dot;
  state.chatMeta.avatars = state.chatMeta.avatars || {};
  state.chatMeta.avatars[someone] = dot;
  invalidateNameAvatarCache();
  await dbPut(state.chatMeta);
  openProfileModal();
  await new Promise(r => setTimeout(r, 200));
  const row = $('pm-participants').querySelector(`.pp-row[data-sender="${CSS.escape(someone)}"]`);
  const btn = row.querySelector('.pm-photo-remove');
  const others = [...$('pm-participants').querySelectorAll('.pp-row')].filter(r => r !== row && !r.querySelector('.pm-photo-remove').hidden).length;
  const shown = [$('pm-group-photo-remove').hidden, btn.hidden, others];
  $('pm-group-photo-remove').click(); btn.click();
  const after = [!!$('pm-group-photo').querySelector('svg.group-icon'), !row.querySelector('.pp-avatar img'), btn.hidden, $('pm-group-photo-remove').hidden];
  $('pm-save').click();
  await new Promise(r => setTimeout(r, 400));
  const saved = await dbGet(state.chatId);
  return { shown, after, mem: [!!state.chatMeta.groupPhoto, someone in (state.chatMeta.avatars || {})], db: [!!saved.groupPhoto, someone in (saved.avatars || {})] };
}, DOT);
check('T6 group photo and a participant\'s photo: Remove photo shows only where there is one, and Save forgets them',
  JSON.stringify(t6c.shown) === '[false,false,0]' && JSON.stringify(t6c.after) === '[true,true,true,true]' && JSON.stringify(t6c.mem) === '[false,false]' && JSON.stringify(t6c.db) === '[false,false]',
  JSON.stringify(t6c));
const zhRemove = await page.evaluate(() => { setLanguage('zh'); const s = $('pm-group-photo-remove').textContent; setLanguage('en'); return s; });
check('T6 "Remove photo" is in Chinese too', zhRemove === '移除照片', zhRemove);

// T7 — the word cloud.
console.log('\nT7  the word cloud searches the chat');
await page.evaluate(() => openAnalytics('numbers'));
await page.waitForSelector('#analytics .wc-word', { timeout: 15000 });
const word = await page.$eval('#analytics .wc-word', el => el.innerText);
await page.click('#analytics .wc-word');
await settle(page, 600);
const t7 = await page.evaluate(() => ({ open: $('analytics').classList.contains('open'), q: $('search-input').value, n: state.matches.length }));
check('T7 a word in the word cloud closes Memories and searches for it', !t7.open && t7.q === word && t7.n > 0, JSON.stringify({ ...t7, word }));

// T9 — the gallery's ✕ and title are visible on every look (Lai, 2026-10-15:
// "the cross is white with the white background").
console.log('\nT9  the gallery header can be read on every theme');
const t9 = await page.evaluate(async () => {
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const rgb = s => (s.match(/[\d.]+/g) || []).map(Number);
  // The colour actually behind an element: the first ancestor with a solid background.
  const behind = el => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] > 0.9)) return c; } return [255, 255, 255]; };
  openGallery();
  // Colours are read at rest: the ✕ fades its colour on a theme change.
  const still = document.createElement('style');
  still.textContent = '*, *::before, *::after { transition: none !important; }';
  document.head.appendChild(still);
  await new Promise(r => setTimeout(r, 200));
  const bad = [];
  for (const th of THEME_KEYS) for (const ac of ['default', 'bamboo', 'sakura', 'blue']) {
    settings.theme = th; settings.accent = ac; applySettings(settings);
    for (const [what, el, min] of [['close', $('gal-close'), 3], ['title', document.querySelector('.gal-title'), 4.5]]) {
      const r = ratio(rgb(getComputedStyle(el).color), behind(el));
      if (r < min) bad.push(`${th}+${ac} ${what} ${r.toFixed(2)}`);
    }
  }
  still.remove();
  closeGallery();
  return bad;
});
check('T9 the gallery\'s ✕ (≥ 3:1) and title (≥ 4.5:1) stand out on every theme and accent', t9.length === 0, t9.slice(0, 6).join(' | '));

// T10 — one ⚙ for everything that isn't reading (Lai, 2026-10-16: "the three
// on the right can become one … like a settings gear — keep the page simple").
console.log('\nT10  the header: gallery, Memories, bookmarks and one ⚙');
await page.reload(); await page.waitForSelector('#in-folder', { state: 'attached' });
await loadFixture(page, FX);
await settle(page, 500);
const t10 = await page.evaluate(() => {
  const shown = [...document.querySelectorAll('#topbar button.icon-btn')].filter(b => b.offsetParent && b.getBoundingClientRect().width > 0).map(b => b.id);
  const icon = $('refresh-menu-btn').querySelector('use').getAttribute('href');
  return { shown, icon, title: $('refresh-menu-btn').title };
});
check('T10 with a chat open the header shows exactly Gallery, Memories, Bookmarks and ⚙ (a gear)',
  JSON.stringify(t10.shown) === '["gallery-btn","analytics-btn","bookmarks-btn","refresh-menu-btn"]' && t10.icon === '#i-settings' && t10.title === 'Settings and more', JSON.stringify(t10));
await page.click('#refresh-menu-btn');
await settle(page, 150);
const menu10 = await page.evaluate(() => ({ items: [...document.querySelectorAll('#refresh-dropdown > *')].filter(e => e.getBoundingClientRect().height > 0).map(e => e.dataset.proxy || e.id || e.className), expanded: $('refresh-menu-btn').getAttribute('aria-expanded') }));
check('T10 the ⚙ menu, in order: Settings, Which side is me, Contact or group info (2026-11-23), Save chat as PDF, Save an archive copy (2026-11-24), How this viewer works, —, Refresh chat view, Load a different chat (one chat: no Switch chat)',
  JSON.stringify(menu10.items) === '["settings-btn","swap-btn","cmdk-item","immersive-item","contact-info-item","export-pdf-item","archive-item","about-item","refresh-sep","soft-refresh-btn","reset-btn"]' && menu10.expanded === 'true', JSON.stringify(menu10));
await page.click('#refresh-dropdown [data-proxy="settings-btn"]');
await settle(page, 300);
const set10 = await page.evaluate(() => ({ open: $('settings-modal').classList.contains('open'), menu: $('refresh-dropdown').classList.contains('open') }));
await page.keyboard.press('Escape');
await settle(page, 200);
const me0 = await page.evaluate(() => state.myName);
await fromMenu(page, 'swap-btn');
await settle(page, 300);
const me1 = await page.evaluate(() => state.myName);
await fromMenu(page, 'swap-btn');
await settle(page, 300);
check('T10 its items work: Settings opens (and the menu closes); "Which side is me" swaps sides', set10.open && !set10.menu && me1 !== me0, JSON.stringify({ set10, me0, me1 }));
// Keyboard: Enter on ⚙ puts focus on the first item; Esc closes and returns to ⚙.
await page.focus('#refresh-menu-btn');
await page.keyboard.press('Enter');
await settle(page, 150);
const k10a = await page.evaluate(() => ({ open: $('refresh-dropdown').classList.contains('open'), focus: document.activeElement.dataset.proxy || document.activeElement.id }));
await page.keyboard.press('Escape');
await settle(page, 150);
const k10b = await page.evaluate(() => ({ open: $('refresh-dropdown').classList.contains('open'), focus: document.activeElement.id, expanded: $('refresh-menu-btn').getAttribute('aria-expanded') }));
check('T10 keyboard: Enter opens with focus on Settings; Esc closes and returns focus to ⚙', k10a.open && k10a.focus === 'settings-btn' && !k10b.open && k10b.focus === 'refresh-menu-btn' && k10b.expanded === 'false', JSON.stringify({ k10a, k10b }));
const zh10 = await page.evaluate(() => { setLanguage('zh'); const s = $('refresh-menu-btn').title; setLanguage('en'); return s; });
check('T10 ⚙ is named in Chinese too', zh10 === '设置和更多', zh10);
await page.reload(); await page.waitForSelector('#in-folder', { state: 'attached' });
const land = await page.evaluate(() => ({ settings: $('settings-btn').getBoundingClientRect().width > 0, menu: $('refresh-menu-wrapper').getBoundingClientRect().width > 0 }));
check('T10 before a chat is opened, ⚙ Settings is in the header itself', land.settings && !land.menu, JSON.stringify(land));

check('T8 zero network requests', net.length === 0, net.join(', '));
check('T8 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
