#!/usr/bin/env node
/* ============================================================
   test:extremes — nothing fights, whatever the reader pushes (Lai,
   2026-11-29: "the pin covers things"; "if one month has several bookmarks,
   do they fight? scan the whole repository; think about what happens at
   every extreme"). And Settings / the manual in pages, the new reader's
   panda, and the lighter timeline preview. Synthetic chats only.

     X1  the chat list: 📌 and ✕ sit after the text, never over the name or
         the line under it (resting, hovered, pinned, a very long name); a
         hidden ✕ takes no clicks; on a touch screen both show, 40 px
     X2  the time river at the extremes — 25 years with 3,000 bookmarks, a
         two-day chat, a 360 px phone: ★ buttons never touch, at most one
         per 14 px; years under the slider touch neither a ★ nor the dates
     X3  a ★ with a number opens the list of its bookmarks; one opens it
     X4  two notes floating over the chat stack, one above the other; the
         chat gets room at its bottom while they show, none after
     X5  the "Undo" message sits above the timeline, not over it
     X6  Settings in five pages and the manual in twelve chapters: tabs,
         ↑ ↓ Home End, opens where it was left, ‹ › named after the chapters
         (and renamed in Chinese), every page laid out without overlap
     X7  a new reader on a dark device: Light + Panda + Bamboo; the old
         "followed the device" setting keeps following
     X8  the timeline preview while dragging: at most 48 rows, ≤ 8 above the
         message (the screen below it just as full as before)
     X9  zero network requests, no page errors
     X11 a chat reopens where it was last read; "Newest ↓"; the setting off
     X12 the accent palette: 15 round swatches, any colour of your own, kept,
         a stored non-colour refused
     X13 Memories show files as they look: the first sticker, video (a GIF
         looping silently) and voice message, not their file names
     X10 ↓, "Back to …", the floating notes, "Undo" and the timeline (or the
         immersive dock) all at once: stacked from the bottom, none over another

   Usage: node tests/e2e/extremes.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { chromium, VIEWER, loadFixture, settle, makeChecker } from './harness.mjs';

const { results, check } = makeChecker();
const gen = (dir, args) => { if (!fs.existsSync(dir + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', dir, ...args], { stdio: 'ignore' }); };
const ONE = 'tests/out/fx-extremes', LONG = 'tests/out/fx-extremes-25y', SHORT = 'tests/out/fx-extremes-2d';
gen(ONE, ['--messages', '800', '--media', '0', '--seed', '91']);
gen(LONG, ['--messages', '30000', '--days', '9200', '--media', '0', '--seed', '92']);
gen(SHORT, ['--messages', '200', '--days', '1', '--media', '0', '--seed', '93']);
const net = [], errors = [];
const browser = await chromium.launch();
async function newPage(viewport, touch) {
  const ctx = await browser.newContext({ viewport, ...(touch ? { isMobile: true, hasTouch: true } : {}) });
  const page = await ctx.newPage();
  await page.route('**/*', r => { const u = r.request().url(); if (/^(file|blob|data):/.test(u)) return r.continue(); net.push(u); return r.abort(); });
  page.on('pageerror', e => errors.push(String(e.message || e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(pathToFileURL(VIEWER).href);
  return { ctx, page };
}
async function open(page, dir) {
  await loadFixture(page, dir);
  await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); document.getElementById('copy-note')?.remove(); });
  await settle(page, 400);
}
const touches = (a, b, gap = 0) => a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;

