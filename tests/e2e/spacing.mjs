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
     P7  a computer: the wallpaper fills the chat's width beside the chat
         list; the messages keep to the reader's column
     P8  a wide screen (≥ 1000 px, option E step 1): one header with search
         inside, the list beside it marks the open chat, the timeline at the
         bottom; a narrower one has no side list but a ‹ back to it
     P9  the start page on a computer: the list on the left, one card in the
         middle of the rest, the export steps shown
     P10 a short screen (200 % zoom, 640×360): the header and the timeline
         take at most 45 % of the height; every ⚙ item can be reached
     P11 "Which one are you?" in a 15-person group: five people and
         "Others (10)…", which shows everyone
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
    // The time river's bars and ★ are a bar chart: they sit side by side on purpose (option E step 2).
    .filter(e => shown(e) && !(e.closest && e.closest('#tl-river'))).map(e => ({ e, r: seen(e) })).filter(x => x.r);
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
  ['Settings', ONE, () => openSettings('reading'), '#settings-modal'],
  // Settings and the manual in pages (2026-11-29): each page on its own.
  ['Settings · Look', ONE, () => openSettings('look'), '#settings-modal'],
  ['Settings · Behaviour', ONE, () => openSettings('habits'), '#settings-modal'],
  ['Settings · Your data', ONE, () => openSettings('data'), '#settings-modal'],
  ['Settings · About', ONE, () => openSettings('about'), '#settings-modal'],
  ['Manual · Welcome', ONE, () => openInfoModal('welcome'), '#info-modal'],
  ['Manual · Opening a chat', ONE, () => openInfoModal('open'), '#info-modal'],
  ['Manual · Keyboard shortcuts', ONE, () => openInfoModal('keys'), '#info-modal'],
  ['Manual · When something goes wrong', ONE, () => openInfoModal('help'), '#info-modal'],
  ['Contact info', ONE, () => openProfileModal(), '#profile-modal'],
  ['Group info', GRP, () => openProfileModal(), '#profile-modal'],
  ['Bookmarks', ONE, async () => { await toggleBookmark(40); openBookmarks(); }, '#bookmarks'],
  ['Gallery', ONE, () => openGallery(), '#gallery'],
  ['Memories', ONE, () => openAnalytics('today'), '#analytics'],
  ['My corrections', ONE, () => openCorrModal(), '#corr-modal'],
  ['Save as PDF', ONE, () => openChatPdfModal(), '#pdf-modal'],
  ['chat list', ONE, null, '#chat-list-pane'],
  ['timeline', ONE, null, '#timeline-bar'],
];
for (const [w, h, tag] of [[1440, 900, 'computer'], [390, 844, 'phone']]) {
  const { ctx, page } = await openPage({ width: w, height: h }, w < 600);
  let loaded = null;
  for (const [name, dir, open, sel] of SCREENS) {
    if (dir && loaded !== dir) { if (loaded) await page.goto(pathToFileURL(VIEWER).href); await load(page, dir); loaded = dir; }
    if (open) { await page.evaluate(open); await settle(page, 700); }
    // A pointer resting on a tile (as on CI) must not bring it closer to its neighbours.
    if (name === 'Gallery' && w >= 600) { const t = await page.$('#gallery .gal-item'); if (t) { await t.hover(); await settle(page, 300); } }
    if (!(await page.evaluate(sel => { const e = document.querySelector(sel); return !!e && e.offsetParent !== null || (e && getComputedStyle(e).position === 'fixed' && getComputedStyle(e).display !== 'none'); }, sel))) continue;
    const found = await page.evaluate(`(${AUDIT.toString()})(document.querySelector(${JSON.stringify(sel)}))`);
    check(`P2 ${tag} · ${name}: nothing overlaps or touches`, found.length === 0, found.slice(0, 4).join(' | '));
    if (open) {
      await page.keyboard.press('Escape'); await settle(page, 250);
      await page.evaluate(() => { for (const f of [closeProfileModal, closeSettings, closeInfoModal, closeCorrModal, closeChatPdfModal, closeBookmarks, closeGallery, closeAnalytics]) try { f(); } catch (_) { /* not open */ } });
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
  await page.evaluate(() => openSettings('reading'));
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

// ---------- P7–P11 ----------
console.log('\nP7–P11  the layout on computers, wide and short screens (option E step 1)');
{
  const { ctx, page } = await openPage({ width: 1920, height: 1080 }, false);
  await page.waitForSelector('#landing');
  const p9 = await page.evaluate(() => {
    const pane = $('chat-list-pane').getBoundingClientRect(), card = $('drop-zone').getBoundingClientRect(), main = $('main-content').getBoundingClientRect();
    return { pane: Math.round(pane.width), cardCentre: Math.round((card.left + card.right) / 2), mainCentre: Math.round((main.left + main.right) / 2), lib: getComputedStyle(document.querySelector('#landing > .landing-library')).display, how: document.querySelectorAll('#drop-zone .landing-how li').length, overlap: card.left < pane.right };
  });
  check('P9 the start page: the chat list on the left, one card in the middle of the rest with the export steps', p9.pane >= 300 && Math.abs(p9.cardCentre - p9.mainCentre) <= 4 && p9.lib === 'none' && p9.how === 3 && !p9.overlap, JSON.stringify(p9));
  await load(page, ONE);
  const p7 = await page.evaluate(() => {
    const ca = $('chat-area').getBoundingClientRect(), pane = $('chat-list-pane').getBoundingClientRect();
    const day = $('day-panel').classList.contains('open') ? $('day-panel').getBoundingClientRect().width : 0;   // This day opens by itself at ≥ 1500 px
    const rows = [...document.querySelectorAll('#chat-area .msg-row .bubble')].map(b => b.getBoundingClientRect());
    const col = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--chat-max-width')) || 980;
    return { paneW: Math.round(ca.width), expect: innerWidth - Math.round(pane.width) - Math.round(day), left: Math.round(Math.min(...rows.map(r => r.left)) - ca.left), right: Math.round(ca.right - Math.max(...rows.map(r => r.right))), span: Math.round(Math.max(...rows.map(r => r.right)) - Math.min(...rows.map(r => r.left))), col };
  });
  check('P7 the wallpaper fills the chat\'s width between the list and This day; the messages keep to the column, centred', Math.abs(p7.paneW - p7.expect) <= 2 && p7.span <= p7.col && Math.abs(p7.left - p7.right) <= 80, JSON.stringify(p7));
  const p8 = await page.evaluate(() => {
    const top = $('topbar').getBoundingClientRect(), main = $('main-content').getBoundingClientRect(), tl = $('timeline-bar').getBoundingClientRect();
    return { open: !!document.querySelector('#cl-list .rc-card.open'), bandsAbove: Math.round(main.top - top.bottom), headerH: Math.round(top.height), timelineBottom: Math.round(innerHeight - tl.bottom), searchInHeader: $('topbar').contains($('search-input')) };
  });
  check('P8 a wide screen: one header (search inside), the list beside it marks the open chat, the timeline at the bottom', p8.open && p8.bandsAbove <= 1 && p8.headerH <= 64 && p8.timelineBottom === 0 && p8.searchInHeader, JSON.stringify(p8));
  await page.setViewportSize({ width: 900, height: 800 });
  await settle(page, 200);
  check('P8 a narrower screen has no side list (and a ‹ back to the list)', await page.evaluate(() => getComputedStyle($('chat-list-pane')).display === 'none' && getComputedStyle($('back-to-list')).display !== 'none'));
  await ctx.close();
}
{
  const { ctx, page } = await openPage({ width: 640, height: 360 }, false);
  await load(page, ONE);
  // The chrome: the header on top and the timeline at the bottom (option E step 1).
  const p10 = await page.evaluate(() => ({ chrome: Math.round($('topbar').getBoundingClientRect().bottom + innerHeight - $('timeline-bar').getBoundingClientRect().top), h: innerHeight }));
  await page.click('#refresh-menu-btn');
  const reach = await page.evaluate(() => { const d = $('refresh-dropdown'); const items = [...d.querySelectorAll('.refresh-item')].filter(i => getComputedStyle(i).display !== 'none'); const last = items[items.length - 1]; last.scrollIntoView({ block: 'nearest' }); const r = last.getBoundingClientRect(); return { n: items.length, lastIn: r.bottom <= innerHeight && r.top >= 0 }; });
  check('P10 a short screen: the chrome takes ≤ 45 % of the height, every ⚙ item reachable', p10.chrome <= p10.h * 0.45 && reach.lastIn, JSON.stringify({ ...p10, ...reach }));
  await ctx.close();
}
{
  const { ctx, page } = await openPage({ width: 1366, height: 768 }, false);
  await page.setInputFiles('#in-folder', path.resolve(GRP));
  await waitForChat(page);
  const a = await page.evaluate(() => ({ chips: document.querySelectorAll('#who-note .who-btn').length, more: !!document.querySelector('#who-note .who-more'), h: Math.round($('who-note').getBoundingClientRect().height) }));
  await page.click('#who-note .who-more');
  const b = await page.evaluate(() => document.querySelectorAll('#who-note .who-btn').length);
  check('P11 "Which one are you?": five people and "Others…", which shows all fifteen; low on the screen', a.chips === 5 && a.more && b === 15 && a.h <= 140, JSON.stringify({ ...a, all: b }));
  await ctx.close();
}

// ---------- P12 ----------
console.log('\nP12  the search box (Lai, 2026-11-25: text too close to the edge, corners too sharp)');
for (const [vp, phone] of [[{ width: 1440, height: 900 }, false], [{ width: 390, height: 844 }, true]]) {
  const { ctx, page } = await openPage(vp, phone);
  await load(page, ONE);
  const r = await page.evaluate(() => {
    const out = [];
    for (const theme of ['light', 'bright', 'clean', 'dark']) {
      settings.theme = theme; applySettings(settings);
      const box = document.querySelector('#toolbar .tb-search'), inp = $('search-input');
      const b = box.getBoundingClientRect(), i = inp.getBoundingClientRect(), cs = getComputedStyle(inp);
      const bg = cs.backgroundColor, clear = bg === 'transparent' || /rgba\(\d+, \d+, \d+, 0\)/.test(bg);
      out.push({ theme, textGap: Math.round(i.left + parseFloat(cs.paddingLeft) - b.left), radius: parseFloat(getComputedStyle(box).borderTopLeftRadius), half: b.height / 2, clear, icon: !!box.querySelector('.tb-search-ic') });
    }
    return out;
  });
  const bad = r.filter(x => x.textGap < 28 || x.radius < x.half || !x.clear || !x.icon);
  check(`P12 ${phone ? 'phone' : 'computer'}: one rounded field in every theme, the text ≥ 28 px from its edge, no square box inside`, bad.length === 0, JSON.stringify(bad.length ? bad : r[0]));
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
