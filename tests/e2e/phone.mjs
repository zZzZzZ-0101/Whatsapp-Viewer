#!/usr/bin/env node
/* ============================================================
   Phones (Phase 5) — real Chromium at 390×844 (iPhone 12–15) and
   360×780 (small Android), touch enabled. Screenshots of every screen go
   to tests/out/screens/ for review.

     H1  no screen scrolls sideways (nothing wider than the phone)
     H2  the chat header shows the chat's name (L-24: it disappeared)
     H3  every top-bar button is on screen and at least 40×40 px to tap
     H4  the timeline and search are reachable (on screen, not covered)
     H5  the ↓ button never covers the last message (L-24: jumbo emoji)
     H6  Memories, Settings (through ⋮), the gallery and the search panel
         fit the phone; ⋮ offers only what is available
     H7  zero network requests, no page errors

   Usage: node tests/e2e/phone.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium, makeChecker, VIEWER, waitForChat, settle, dropFiles } from './harness.mjs';
import { pathToFileURL } from 'node:url';

const { results, check } = makeChecker();
const OUT = 'tests/out/screens';
fs.mkdirSync(OUT, { recursive: true });
const FX = 'tests/out/fx-phone-group';
if (!fs.existsSync(FX + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', FX, '--messages', '1500', '--group', '--media', '40'], { stdio: 'ignore' });
// A 1-on-1 chat that ends with a jumbo emoji (the ↓ button case).
const ONE = ['[1/3/2026, 09:00:00] Mei Ling: good morning', '[1/3/2026, 09:01:00] Alex Tan: morning! how did you sleep?'];
for (let i = 0; i < 60; i++) ONE.push(`[1/3/2026, ${String(10 + Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00] ${i % 2 ? 'Mei Ling' : 'Alex Tan'}: message number ${i} with a little text`);
ONE.push('[1/3/2026, 11:30:00] Mei Ling: 🐼');

const browser = await chromium.launch();
for (const vp of [{ width: 390, height: 844 }, { width: 360, height: 780 }]) {
  const tag = `${vp.width}x${vp.height}`;
  console.log(`\n${tag}`);
  const context = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const net = [], errors = [];
  await page.route('**/*', r => { const u = r.request().url(); if (/^(file|blob|data):/.test(u)) return r.continue(); net.push(u); return r.abort(); });
  page.on('pageerror', e => errors.push(String(e.message || e)));
  await page.goto(pathToFileURL(VIEWER).href);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const shot = name => page.screenshot({ path: `${OUT}/${tag}-${name}.png` });

  await shot('landing');
  check(`H1 ${tag} landing fits`, (await overflow()) <= 1, `${await overflow()} px too wide`);
  // Review 2026-10-14: the landing icon's class read "icic-xl" (a black blob).
  check(`H1 ${tag} the landing icon is our line icon`, await page.evaluate(() => { const i = document.querySelector('.drop-icon svg'); return !!i && i.classList.contains('ic') && getComputedStyle(i).fill === 'none'; }));

  // Group chat
  await page.setInputFiles('#in-folder', FX);
  await waitForChat(page);
  await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
  await settle(page, 600);
  await shot('group-chat');
  const head = await page.evaluate(() => {
    const vis = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, shown: r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }; };
    const btns = [...document.querySelectorAll('#topbar .icon-btn, #topbar #refresh-menu-btn')].filter(b => getComputedStyle(b).display !== 'none').map(b => ({ id: b.id, ...vis(b) }));
    return { name: vis(document.getElementById('contact-name')), btns, slider: vis(document.getElementById('tl-slider')), search: vis(document.getElementById('search-input')), w: innerWidth, h: innerHeight };
  });
  check(`H1 ${tag} chat fits`, (await overflow()) <= 1, `${await overflow()} px too wide`);
  check(`H2 ${tag} the chat name is visible`, head.name && head.name.shown && head.name.w >= 60, JSON.stringify(head.name));
  const off = head.btns.filter(b => !b.shown || b.x < 0 || b.x + b.w > head.w + 1);
  const small = head.btns.filter(b => b.shown && (b.w < 40 || b.h < 40));
  check(`H3 ${tag} every top-bar button on screen`, off.length === 0, off.map(b => b.id).join(', '));
  // …and on one line with the name (2026-11-25: a 140 px name basis wrapped ⚙ onto a second line).
  const rows = new Set(head.btns.filter(b => b.shown).map(b => Math.round(b.y / 8)));
  check(`H3 ${tag} the top-bar buttons are on one line`, rows.size === 1, JSON.stringify(head.btns.map(b => [b.id, Math.round(b.y)])));
  check(`H3 ${tag} every top-bar button ≥ 40×40`, small.length === 0, small.map(b => `${b.id} ${Math.round(b.w)}×${Math.round(b.h)}`).join(', '));
  check(`H4 ${tag} search and timeline on screen`, head.search.shown && head.slider.shown && head.slider.w > head.w * 0.5, `search ${Math.round(head.search.w)} slider ${Math.round(head.slider.w)}`);

  // Memories, settings, gallery, search panel
  await page.click('#refresh-menu-btn');
  await page.waitForTimeout(200);
  await shot('more-menu');
  const more = await page.evaluate(() => [...document.querySelectorAll('#refresh-dropdown .refresh-item')].filter(b => b.getBoundingClientRect().height > 0).map(b => b.dataset.proxy || b.id));
  check(`H6 ${tag} ⚙ holds settings and "which side is me", not "switch chat" (one chat)`, more.includes('settings-btn') && more.includes('swap-btn') && !more.includes('switch-chat-btn'), more.join(', '));
  await page.click('#refresh-menu-btn');
  // Review 2026-10-14: in a group, "which side is me" from ⋮ opened the
  // participant list off screen (anchored to the hidden swap button).
  await page.click('#refresh-menu-btn'); await page.waitForTimeout(150);
  await page.click('#refresh-dropdown [data-proxy="swap-btn"]'); await page.waitForTimeout(300);
  const us = await page.evaluate(() => { const p = document.getElementById('user-switcher'); const r = p.getBoundingClientRect(); return { open: p.classList.contains('open'), l: Math.round(r.left), r: Math.round(r.right), w: innerWidth }; });
  check(`H6 ${tag} "which side is me" (⚙) opens on screen in a group`, us.open && us.l >= 0 && us.r <= us.w, JSON.stringify(us));
  await page.keyboard.press('Escape'); await page.evaluate(() => { try { closeUserSwitcher(); } catch (_) {} }); await page.waitForTimeout(200);
  for (const [name, sel] of [['memories', '#analytics-btn'], ['settings', '#refresh-dropdown [data-proxy="settings-btn"]'], ['gallery', '#gallery-btn']]) {
    const open = name === 'settings' ? async () => { await page.click('#refresh-menu-btn'); await page.waitForTimeout(150); await page.click(sel); } : () => page.click(sel);
    const close = () => page.keyboard.press('Escape');
    if (name !== 'settings' && !(await page.isVisible(sel))) { check(`H6 ${tag} ${name} reachable`, false, 'button hidden'); continue; }
    await open(); await page.waitForTimeout(700); await shot(name);
    if (name === 'settings') check(`H6 ${tag} settings open from ⚙`, await page.evaluate(() => { return document.getElementById('settings-modal').classList.contains('open'); }));
    check(`H6 ${tag} ${name} fits`, (await overflow()) <= 1, `${await overflow()} px too wide`);
    await close(); await page.waitForTimeout(300);
  }
  // H8 (test:chaos, 2026-12-16): the Bookmarks header held its sort list, Export and
  // Import in one row wider than a phone — Export / Import sat beyond the right edge.
  if (await page.isVisible('#bookmarks-btn')) await page.click('#bookmarks-btn'); else await page.evaluate(() => openBookmarks());
  await page.waitForTimeout(600);
  const bmOff = await page.evaluate(() => [...document.querySelectorAll('#bookmarks .ov-header button, #bookmarks .ov-header select')]
    .filter(e => e.offsetParent !== null).map(e => { const b = e.getBoundingClientRect(); return [e.id, Math.round(b.left), Math.round(b.right)]; })
    .filter(([, l, r]) => l < 0 || r > document.documentElement.clientWidth));
  check(`H8 ${tag} the Bookmarks header (close, sort, Export, Import) is all on screen`, bmOff.length === 0, JSON.stringify(bmOff));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.fill('#search-input', 'see you');
  await page.waitForTimeout(700);
  await shot('search');
  check(`H6 ${tag} search results fit`, (await overflow()) <= 1, `${await overflow()} px too wide`);
  await page.fill('#search-input', '');

  // 1-on-1 ending in a jumbo emoji, scrolled up a little so ↓ shows.
  await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(ONE.join('\n') + '\n') }]);
  await waitForChat(page, { timeout: 30000 });
  await settle(page, 500);
  await page.evaluate(() => { state.chatArea.scrollTop = state.chatArea.scrollHeight; });
  await settle(page, 400);
  await shot('one-to-one');
  const cover = await page.evaluate(() => {
    const jb = document.getElementById('jump-btn'), rows = [...state.chatArea.querySelectorAll('.msg-row[data-msg-idx]')];
    const last = rows[rows.length - 1];
    if (!jb || !last || getComputedStyle(jb).display === 'none' || !jb.getBoundingClientRect().width) return { shown: false };
    const a = jb.getBoundingClientRect(), b = last.querySelector('.bubble').getBoundingClientRect();
    return { shown: true, overlap: !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom) };
  });
  check(`H5 ${tag} ↓ never covers the last message`, !cover.overlap, JSON.stringify(cover));
  await page.evaluate(() => { state.chatArea.scrollTop = state.chatArea.scrollHeight - state.chatArea.clientHeight - 400; });
  await settle(page, 400);
  const jb = await page.evaluate(() => { const r = document.getElementById('jump-btn').getBoundingClientRect(); return { w: r.width, h: r.height, right: r.right, bottom: r.bottom }; });
  check(`H5 ${tag} ↓ appears when scrolled up, on screen, ≥ 40 px`, jb.w >= 40 && jb.right <= vp.width && jb.bottom <= vp.height, JSON.stringify(jb));
  check(`H7 ${tag} zero network requests, no errors`, net.length === 0 && errors.length === 0, net.concat(errors).slice(0, 3).join(' | '));
  await context.close();
}
await browser.close();
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed  (screens in ${OUT}/)`);
process.exit(failed.length ? 1 : 0);