// ---------- X1 ----------
console.log('\nX1  the chat list');
{
  const { ctx, page } = await newPage({ width: 1280, height: 860 });
  await open(page, ONE);
  await page.evaluate(async () => {
    state.chatMeta.displayNames = { ...(state.chatMeta.displayNames || {}) };
    for (const s of state.senders || []) state.chatMeta.displayNames[s] = 'Bartholomew Maximilian Featherstonehaugh-Wolstenholme the Third';
    state.chatMeta.pinned = true; await dbPut(state.chatMeta); refreshRecentChats();
  });
  await page.waitForSelector('#cl-list .rc-card .rc-pin');
  const measure = () => page.evaluate(() => {
    const c = document.querySelector('#cl-list .rc-card'), r = e => e.getBoundingClientRect();
    const text = [c.querySelector('.rc-name'), c.querySelector('.rc-meta'), c.querySelector('.rc-when')].filter(Boolean).map(r);
    const btns = [...c.querySelectorAll('.rc-pin, .rc-remove')].filter(b => getComputedStyle(b).opacity !== '0' && r(b).width > 0).map(r);
    const hit = text.some(a => btns.some(b => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
    const rm = c.querySelector('.rc-remove');
    return { hit, shown: btns.length, rmClicks: getComputedStyle(rm).pointerEvents !== 'none', rmW: Math.round(r(rm).width), cut: c.querySelector('.rc-name').scrollWidth > c.querySelector('.rc-name').clientWidth };
  });
  await page.mouse.move(900, 500);
  const rest = await measure();
  await page.hover('#cl-list .rc-card');
  await page.waitForTimeout(300);                      // the buttons fade in (0.15 s)
  const hover = await measure();
  check('X1 resting (pinned): 📌 shows beside the text, not over it; the ✕ takes no width and no clicks', !rest.hit && rest.shown === 1 && !rest.rmClicks && rest.rmW === 0 && rest.cut, JSON.stringify(rest));
  check('X1 hovered: 📌 and ✕ beside the text, not over it; a very long name ends in "…"', !hover.hit && hover.shown === 2 && hover.rmClicks && hover.cut, JSON.stringify(hover));
  await page.keyboard.press('Tab');
  const focusable = await page.evaluate(() => { const c = document.querySelector('#cl-list .rc-card'); c.focus(); return getComputedStyle(c.querySelector('.rc-remove')).pointerEvents !== 'none'; });
  check('X1 a keyboard reaches them: the row\'s focus shows them', focusable);
  await ctx.close();
  const ph = await newPage({ width: 390, height: 844 }, true);
  await ph.page.evaluate(() => { localStorage.clear(); });
  await open(ph.page, ONE);
  await ph.page.goto(pathToFileURL(VIEWER).href);
  await ph.page.waitForSelector('#recent-chats .rc-card', { timeout: 15000 });
  const t = await ph.page.evaluate(() => {
    const c = document.querySelector('#recent-chats .rc-card'), r = e => e.getBoundingClientRect();
    const b = [...c.querySelectorAll('.rc-pin, .rc-remove')].map(r), text = [c.querySelector('.rc-name'), c.querySelector('.rc-meta')].map(r);
    return { sizes: b.map(x => [Math.round(x.width), Math.round(x.height)]), hit: text.some(a => b.some(x => a.left < x.right && x.left < a.right && a.top < x.bottom && x.top < a.bottom)) };
  });
  check('X1 a touch screen (no hover): 📌 and ✕ show, 40 px, beside the text', !t.hit && t.sizes.length === 2 && t.sizes.every(([w, h]) => w >= 40 && h >= 40), JSON.stringify(t));
  await ph.ctx.close();
}

// ---------- X2 / X3 ----------
console.log('\nX2–X3  the time river at the extremes');
const riverFacts = page => page.evaluate(() => {
  const r = e => e.getBoundingClientRect();
  const marks = [...document.querySelectorAll('#tl-river .tl-mark')].map(r);
  let touching = 0;
  for (let i = 1; i < marks.length; i++) if (marks[i].left < marks[i - 1].right + 1) touching++;
  const years = [...document.querySelectorAll('#tl-river .tl-year-n')].map(r);
  const dates = ['tl-start', 'tl-end'].map(id => r($(id)));
  const yHit = years.some(y => marks.some(m => y.left < m.right && m.left < y.right && y.top < m.bottom && m.top < y.bottom) || dates.some(d => d.width && y.left < d.right && d.left < y.right && y.top < d.bottom && d.top < y.bottom));
  let yTouch = 0;
  for (let i = 1; i < years.length; i++) if (years[i].left < years[i - 1].right + 2) yTouch++;
  const w = r($('tl-river')).width;
  const n = Object.keys(state.chatMeta.bookmarks || {}).length;
  return { n, marks: marks.length, max: Math.ceil(w / 14) + 1, touching, years: years.length, yHit, yTouch, w: Math.round(w) };
});
const addBookmarks = (page, n, bunch) => page.evaluate(([n, bunch]) => {
  const N = state.messages.length, bm = state.chatMeta.bookmarks = {};
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; bm && Object.keys(bm).length < n && k < n * 5; k++) {
    const i = k < bunch ? Math.floor(N * 0.4) + k * 2 : Math.floor(rnd() * N);
    if (!state.messages[i].isSystem) bm[i] = { added: Date.now(), preview: 'p' + i };
  }
  riverMarks();
}, [n, bunch]);
for (const [dir, vp, n, tag] of [[LONG, { width: 1280, height: 860 }, 3000, '25 years · 3,000 bookmarks'], [LONG, { width: 360, height: 760 }, 3000, '25 years · 3,000 bookmarks · 360 px phone'], [SHORT, { width: 1280, height: 860 }, 40, 'a two-day chat · 40 bookmarks'], [ONE, { width: 1280, height: 860 }, 12, 'a year · 12 bookmarks, 8 in one month']]) {
  const { ctx, page } = await newPage(vp, vp.width < 600);
  await open(page, dir);
  await page.waitForFunction(() => !!document.querySelector('#tl-river .tl-bar'), null, { timeout: 20000 });
  await addBookmarks(page, n, 8);
  await settle(page, 200);
  const f = await riverFacts(page);
  check(`X2 ${tag}: ${f.marks} ★ buttons (≤ 1 per 14 px), none touching; years touch no ★, no date, no year`, f.marks > 0 && f.marks <= f.max && f.touching === 0 && !f.yHit && f.yTouch === 0, JSON.stringify(f));
  if (dir === ONE) {
    const grp = await page.evaluate(() => { const b = [...document.querySelectorAll('#tl-river .tl-mark.many')][0]; return b ? { n: +b.querySelector('.tl-mark-n').textContent, title: b.title } : null; });
    await page.click('#tl-river .tl-mark.many');
    await settle(page, 200);
    const menu = await page.evaluate(() => ({ open: $('msg-menu').classList.contains('open'), items: $('msg-menu').querySelectorAll('.ctx-item').length, top: Math.round($('msg-menu').getBoundingClientRect().bottom), tl: Math.round($('timeline-bar').getBoundingClientRect().top) }));
    const want = await page.evaluate(() => _river.markGroups.find(g => g.items.length > 1).items[1]);
    await page.click('#msg-menu .ctx-item >> nth=1');
    await settle(page, 600);
    const went = await page.evaluate(w => { const top = getTopVisibleMsgIdx(); return { top, want: w, near: Math.abs(top - w) <= 2 }; }, want);
    check('X3 a ★ with a number lists its bookmarks above the timeline; choosing one opens that message', !!grp && grp.n >= 2 && menu.open && menu.items === Math.min(grp.n, 8) + (grp.n > 8 ? 1 : 0) && menu.top <= menu.tl && went.near, JSON.stringify({ grp, menu, went }));
    const single = await page.evaluate(() => { const b = [...document.querySelectorAll('#tl-river .tl-mark:not(.many)')][0]; return b && +b.dataset.idx; });
    await page.click('#tl-river .tl-mark:not(.many) >> nth=0');
    await settle(page, 600);
    const one = await page.evaluate(i => ({ menu: $('msg-menu').classList.contains('open'), near: Math.abs(getTopVisibleMsgIdx() - i) <= 2 }), single);
    check('X3 a single ★ opens its message at once', !one.menu && one.near, JSON.stringify(one));

    // ---------- X4 / X5 ----------
    console.log('\nX4–X5  notes and messages that float');
    await page.evaluate(() => {
      showCopyNote([{ sure: true }, { sure: true }]);
      const n = document.createElement('div'); n.className = 'media-note copy-note link-note'; n.id = 'link-note';
      const sp = document.createElement('span'); sp.className = 'who-q'; sp.textContent = t('link.questionNoDate', { name: 'Someone', saved: '3 bookmarks' });
      n.appendChild(sp); floatNote(n);
    });
    await settle(page, 300);
    const notes = await page.evaluate(() => {
      const a = $('copy-note').getBoundingClientRect(), b = $('link-note').getBoundingClientRect();
      return { overlap: a.top < b.bottom && b.top < a.bottom, gap: Math.round(Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom)), pad: parseInt(state.chatArea.style.paddingBottom || '0', 10), h: Math.round($('float-notes').offsetHeight) };
    });
    await page.evaluate(() => { $('copy-note').remove(); $('link-note').remove(); });
    await settle(page, 300);
    const after = await page.evaluate(() => state.chatArea.style.paddingBottom);
    check('X4 two floating notes stack (no overlap); the chat gets that much room at its bottom, and none once they go', !notes.overlap && notes.gap >= 4 && notes.pad >= notes.h && after === '', JSON.stringify({ notes, after }));
    await page.evaluate(() => showCorrToast('Undo test', () => {}));
    await page.waitForTimeout(400);
    const toast = await page.evaluate(() => { const a = document.querySelector('.corr-toast.open').getBoundingClientRect(), b = $('timeline-bar').getBoundingClientRect(); return { toastBottom: Math.round(a.bottom), timelineTop: Math.round(b.top) }; });
    check('X5 the "Undo" message sits above the timeline', toast.toastBottom <= toast.timelineTop, JSON.stringify(toast));

  }
  await ctx.close();
}

