#!/usr/bin/env node
/* ============================================================
   test:spacing — precise layout: nothing overlaps, nothing touches,
   every dialog's last button can be reached (2026-11-24, Lai: "icons must
   not overlap; the upload box must not touch the text under it; all gaps
   designed")

     P1  Contact / Group info at six screen sizes (1366×768, 1280×720,
         1024×600, 390×844, 360×640, 844×390 landscape): Save is on screen
         and saves (it was below the edge on most of them)
     P2  every screen (start page, header, toolbar, Settings, Contact info,
         Group info, Bookmarks, Gallery, Memories, My corrections, Save as
         PDF) on a computer and a phone: no two pieces overlap, no two
         buttons / icons / pictures closer than 4 px (pieces clipped away
         by a scrolling list do not count)
     P3  "Change photo" over an avatar: the letter steps aside (two texts
         were drawn on top of each other)
     P4  Settings: the three sliders start on one line; the selects share
         one width
     P5  a long participant name ends in "…" and keeps the whole name as
         its title
     P6  zero network requests, no page errors

   Usage: node tests/e2e/spacing.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { chromium, VIEWER, makeChecker, settle, waitForChat } from './harness.mjs';

const { results, check } = makeChecker();
const ONE = 'tests/out/fx-spacing-one', GRP = 'tests/out/fx-spacing-group';
if (!fs.existsSync(ONE + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', ONE, '--messages', '1200', '--seed', '21'], { stdio: 'ignore' });
{
  const people = ['Zhou Wei (admin) 🏮', 'Aisha Rahman', 'Kenji 健二', 'Li Ming', 'Grandma Zhang 👵', 'Dr. Christopher Alexander Montgomery-Smith', 'Mei', 'Omar', 'Yuki', 'Sarah ✨', 'Tom', 'Priya', 'Carlos', 'Anna', 'Wang Fang'];
  fs.rmSync(GRP, { recursive: true, force: true }); fs.mkdirSync(GRP, { recursive: true });
  const L = ['[05/01/2025, 09:00:00] Zhou Wei (admin) 🏮: ‎Zhou Wei (admin) 🏮 created group "Family & Friends 家人朋友 🌸"'];
  for (let i = 0; i < 600; i++) {
    const d = new Date(2025, 0, 5 + Math.floor(i / 20), 9 + (i % 12), (i * 7) % 60, i % 60);
    const p = n => String(n).padStart(2, '0');
    L.push(`[${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}] ${people[i % people.length]}: message ${i} for everyone`);
  }
  fs.writeFileSync(path.join(GRP, '_chat.txt'), L.join('\n') + '\n');
}

const browser = await chromium.launch();
const net = [], errors = [];
async function openPage(viewport, mobile) {
  const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  await page.route('**/*', r => { const u = r.request().url(); if (/^(file|blob|data):/.test(u)) return r.continue(); net.push(u); return r.abort(); });
  page.on('pageerror', e => errors.push(String(e.message || e)));
  page.on('dialog', d => d.accept());
  await page.goto(pathToFileURL(VIEWER).href);
  return { ctx, page };
}
async function load(page, dir) {
  await page.setInputFiles('#in-folder', path.resolve(dir));
  await waitForChat(page);
  await page.click('#who-note .who-btn').catch(() => {});
  await settle(page, 300);
}

// ---------- P1 ----------
console.log('\nP1  Save is reachable in Contact / Group info');
const SIZES = [[1366, 768], [1280, 720], [1024, 600], [390, 844], [360, 640], [844, 390]];
const p1 = [];
for (const [w, h] of SIZES) {
  const { ctx, page } = await openPage({ width: w, height: h }, w < 600 || h < 600);
  for (const [label, dir] of [['group', GRP], ['1-on-1', ONE]]) {
    if (label === '1-on-1') await page.goto(pathToFileURL(VIEWER).href);
    await load(page, dir);
    await page.evaluate(() => openProfileModal());
    await page.waitForSelector('#profile-modal.open');
    await settle(page, 300);
    const r = await page.evaluate(() => { const b = $('pm-save').getBoundingClientRect(), box = document.querySelector('.profile-modal-inner').getBoundingClientRect(); return { save: b.top >= 0 && b.bottom <= innerHeight, box: box.top >= 0 && box.bottom <= innerHeight + 1 }; });
    let saved = false;
    if (r.save) { await page.click('#pm-save'); await settle(page, 300); saved = !(await page.evaluate(() => $('profile-modal').classList.contains('open'))); }
    p1.push({ size: `${w}x${h}`, label, ...r, saved });
  }
  await ctx.close();
}
const bad1 = p1.filter(x => !x.save || !x.box || !x.saved);
check('P1 at every size, Contact and Group info fit the screen and Save is on screen and saves', bad1.length === 0, JSON.stringify(bad1).slice(0, 300));

