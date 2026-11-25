#!/usr/bin/env node
/* ============================================================
   test:river — option E steps 2 and 3 (Lai, 2026-11-25).

     R1  the time river: one bar per month that has messages, each where
         the slider's thumb goes for that month, the busiest month tallest
     R2  it follows the reader (the month being read is marked) and a click
         on a bar opens that month
     R3  a ★ per bookmark, where the thumb goes for it; a click opens it
     D1  the chat's name opens This day beside the chat (wide screen): the
         day being read, what was said that day; the name stays readable on
         the header meanwhile (contrast ≥ 4.5, every theme); Esc closes it
     D2  it follows the reading to another day
     D3  "On this day, earlier": the same entries Memories finds, each one
         opens its day; the day's bookmarks with their notes
     D4  "Contact info…" opens Contact info
     D5  a phone: This day covers the screen; Back closes it
     I1  F: immersive — list, header, timeline put away, the chat's name and
         the dock shown; F or Esc brings everything back; F while typing
         in the search box does nothing
     I2  This day open before immersive comes back after it
     K1  Ctrl+K: a date (ISO, 年月, the chat's own d/m/y) goes to that day
     K2  a word: "Search this chat" finds it
     K3  a command by its name opens it ("settings" / 设置)
     K4  another chat by its name opens it (kept text: no file chooser)
     K5  Esc closes the box
     R4  after a jump next to an album (photos grow) and after This day or
         immersive change the chat's width, "where am I" and This day read
         the row really at the top (2026-11-25: they read one 338 messages away)
     Z   zero network requests, no page errors

   Usage: node tests/e2e/river.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { chromium, VIEWER, openViewer, waitForChat, settle, makeChecker } from './harness.mjs';

const { results, check } = makeChecker();
const FX = 'tests/out/fx-river';
if (!fs.existsSync(FX + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', FX, '--messages', '4000', '--media', '60', '--days', '900', '--seed', '91'], { stdio: 'ignore' });
const FX2 = 'tests/out/fx-river-b';
if (!fs.existsSync(FX2 + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', FX2, '--messages', '300', '--media', '2', '--seed', '92', '--format', 'android-zh'], { stdio: 'ignore' });

const { browser, page, net, errors } = await openViewer({ viewport: { width: 1280, height: 860 } });
const open = async dir => { await page.setInputFiles('#in-folder', path.resolve(dir)); await waitForChat(page); await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); }); await settle(page, 500); };
const riverReady = () => page.waitForFunction(() => document.querySelectorAll('#tl-river .tl-bar').length > 0, null, { timeout: 15000 });
// The second chat first, so the list has another chat to switch to (K4).
await open(FX2);
const otherName = await page.evaluate(() => $('contact-name').textContent);
await open(FX);
await riverReady();

// ---------- R1 ----------
console.log('\nR1  the time river');
const r1 = await page.evaluate(() => {
  const model = memModel();
  const bars = [...document.querySelectorAll('#tl-river .tl-bar')];
  const withMsgs = model.months.filter(m => m.said > 0 || m.photos > 0).length;
  const s = state.scrub;
  let worst = 0, inc = true, prev = -1;
  for (const b of bars) {
    const i = +b.dataset.idx, want = (s.times[i] - s.tMin) / s.span * 100, got = parseFloat(b.style.left);
    worst = Math.max(worst, Math.abs(want - got));
    if (got < prev) inc = false;
    prev = got;
  }
  const h = bars.map(b => parseFloat(b.style.getPropertyValue('--h')));
  const busiest = model.months.reduce((a, m) => (m.said > a.said ? m : a), model.months[0]);
  const tallest = bars[h.indexOf(Math.max(...h))];
  const tm = state.messages[+tallest.dataset.idx];
  const d = new Date(parseDateMs(tm.date));
  return { bars: bars.length, months: model.months.length, withMsgs, worst, inc, tallestMonth: [d.getFullYear(), d.getMonth()], busiest: [busiest.y, busiest.mo] };
});
check('R1 one bar per month with messages, at the thumb\'s place for it, left to right', r1.bars >= 12 && r1.bars <= r1.months && r1.worst < 0.01 && r1.inc, JSON.stringify(r1));
check('R1 the busiest month is the tallest bar', JSON.stringify(r1.tallestMonth) === JSON.stringify(r1.busiest), JSON.stringify(r1));

// ---------- R2 ----------
console.log('\nR2  following and opening a month');
const r2 = await page.evaluate(async () => {
  const bars = [...document.querySelectorAll('#tl-river .tl-bar')];
  const pick = bars[Math.floor(bars.length / 3)];
  pick.click();
  await new Promise(r => setTimeout(r, 1200));
  const top = getTopVisibleMsgIdx(), want = +pick.dataset.idx;
  const on = document.querySelector('#tl-river .tl-bar.on');
  const a = new Date(parseDateMs(state.messages[top].date)), b = new Date(parseDateMs(state.messages[want].date));
  return { sameMonth: a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth(), marked: on === pick, current: on && on.getAttribute('aria-current') };
});
check('R2 a click on a bar opens that month, and that bar is marked as the one being read', r2.sameMonth && r2.marked && r2.current === 'date', JSON.stringify(r2));

// ---------- R3 ----------
console.log('\nR3  bookmarks in the river');
const r3 = await page.evaluate(async () => {
  const i = Math.floor(state.messages.length * 0.2);
  const j = state.messages.findIndex((m, k) => k >= i && m.text && !m.isSystem);
  await toggleBookmark(j);
  await new Promise(r => setTimeout(r, 300));
  const mark = document.querySelector(`#tl-river .tl-mark[data-idx="${j}"]`);
  const s = state.scrub, want = (s.times[j] - s.tMin) / s.span * 100;
  await navigateTo(state.messages.length - 1);
  await new Promise(r => setTimeout(r, 500));
  mark.click();
  await new Promise(r => setTimeout(r, 1200));
  const near = Math.abs(getTopVisibleMsgIdx() - j) < 30 || !!document.querySelector(`.msg-row[data-msg-idx="${j}"]`);
  return { mark: !!mark, off: mark ? Math.abs(parseFloat(mark.style.left) - want) : 99, near, j };
});
check('R3 a ★ for the bookmark at its place; a click opens it', r3.mark && r3.off < 0.01 && r3.near, JSON.stringify(r3));

// ---------- D1–D4 ----------
console.log('\nD1–D4  This day');
await page.evaluate(() => navigateTo(Math.floor(state.messages.length * 0.8), { block: 'start' }));
await settle(page, 800);
await page.click('#contact-info');
await settle(page, 600);
const d1 = await page.evaluate(() => {
  const p = $('day-panel'), r = p.getBoundingClientRect();
  const model = memModel(), top = dayReadingIdx(), day = model.msgDay[top];
  let said = 0; for (let i = model.first[day - model.d0]; i < state.messages.length && model.msgDay[i] === day; i++) if (_memSaid(state.messages[i])) said++;
  return { open: p.classList.contains('open'), side: Math.round(innerWidth - r.right) === 0 && r.width >= 300 && r.width < innerWidth / 2, pad: getComputedStyle(document.body).paddingRight, date: $('day-body').querySelector('.day-date').textContent, want: memDayLabel(day, true), sub: $('day-body').querySelector('.day-sub').textContent, said: memNMsgs(said), expanded: $('contact-info').getAttribute('aria-expanded') };
});
check('D1 the name opens This day beside the chat: the day being read and what was said that day', d1.open && d1.side && d1.pad !== '0px' && d1.date === d1.want && d1.sub.startsWith(d1.said) && d1.expanded === 'true', JSON.stringify(d1));
// The name stays readable on the header while This day is open, in every theme
// (2026-11-25: it took the accent ink, dark green on the dark green bar).
const d1c = await page.evaluate(async () => {
  const rgb = s => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bgOf = el => { for (; el; el = el.parentElement) { const c = getComputedStyle(el).backgroundColor; if (rgb(c).length === 3 && !/, 0\)$/.test(c) && c !== 'transparent') return rgb(c); } return [255, 255, 255]; };
  const was = settings.theme, out = {};
  for (const th of ['bright', 'light', 'clean', 'dark']) {
    settings.theme = th; applySettings(settings); await new Promise(r => setTimeout(r, 450));   // past the colour transition
    const n = $('contact-name');
    out[th] = Math.round(ratio(rgb(getComputedStyle(n).color), bgOf(n)) * 10) / 10;
  }
  settings.theme = was; applySettings(settings);
  return out;
});
check('D1 the name stays readable on the header while This day is open (contrast ≥ 4.5, every theme)', Object.values(d1c).every(v => v >= 4.5), JSON.stringify(d1c));
const d2 = await page.evaluate(async () => {
  const before = $('day-body').querySelector('.day-date').textContent;
  await navigateTo(Math.floor(state.messages.length * 0.5), { block: 'start' });
  await new Promise(r => setTimeout(r, 900));
  const model = memModel();
  return { before, after: $('day-body').querySelector('.day-date').textContent, want: memDayLabel(model.msgDay[dayReadingIdx()], true) };
});
check('D2 it follows the reading to another day', d2.after !== d2.before && d2.after === d2.want, JSON.stringify(d2));
const d3 = await page.evaluate(async () => {
  // A day with earlier years and a bookmark with a note on it.
  const model = memModel();
  let target = -1;
  // Not near the end: there the chat cannot scroll the day to the top.
  for (let k = Math.floor(model.D * 0.75); k >= 0 && target < 0; k--) {
    if (model.first[k] < 0) continue;
    const [y, mo, d] = _memYMD(model.d0 + k);
    if (memOnThisDay(model, new Date(y, mo, d)).length) target = model.first[k];
  }
  const day = model.msgDay[target];
  const j = state.messages.findIndex((m, i) => i >= target && model.msgDay[i] === day && m.text && !m.isSystem);
  if (j >= 0 && !(state.chatMeta.bookmarks || {})[j]) await toggleBookmark(j);
  state.chatMeta.bookmarks[j].note = 'a note for this day';
  await dbPut(state.chatMeta);
  await navigateTo(target, { block: 'start' });
  await new Promise(r => setTimeout(r, 900));
  const [y, mo, d] = _memYMD(day);
  const want = memOnThisDay(model, new Date(y, mo, d)).slice(0, 4);
  const dbg = { shown: $('day-body').querySelector('.day-date').textContent, wantLabel: memDayLabel(day, true), readSame: model.msgDay[dayReadingIdx()] === day, j, hasBm: !!(state.chatMeta.bookmarks || {})[j], open: $('day-panel').classList.contains('open') };
  const cards = [...$('day-body').querySelectorAll('.day-sec .day-card:not(.day-bm)')];
  const bm = [...$('day-body').querySelectorAll('.day-bm')].map(c => c.textContent);
  const first = cards[0];
  first.click();
  await new Promise(r => setTimeout(r, 1200));
  const now = model.msgDay[dayReadingIdx()];
  return { want: want.length, cards: cards.length, went: now === want[0].day, bm, dbg };
});
check('D3 "On this day, earlier": the same entries Memories finds; a tap opens that day', d3.cards === d3.want && d3.want > 0 && d3.went, JSON.stringify(d3));
check('D3 the day\'s bookmarks, with their notes', d3.bm.some(t => t.includes('a note for this day')), JSON.stringify(d3.bm));
await page.click('#day-body .day-info-btn');
await settle(page, 400);
check('D4 "Contact info…" opens Contact info', await page.evaluate(() => $('profile-modal').classList.contains('open')));
await page.keyboard.press('Escape'); await settle(page, 200);
await page.keyboard.press('Escape'); await settle(page, 200);
check('D1 Esc closes This day (after the dialog above it)', await page.evaluate(() => !$('day-panel').classList.contains('open') && $('contact-info').getAttribute('aria-expanded') === 'false'));

// ---------- I1–I2 ----------
console.log('\nI1–I2  immersive reading');
await page.evaluate(() => document.activeElement && document.activeElement.blur());
await page.keyboard.press('f');
await settle(page, 400);
const i1 = await page.evaluate(() => {
  const vis = id => getComputedStyle($(id)).display !== 'none';
  const ca = $('chat-area').getBoundingClientRect();
  return { imm: document.body.classList.contains('immersive'), pane: vis('chat-list-pane'), top: vis('topbar'), tl: vis('timeline-bar'), chip: !$('imm-chip').hidden && vis('imm-chip'), dock: !$('imm-dock').hidden && vis('imm-dock'), w: Math.round(ca.width), vw: innerWidth };
});
check('I1 F: list, header and timeline away; the chat\'s name and the dock; the chat takes the width', i1.imm && !i1.pane && !i1.top && !i1.tl && i1.chip && i1.dock && Math.abs(i1.w - i1.vw) <= 20, JSON.stringify(i1));
await page.click('#imm-gallery'); await settle(page, 400);
check('I1 the dock opens the gallery', await page.evaluate(() => $('gallery').classList.contains('open')));
await page.keyboard.press('Escape'); await settle(page, 300);
check('I1 Esc closes the gallery first, immersive stays', await page.evaluate(() => !$('gallery').classList.contains('open') && document.body.classList.contains('immersive')));
await page.keyboard.press('Escape'); await settle(page, 300);
check('I1 then Esc brings everything back', await page.evaluate(() => !document.body.classList.contains('immersive') && getComputedStyle($('topbar')).display !== 'none'));
await page.click('#search-input');
await page.keyboard.type('f');
check('I1 F typed in the search box is just a letter', await page.evaluate(() => !document.body.classList.contains('immersive') && $('search-input').value === 'f'));
await page.evaluate(() => { $('search-input').value = ''; doSearch(''); document.activeElement.blur(); });
await page.click('#contact-info'); await settle(page, 400);
await page.keyboard.press('f'); await settle(page, 300);
const i2a = await page.evaluate(() => ({ imm: document.body.classList.contains('immersive'), day: $('day-panel').classList.contains('open') }));
await page.keyboard.press('f'); await settle(page, 300);
const i2b = await page.evaluate(() => ({ imm: document.body.classList.contains('immersive'), day: $('day-panel').classList.contains('open') }));
check('I2 This day goes away in immersive and comes back after it', i2a.imm && !i2a.day && !i2b.imm && i2b.day, JSON.stringify({ i2a, i2b }));
await page.evaluate(() => closeDayPanel());

// ---------- K1–K5 ----------
console.log('\nK1–K5  Ctrl+K');
const kGo = async text => { await page.keyboard.press('Control+k'); await page.waitForSelector('#cmdk.open'); await page.keyboard.type(text); await page.waitForTimeout(150); const first = await page.evaluate(() => { const o = document.querySelector('#cmdk-list .cmdk-opt.on'); return o ? o.textContent : ''; }); await page.keyboard.press('Enter'); await settle(page, 1000); return first; };
const k1 = [];
for (const [text, y, m, d] of [['2023-03-15', 2023, 3, 15], ['2023年5月', 2023, 5, 1]]) {
  const first = await kGo(text);
  const got = await page.evaluate(() => { const ts = parseDateMs(state.messages[getTopVisibleMsgIdx()].date); const best = findClosestByTs(state.dateOrder, ts); return [new Date(ts).getFullYear(), new Date(ts).getMonth() + 1, new Date(ts).getDate()]; });
  const want = await page.evaluate(([y, m, d]) => { const b = findClosestByTs(state.dateOrder, new Date(y, m - 1, d).getTime()); const t2 = new Date(b.ts); return [t2.getFullYear(), t2.getMonth() + 1, t2.getDate()]; }, [y, m, d]);
  k1.push({ text, first, got, want, ok: JSON.stringify(got) === JSON.stringify(want) });
}
const order = await page.evaluate(() => state.dateFieldOrder);
const dmy = order === 'mdy' ? '3/15/2023' : '15/3/2023';
const k1c = await page.evaluate(q => cmdkDate(q), dmy);
check('K1 a date — ISO, 年月, or the chat\'s own day/month order — goes to that day', k1.every(x => x.ok) && k1c === '2023-03-15', JSON.stringify({ k1, dmy, k1c }));
const word = await page.evaluate(() => { const m = state.messages.find(x => x.text && !x.isSystem && !isEventKind(x) && /^[A-Za-z]{5,}/.test(x.text)); return m.text.match(/^[A-Za-z]{5,}/)[0]; });
await page.keyboard.press('Control+k'); await page.waitForSelector('#cmdk.open'); await page.keyboard.type(word); await page.waitForTimeout(150);
await page.evaluate(() => { const opts = [...document.querySelectorAll('#cmdk-list .cmdk-opt')]; opts[opts.length - 1].click(); });
await settle(page, 1200);
const k2 = await page.evaluate(() => ({ q: $('search-input').value, n: state.matches.length }));
check('K2 a word: "Search this chat" finds it', k2.q === word && k2.n > 0, JSON.stringify({ word, ...k2 }));
await page.evaluate(() => { $('search-input').value = ''; doSearch(''); });
await kGo('settings');
check('K3 a command by its name ("settings") opens it', await page.evaluate(() => $('settings-modal').classList.contains('open')));
await page.keyboard.press('Escape'); await settle(page, 300);
let chooser = false; page.on('filechooser', () => { chooser = true; });
await page.keyboard.press('Control+k'); await page.waitForSelector('#cmdk.open'); await page.keyboard.type(otherName.slice(0, 3)); await page.waitForTimeout(250);
const k4opt = await page.evaluate(n => { const o = [...document.querySelectorAll('#cmdk-list .cmdk-opt')].find(x => x.textContent.includes(n)); if (o) o.click(); return o ? o.textContent : null; }, otherName);
await page.waitForFunction(n => $('contact-name').textContent === n && state.messages.length > 0, otherName, { timeout: 30000 }).catch(() => {});
await settle(page, 400);
check('K4 another chat by its name opens it (its kept text: no file chooser)', !!k4opt && !chooser && await page.evaluate(n => $('contact-name').textContent === n, otherName), JSON.stringify({ otherName, k4opt, chooser }));
await page.keyboard.press('Control+k'); await page.waitForSelector('#cmdk.open');
await page.keyboard.press('Escape'); await settle(page, 200);
check('K5 Esc closes the box', await page.evaluate(() => !$('cmdk').classList.contains('open')));

// ---------- R4 ----------
console.log('\nR4  "where am I" after photos grow and the chat changes width');
{
  // A small chat (all of it drawn at once) with an album near the end — the
  // album's photos decode after the jump and push everything down.
  const at = (y, mo, d, hm, who, body) => `[${d}/${mo}/${y}, ${hm}:00] ${who}: ${body}`;
  const lines = [];
  for (let k = 0; k < 15; k++) for (let d = 1; d <= 27; d += 2) lines.push(at(2025 + Math.floor(k / 12), (k % 12) + 1, d, '10:15', k % 2 ? 'Ann' : 'Bo', 'line ' + k + '-' + d));
  lines.push(at(2026, 3, 28, '18:40', 'Ann', 'the coast'));
  for (let i = 1; i <= 3; i++) lines.push(at(2026, 3, 28, '18:41', 'Ann', `‎<attached: 0000000${i}-PHOTO-2026-03-28-18-41-1${i}.jpg>`));
  lines.push(at(2026, 3, 28, '18:45', 'Bo', 'wow'), at(2026, 3, 29, '09:00', 'Bo', 'morning'));
  const pics = await page.evaluate(() => [1, 2, 3].map(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#e88'; g.fillRect(0, 0, 800, 600); return c.toDataURL('image/png').split(',')[1]; }));
  const { dropFiles } = await import('./harness.mjs');
  await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(lines.join('\n') + '\n') }, ...pics.map((b, i) => ({ name: `0000000${i + 1}-PHOTO-2026-03-28-18-41-1${i + 1}.jpg`, data: Buffer.from(b, 'base64') }))]);
  await waitForChat(page);
  await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
  await settle(page, 500);
  const truth = () => page.evaluate(() => {
    const ca = state.chatArea, r = ca.getBoundingClientRect();
    let idx = -1;
    for (let y = r.top + 60; y < r.bottom && idx < 0; y += 4) for (const x of [r.left + 60, r.left + r.width / 2, r.right - 80]) { const el = document.elementFromPoint(x, y); const row = el && el.closest && el.closest('.msg-row[data-msg-idx]'); if (row) { idx = +row.dataset.msgIdx; break; } }
    const day = i => memModel().msgDay[i];
    return { real: idx, read: dayReadingIdx(), sameDay: day(idx) === day(dayReadingIdx()), strip: $('ps-date').textContent, want: formatDate(state.messages[idx].date) };
  });
  await page.evaluate(async () => { const i = state.messages.findIndex(m => m.text === 'the coast'); await navigateTo(i, { block: 'start' }); });
  await settle(page, 1200);
  const a = await truth();
  await page.click('#contact-info'); await settle(page, 900);
  const b = await truth();
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('f'); await settle(page, 900);
  const c = await truth();
  await page.keyboard.press('f'); await settle(page, 600);
  await page.evaluate(() => closeDayPanel());
  const ok = x => x.real >= 0 && x.sameDay && x.strip === x.want;
  check('R4 after a jump next to an album, "where am I" and This day read the row really at the top', ok(a), JSON.stringify(a));
  check('R4 …still after This day narrows the chat, and after immersive widens it', ok(b) && ok(c), JSON.stringify({ b, c }));
}

// ---------- D5 (phone) ----------
console.log('\nD5  a phone');
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(String(e.message || e)));
  await p.route('**/*', r => { const u = r.request().url(); if (/^(file|blob|data):/.test(u)) return r.continue(); net.push(u); return r.abort(); });
  await p.goto(pathToFileURL(VIEWER).href);
  await p.setInputFiles('#in-folder', path.resolve(FX));
  await waitForChat(p);
  await p.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
  await settle(p, 500);
  await p.tap('#contact-info');
  await settle(p, 500);
  const a = await p.evaluate(() => { const r = $('day-panel').getBoundingClientRect(); return { open: $('day-panel').classList.contains('open'), full: Math.round(r.width) === innerWidth && Math.round(r.height) >= innerHeight - 1 }; });
  await p.evaluate(() => history.back());
  await p.waitForTimeout(600);
  const b = await p.evaluate(() => ({ open: $('day-panel').classList.contains('open'), chat: document.body.classList.contains('chat-open') }));
  check('D5 a phone: This day covers the screen; Back closes it and the chat stays', a.open && a.full && !b.open && b.chat, JSON.stringify({ a, b }));
  await ctx.close();
}

// ---------- Z ----------
console.log('\nZ  privacy and errors');
check('Z zero network requests', net.length === 0, net.slice(0, 3).join(', '));
check('Z no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