{
  const { ctx, page } = await newPage({ width: 1280, height: 860 });
  await open(page, LONG);
  // ---------- X8 ----------
  console.log('\nX8  the timeline preview');
  const sl = await page.$eval('#tl-slider', el => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top + b.height / 2, w: b.width }; });
  await page.mouse.move(sl.x + sl.w * 0.8, sl.y); await page.mouse.down();
  const wins = [];
  for (const p of [0.6, 0.45, 0.3, 0.2]) {
    await page.mouse.move(sl.x + sl.w * p, sl.y, { steps: 3 });
    await page.waitForTimeout(120);
    wins.push(await page.evaluate(() => { const top = getTopVisibleMsgIdx(); return { rows: state.renderEndIdx - state.renderStartIdx, above: top - state.renderStartIdx }; }));
  }
  await page.mouse.up();
  await settle(page, 600);
  check('X8 while dragging, the window holds ≤ 48 rows with ≤ 8 above the message at the top', wins.every(w => w.rows <= 48 && w.above <= 9), JSON.stringify(wins));
  await ctx.close();
}

// ---------- X6 ----------
console.log('\nX6  Settings and the manual in pages');
{
  const { ctx, page } = await newPage({ width: 1280, height: 860 });
  await page.evaluate(() => openSettings());
  await settle(page, 200);
  const s0 = await page.evaluate(() => ({ tabs: [...document.querySelectorAll('#settings-book .book-tab')].map(t => t.dataset.page), shown: [...document.querySelectorAll('#settings-book .book-page')].filter(p => !p.hidden).map(p => p.id), sel: document.querySelector('#settings-book [aria-selected="true"]').dataset.page }));
  await page.focus('#st-tab-reading');
  await page.keyboard.press('ArrowDown');
  const k1 = await page.evaluate(() => ({ sel: document.querySelector('#settings-book [aria-selected="true"]').dataset.page, focus: document.activeElement.id }));
  await page.keyboard.press('End');
  const k2 = await page.evaluate(() => document.querySelector('#settings-book [aria-selected="true"]').dataset.page);
  await page.keyboard.press('Home');
  const k3 = await page.evaluate(() => document.querySelector('#settings-book [aria-selected="true"]').dataset.page);
  await page.click('#st-tab-data');
  await page.evaluate(() => closeSettings());
  await page.evaluate(() => openSettings());
  const again = await page.evaluate(() => document.querySelector('#settings-book [aria-selected="true"]').dataset.page);
  check('X6 Settings: five pages, one shown; ↓ End Home move between them; it opens where it was left', JSON.stringify(s0.tabs) === '["reading","look","habits","data","about"]' && s0.shown.length === 1 && s0.sel === 'reading' && k1.sel === 'look' && k1.focus === 'st-tab-look' && k2 === 'about' && k3 === 'reading' && again === 'data', JSON.stringify({ s0, k1, k2, k3, again }));
  const overlaps = [];
  for (const pg of s0.tabs) {
    await page.evaluate(pg => openSettings(pg), pg);
    await settle(page, 120);
    overlaps.push(...await page.evaluate(pg => {
      const root = document.querySelector('#st-' + pg), out = [];
      const els = [...root.querySelectorAll('label, input, select, button, .theme-tile, .setting-hint, .data-hint, h3, h4, p')].filter(e => e.offsetWidth && e.offsetHeight);
      const leaf = els.filter(e => !els.some(o => o !== e && e.contains(o)));
      for (let i = 0; i < leaf.length; i++) for (let j = i + 1; j < leaf.length; j++) {
        if (leaf[i].contains(leaf[j]) || leaf[j].contains(leaf[i]) || leaf[i].closest('label') === leaf[j].closest('label') && leaf[i].closest('label')) continue;
        const a = leaf[i].getBoundingClientRect(), b = leaf[j].getBoundingClientRect();
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(pg + ': ' + (leaf[i].id || leaf[i].className || leaf[i].tagName) + ' × ' + (leaf[j].id || leaf[j].className || leaf[j].tagName));
      }
      return out;
    }, pg));
  }
  check('X6 every Settings page is laid out with nothing overlapping', overlaps.length === 0, overlaps.slice(0, 4).join(' | '));
  await page.evaluate(() => closeSettings());
  await page.evaluate(() => openInfoModal());
  await settle(page, 200);
  const m0 = await page.evaluate(() => ({ n: document.querySelectorAll('#info-book .book-tab').length, sel: document.querySelector('#info-book [aria-selected="true"]').dataset.page, prev: $('man-prev').hidden, next: $('man-next').textContent, empty: [...document.querySelectorAll('#info-book .man-body')].filter(b => b.textContent.trim().length < 60).map(b => b.closest('.book-page').id) }));
  await page.click('#man-next');
  const m1 = await page.evaluate(() => ({ sel: document.querySelector('#info-book [aria-selected="true"]').dataset.page, prev: $('man-prev').textContent, top: document.querySelector('#info-book .book-pages').scrollTop }));
  await page.evaluate(() => showManualPage('help'));
  const m2 = await page.evaluate(() => ({ next: $('man-next').hidden, prev: $('man-prev').textContent }));
  await page.evaluate(() => setLanguage('zh'));
  const m3 = await page.evaluate(() => ({ prev: $('man-prev').textContent, tab: document.querySelector('#man-tab-keys span').textContent }));
  await page.evaluate(() => setLanguage('en'));
  await page.keyboard.press('Escape');
  const closed = await page.evaluate(() => !$('info-modal').classList.contains('open'));
  check('X6 the manual: twelve chapters with real text, opens on Welcome, Next › names the next chapter, ‹ the one before; the last has no Next', m0.n === 12 && m0.sel === 'welcome' && m0.prev && m0.next === 'Opening a chat ›' && m0.empty.length === 0 && m1.sel === 'open' && m1.prev === '‹ Welcome' && m2.next && m2.prev === '‹ Keyboard shortcuts', JSON.stringify({ m0, m1, m2 }));
  check('X6 in Chinese the chapters and ‹ › are Chinese; Esc closes the manual', m3.prev === '‹ 快捷键' && m3.tab === '快捷键' && closed, JSON.stringify({ m3, closed }));
  await page.evaluate(() => { openSettings('about'); $('set-open-manual').click(); });
  const fromAbout = await page.evaluate(() => ({ settings: $('settings-modal').classList.contains('open'), manual: $('info-modal').classList.contains('open') }));
  check('X6 Settings → About → "Open the manual" opens it', !fromAbout.settings && fromAbout.manual, JSON.stringify(fromAbout));
  await ctx.close();
}