// ---------- P2 ----------
console.log('\nP2  nothing overlaps, nothing touches');
const AUDIT = root => {
  const out = [];
  // the part of an element that can be seen: clipped by every scrolling / hidden-overflow ancestor
  const seen = e => {
    let r = e.getBoundingClientRect(); let top = r.top, left = r.left, right = r.right, bottom = r.bottom;
    for (let a = e.parentElement; a; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') { const c = a.getBoundingClientRect(); top = Math.max(top, c.top); left = Math.max(left, c.left); right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom); }
    }
    top = Math.max(top, 0); bottom = Math.min(bottom, innerHeight);
    if (!(right - left > 1 && bottom - top > 1)) return null;
    // scrolled under something drawn on top of it (a sticky Save bar): not seen
    const top1 = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    if (top1 && !e.contains(top1) && !top1.contains(e) && !(top1.closest && top1.closest('.pp-cam, .pm-avatar-overlay'))) return null;
    return { top, left, right, bottom };
  };
  const shown = e => { for (let a = e; a; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false; } return true; };
  const label = e => (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/)[0] : (e.tagName === 'svg' ? '<svg>' : '')) + (e.textContent ? ' "' + e.textContent.trim().replace(/\s+/g, ' ').slice(0, 16) + '"' : '');
  const pieces = [...root.querySelectorAll('button, input, select, textarea, img, svg.ic, .pp-cam, [class*="thumb"], [class*="avatar"], h1, h2, h3, h4, label, a[href]')]
    .filter(e => shown(e)).map(e => ({ e, r: seen(e) })).filter(x => x.r);
  const layer = e => { for (let a = e; a; a = a.parentElement) { const p = getComputedStyle(a).position; if (p === 'sticky' || p === 'fixed') return a; } return null; };
  const solid = e => /^(BUTTON|INPUT|SELECT|TEXTAREA|A|IMG)$/.test(e.tagName) || e.matches('svg.ic, [class*="thumb"], [class*="avatar"]');
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    const { e: a, r: ra } = pieces[i], { e: b, r: rb } = pieces[j];
    if (a.contains(b) || b.contains(a)) continue;
    if (layer(a) !== layer(b)) continue;       // a sticky bar over content scrolling under it: two layers
    const ix = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), iy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    if (ix > 1 && iy > 1) { out.push(`OVERLAP ${Math.round(Math.min(ix, iy))}px ${label(a)} × ${label(b)}`); continue; }
    if (!solid(a) || !solid(b)) continue;
    const gap = ix > 0 ? Math.max(ra.top, rb.top) - Math.min(ra.bottom, rb.bottom) : iy > 0 ? Math.max(ra.left, rb.left) - Math.min(ra.right, rb.right) : Infinity;
    if (gap >= 0 && gap < 4) out.push(`TIGHT ${Math.round(gap)}px ${label(a)} × ${label(b)}`);
  }
  return out;
};
const SCREENS = [
  ['start page', null, null, 'body'],
  ['header', ONE, null, '#topbar'],
  ['toolbar', ONE, null, '#toolbar'],
  ['Settings', ONE, () => openSettings(), '#settings-modal'],
  ['Contact info', ONE, () => openProfileModal(), '#profile-modal'],
  ['Group info', GRP, () => openProfileModal(), '#profile-modal'],
  ['Bookmarks', ONE, async () => { await toggleBookmark(40); openBookmarks(); }, '#bookmarks'],
  ['Gallery', ONE, () => openGallery(), '#gallery'],
  ['Memories', ONE, () => openAnalytics('today'), '#analytics'],
  ['My corrections', ONE, () => openCorrModal(), '#corr-modal'],
  ['Save as PDF', ONE, () => openChatPdfModal(), '#pdf-modal'],
];
for (const [w, h, tag] of [[1440, 900, 'computer'], [390, 844, 'phone']]) {
  const { ctx, page } = await openPage({ width: w, height: h }, w < 600);
  let loaded = null;
  for (const [name, dir, open, sel] of SCREENS) {
    if (dir && loaded !== dir) { if (loaded) await page.goto(pathToFileURL(VIEWER).href); await load(page, dir); loaded = dir; }
    if (open) { await page.evaluate(open); await settle(page, 700); }
    const found = await page.evaluate(`(${AUDIT.toString()})(document.querySelector(${JSON.stringify(sel)}))`);
    check(`P2 ${tag} · ${name}: nothing overlaps or touches`, found.length === 0, found.slice(0, 4).join(' | '));
    if (open) {
      await page.keyboard.press('Escape'); await settle(page, 250);
      await page.evaluate(() => { for (const f of [closeProfileModal, closeSettings, closeCorrModal, closeChatPdfModal, closeBookmarks, closeGallery, closeAnalytics]) try { f(); } catch (_) { /* not open */ } });
    }
  }
  await ctx.close();
}