// ---------- X7 ----------
console.log('\nX7  a new reader, and an old one');
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: 'dark' });
  const page = await ctx.newPage();
  await page.route('**/*', r => { const u = r.request().url(); if (/^(file|blob|data):/.test(u)) return r.continue(); net.push(u); return r.abort(); });
  page.on('pageerror', e => errors.push(String(e.message || e)));
  await page.goto(pathToFileURL(VIEWER).href);
  const fresh = await page.evaluate(() => ({ theme: settings.theme, skin: settings.skin, accent: settings.accent, panda: document.body.classList.contains('theme-light') }));
  const key = await page.evaluate(() => SETTINGS_KEY);
  await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ theme: 'light', themePicked: false, skin: 'panda', accent: 'bamboo', settingsVersion: 6 })), key);
  await page.reload();
  const follower = await page.evaluate(() => settings.theme);
  await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ theme: 'light', skin: 'panda', accent: 'bamboo', settingsVersion: 6 })), key);
  await page.reload();
  const older = await page.evaluate(() => settings.theme);
  check('X7 a new reader on a dark device lands on Light + Panda + Bamboo', fresh.theme === 'light' && fresh.skin === 'panda' && fresh.accent === 'bamboo', JSON.stringify(fresh));
  check('X7 someone who was following the device (2.0.0) still is; older settings keep their theme', follower === 'dark' && older === 'light', JSON.stringify({ follower, older }));
  await ctx.close();
}

// ---------- X10 ----------
console.log('\nX10  everything that floats at the bottom, at once');
for (const [vp, tag, panels] of [[{ width: 1280, height: 860 }, 'computer'], [{ width: 1440, height: 900 }, 'computer with the search panel and This day open', true], [{ width: 360, height: 740 }, 'phone 360 px']]) {
  const { ctx, page } = await newPage(vp, vp.width < 600);
  await open(page, ONE);
  if (panels) { await page.evaluate(() => { $('search-input').value = 'you'; doSearch('you'); openDayPanel(); }); await settle(page, 500); }
  const stack = async () => {
    await page.evaluate(() => { state.chatArea.scrollTop = state.chatArea.scrollHeight / 3; state.chatArea.dispatchEvent(new Event('scroll')); });
    await settle(page, 400);
    await page.evaluate(() => { showChatBackPill('memories'); showCopyNote([{ sure: true }]); showCorrToast('Undo test', () => {}); });
    await page.waitForTimeout(500);
    return page.evaluate(() => {
      const ids = ['jump-btn', 'chat-back-pill', 'float-notes', 'corr-toast', 'timeline-bar', 'imm-dock', 'search-panel', 'day-panel'];
      const vis = ids.map(id => [id, $(id)]).filter(([, e]) => e && !e.hidden && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && (e.id !== 'corr-toast' || e.classList.contains('open')) && (e.id !== 'search-panel' || document.body.classList.contains('search-open'))).map(([id, e]) => [id, e.getBoundingClientRect()]).filter(([, r]) => r.width && r.height);
      const hits = [];
      for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
        const [a, ra] = vis[i], [b, rb] = vis[j];
        if (ra.left < rb.right && rb.left < ra.right && ra.top < rb.bottom && rb.top < ra.bottom) hits.push(a + ' × ' + b);
      }
      return { shown: vis.map(v => v[0]), hits };
    });
  };
  const a = await stack();
  check(`X10 ${tag}: ↓, "Back to Memories", the floating note, "Undo" and the timeline all show, none over another`, a.hits.length === 0 && ['jump-btn', 'chat-back-pill', 'float-notes', 'corr-toast', 'timeline-bar'].every(id => a.shown.includes(id)), JSON.stringify(a));
  await page.evaluate(() => { document.getElementById('copy-note')?.remove(); hideChatBackPill(); setImmersive(true); });
  await settle(page, 400);
  const b = await stack();
  check(`X10 ${tag} · immersive reading: the same over the dock`, b.hits.length === 0 && b.shown.includes('imm-dock') && b.shown.includes('jump-btn'), JSON.stringify(b));
  await ctx.close();
}