// ---------- P3–P5 ----------
console.log('\nP3–P5  avatars, Settings, long names');
{
  const { ctx, page } = await openPage({ width: 1440, height: 900 }, false);
  await load(page, ONE);
  await page.evaluate(() => openProfileModal());
  await page.waitForSelector('#profile-modal.open');
  const av = await (await page.$('#pm-avatar')).boundingBox();
  await page.mouse.move(av.x + av.width / 2, av.y + av.height / 2);
  await settle(page, 400);
  const p3 = await page.evaluate(() => ({ letter: getComputedStyle($('pm-avatar-letter')).opacity, overlay: getComputedStyle(document.querySelector('#pm-avatar .pm-avatar-overlay')).opacity }));
  check('P3 hovering an avatar shows "Change photo" and hides the letter under it', +p3.letter === 0 && +p3.overlay === 1, JSON.stringify(p3));
  await page.evaluate(() => closeProfileModal());
  await page.evaluate(() => openSettings());
  await page.waitForSelector('#settings-modal.open');
  const p4 = await page.evaluate(() => ({
    sliders: ['set-fontsize', 'set-bubble-width', 'set-chat-width'].map(id => Math.round($(id).getBoundingClientRect().left)),
    selects: [...document.querySelectorAll('#settings-modal .setting-row > select')].filter(s => s.offsetWidth).map(s => Math.round(s.getBoundingClientRect().width)),
  }));
  check('P4 the three sliders start on one line; the selects share one width', new Set(p4.sliders).size === 1 && new Set(p4.selects).size === 1, JSON.stringify(p4));
  await page.evaluate(() => closeSettings());
  await page.goto(pathToFileURL(VIEWER).href);
  await load(page, GRP);
  await page.evaluate(() => openProfileModal());
  await page.waitForSelector('#profile-modal.open .pp-name-input');
  const p5 = await page.evaluate(() => { const i = [...document.querySelectorAll('.pp-name-input')].find(x => /Montgomery/.test(x.title)); return i && { ellipsis: getComputedStyle(i).textOverflow, cut: i.scrollWidth > i.clientWidth, title: i.title }; });
  check('P5 a long name ends in "…" and keeps the whole name as its title', !!p5 && p5.ellipsis === 'ellipsis' && p5.cut && /Montgomery-Smith/.test(p5.title), JSON.stringify(p5));
  await ctx.close();
}

// ---------- P6 ----------
console.log('\nP6  privacy and errors');
check('P6 zero network requests', net.length === 0, net.slice(0, 3).join(', '));
check('P6 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