// ---------- X11 ----------
console.log('\nX11  continue where you left off');
{
  const { ctx, page } = await newPage({ width: 1280, height: 860 });
  await open(page, ONE);
  const reopen = async () => {
    await page.reload();
    await page.waitForSelector('#cl-list .rc-card', { timeout: 15000 });
    await page.click('#cl-list .rc-card');
    await page.waitForFunction(() => state.messages.length > 0 && !document.getElementById('loading'), null, { timeout: 30000 });
    await settle(page, 1200);
    return page.evaluate(() => ({ top: getTopVisibleMsgIdx(), n: state.messages.length, toast: $('corr-toast').classList.contains('open') ? $('corr-toast').textContent : '' }));
  };
  const target = await page.evaluate(async () => { const i = Math.floor(state.messages.length * 0.35); await navigateTo(i, { block: 'start' }); return getTopVisibleMsgIdx(); });
  await page.mouse.move(700, 400); await page.mouse.wheel(0, 30); await settle(page, 2200);
  const saved = await page.evaluate(async () => ((await dbGet(state.chatId)) || {}).lastRead);
  const a = await reopen();
  check('X11 reopened from the list, the chat is back at the message read last time, and says so', !!saved && Math.abs(a.top - target) <= 4 && /left off/.test(a.toast), JSON.stringify({ saved: !!saved, target, a }));
  await page.click(`#corr-toast .corr-toast-undo >> text=${await page.evaluate(() => t('resume.newest'))}`);
  await settle(page, 2400);
  const b = await reopen();
  check('X11 "Newest ↓" goes to the end; stopping there, it reopens at the newest messages', b.top >= b.n - 40 && !b.toast, JSON.stringify(b));
  await page.evaluate(async () => { settings.resumeReading = false; saveSettings(settings); const i = Math.floor(state.messages.length * 0.2); await navigateTo(i, { block: 'start' }); });
  await page.mouse.wheel(0, 30); await settle(page, 2200);
  const c = await reopen();
  check('X11 with the setting off, a chat opens at the newest messages', c.top >= c.n - 40, JSON.stringify(c));
  await ctx.close();
}

// ---------- X12 ----------
console.log('\nX12  the accent palette');
{
  const { ctx, page } = await newPage({ width: 1280, height: 860 });
  await page.evaluate(() => openSettings('look'));
  await settle(page, 200);
  const sw = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll('#accent-grid .accent-tile')].map(e => e.getBoundingClientRect());
    return { n: tiles.length, round: tiles.every(r => Math.round(r.width) === 36 && Math.round(r.height) === 36), h: Math.round($('accent-grid').getBoundingClientRect().height), name: $('accent-now').textContent };
  });
  check('X12 fifteen round swatches (14 + your own) in at most two rows, the chosen one named', sw.n === 15 && sw.round && sw.h <= 90 && sw.name === 'Bamboo', JSON.stringify(sw));
  await page.click('#accent-grid [data-accent="violet"]');
  const v = await page.evaluate(() => ({ accent: settings.accent, name: $('accent-now').textContent }));
  await page.$eval('#set-accent-custom', el => { el.value = '#7a3cff'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await settle(page, 200);
  const c = await page.evaluate(() => ({ accent: settings.accent, hex: settings.accentHex, css: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), on: $('accent-custom-tile').classList.contains('active'), name: $('accent-now').textContent }));
  await page.reload();
  const kept = await page.evaluate(() => ({ accent: settings.accent, hex: settings.accentHex }));
  check('X12 a swatch picks its colour; "your own colour" applies any colour and is kept', v.accent === 'violet' && v.name === 'Violet' && c.accent === 'custom' && c.hex === '#7a3cff' && c.css === '#7a3cff' && c.on && /#7a3cff/.test(c.name) && kept.accent === 'custom' && kept.hex === '#7a3cff', JSON.stringify({ v, c, kept }));
  const bad = await page.evaluate(k => { localStorage.setItem(k, JSON.stringify({ accent: 'custom', accentHex: 'url(x)' })); return true; }, await page.evaluate(() => SETTINGS_KEY));
  await page.reload();
  const safe = await page.evaluate(() => ({ accent: settings.accent, hex: settings.accentHex || null }));
  check('X12 a stored colour that is not a colour is refused', bad && safe.accent !== 'custom' && safe.hex === null, JSON.stringify(safe));
  await ctx.close();
}

// ---------- X13 ----------
console.log('\nX13  Memories show files as they look');
{
  const DIR = 'tests/out/fx-extremes-media';
  fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
  const A = 'Ana Lee', B = 'Bo Chen';
  const L = [`[01/03/2025, 09:00:00] ${A}: hello`, `[01/03/2025, 09:01:00] ${B}: hi there`];
  const add = (d, who, f) => L.push(`[${d}/03/2025, 10:00:00] ${who}: \u200e<attached: ${f}>`);
  add('02', A, '00000001-PHOTO-2025-03-02-10-00-00.jpg');
  add('03', B, '00000002-STICKER-2025-03-03-10-00-00.webp');
  add('04', A, '00000003-GIF-2025-03-04-10-00-00.mp4');
  add('05', B, '00000004-VIDEO-2025-03-05-10-00-00.mp4');
  add('06', A, '00000005-AUDIO-2025-03-06-10-00-00.opus');
  for (let i = 0; i < 30; i++) L.push(`[${String(7 + (i % 20)).padStart(2, '0')}/03/2025, 11:${String(i).padStart(2, '0')}:00] ${i % 2 ? A : B}: line ${i}`);
  fs.writeFileSync(`${DIR}/_chat.txt`, L.join('\n') + '\n');
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  for (const f of ['00000001-PHOTO-2025-03-02-10-00-00.jpg', '00000002-STICKER-2025-03-03-10-00-00.webp']) fs.writeFileSync(`${DIR}/${f}`, PNG);
  for (const f of ['00000003-GIF-2025-03-04-10-00-00.mp4', '00000004-VIDEO-2025-03-05-10-00-00.mp4', '00000005-AUDIO-2025-03-06-10-00-00.opus']) fs.writeFileSync(`${DIR}/${f}`, Buffer.alloc(64));
  const { ctx, page } = await newPage({ width: 1280, height: 860 });
  await open(page, DIR);
  await page.evaluate(() => openAnalytics('today'));
  await page.waitForFunction(() => document.querySelectorAll('#an-body .mem-first').length > 3, null, { timeout: 30000 });
  await page.evaluate(() => memHydrate(true));
  await settle(page, 600);
  const r = await page.evaluate(() => {
    const card = k => [...document.querySelectorAll('#an-body .mem-first')].find(c => c.querySelector('.mem-open').textContent === memFirstLabel(k));
    const one = k => { const c = card(k); if (!c) return null; const img = c.querySelector('img'), v = c.querySelector('video'), play = c.querySelector('.mem-play'); return { img: !!img && !!img.getAttribute('src'), sticker: !!(img && img.classList.contains('mem-sticker')), video: !!v && !!v.getAttribute('src'), gif: !!v && v.muted && v.loop && v.autoplay, controls: !!v && v.controls, play: !!play, fileName: /\.(jpg|webp|mp4|opus)/.test(c.textContent) }; };
    return { photo: one('photo'), sticker: one('sticker'), video: one('video'), voice: one('voice') };
  });
  check('X13 the first photo and sticker show their pictures, the first video plays in place (a GIF loops silently), the first voice message has ▶ — no file names', r.photo && r.photo.img && !r.photo.fileName && r.sticker && r.sticker.img && r.sticker.sticker && !r.sticker.fileName && r.video && r.video.video && r.video.gif && !r.video.fileName && r.voice && r.voice.play && !r.voice.fileName, JSON.stringify(r));
  await page.click('#an-body .mem-first video');
  await settle(page, 300);
  const stay = await page.evaluate(() => $('analytics').classList.contains('open'));
  check('X13 a click on the playing video stays in Memories (it is not "go to the message")', stay);
  await ctx.close();
}

// ---------- X9 ----------
check('X9 zero network requests, no page errors', net.length === 0 && errors.length === 0, net.concat(errors).slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
