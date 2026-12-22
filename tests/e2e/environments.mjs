#!/usr/bin/env node
/* ============================================================
   test:env — the hostile environment (2026-12-16, stress agent S3).

   Lai: "stress testing要想出各种千奇百怪的agents来stress test". The same
   synthetic Chinese + English chat is opened under strange conditions, and
   the chat plus every Memories page must still work — or say plainly what it
   cannot do. Nothing here is a real chat (CLAUDE.md rule 4).

     E1  time zones across the date line and DST switches (Kiritimati +14,
         Pago Pago −11, Kathmandu +5:45, St John's −3:30, London, New York,
         Santiago — whose midnight does not exist on a spring day — and Apia,
         which skipped 30 Dec 2011): every planted message keeps the date it
         was typed on; firsts, On this day, a year's total, the calendar agree
     E2  the clock: 29 Feb, New Year's Eve → midnight, a DST night, a day
         before the chat began, 30 years later
     E3  browser locales en-US, en-GB, zh-CN, zh-TW, zh-HK, ja-JP, ar-EG,
         de-DE with the interface in English and in Chinese: numbers and
         dates in the interface's language, never Arabic-Indic digits or
         German month names inside an English or Chinese sentence
     E4  reduced motion, forced colours, dark, 200 % zoom, a 320 px phone,
         a 3840 px screen: every page opens, nothing wider than the screen
     E5  missing features: no Worker, a Worker that never answers, no
         Intl.Segmenter, no DecompressionStream, no IndexedDB, IndexedDB
         full, localStorage blocked / full, no requestIdleCallback, no
         OffscreenCanvas, no CSS Highlight API — Memories still builds
     E6  6× slower CPU
     E7  two tabs on the same chat; a reload while Memories is building
     every page: no page error, no network request, no hang, no "NaN",
     "Invalid Date", "undefined" or {placeholder} on screen

   Usage: node tests/e2e/environments.mjs   (exit 1 on any failure)
   ============================================================ */
import { chromium, VIEWER, dropFiles, waitForChat, settle, makeChecker } from './harness.mjs';
import { pathToFileURL } from 'node:url';

const { results, check } = makeChecker();
const T0 = Date.now();

/* ---------------------------------------------------------------- the chat */
let seed = 20261216;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const M = 'Mei Lin', S = 'Sam Ong';
const POOL = ['早安', 'good morning', '红糖姜茶 好喝', 'coffee later?', '晚安 sweet dreams', 'see you soon', '今天好累',
  'I miss you', '你吃饭了吗', 'lunch at 12?', '哈哈哈', 'ok', '明天见', 'traffic jam again', '晚安', 'coffee is ready'];
const lines = [];            // { y, mo, d, h, mi, s, who, text }
const add = (y, mo, d, h, mi, s, who, text) => lines.push({ y, mo, d, h, mi, s, who, text });
/* Planted: unique texts with the date they were typed on (wall clock). */
const PLANTED = [
  [2011, 12, 29, 23, 59, 40, M, 'hello 你好 this is our very first message'],
  [2011, 12, 30, 12, 0, 0, S, 'samoa skipped day 跳过的一天'],                 // no such day in Pacific/Apia
  [2011, 12, 31, 8, 0, 0, M, 'new year eve morning 除夕早上'],
  [2019, 3, 11, 0, 0, 20, S, 'just after midnight 刚过午夜'],
  [2020, 2, 29, 12, 0, 0, M, 'leap day lunch 闰日午餐'],
  [2023, 12, 31, 23, 59, 59, M, 'last second of the year 倒数'],
  [2024, 1, 1, 0, 0, 1, S, 'happy new year 新年快乐'],
  [2024, 2, 29, 0, 0, 5, S, 'leap day again 闰年快乐'],
  [2024, 3, 10, 2, 30, 0, M, 'spring forward gap 纽约'],                     // no 02:30 in New York / St John's
  [2024, 3, 31, 1, 30, 0, S, 'london gap 伦敦'],                              // no 01:30 in London
  [2024, 9, 8, 0, 30, 0, M, 'santiago midnight gap 智利'],                    // no 00:30 in Santiago
  [2024, 11, 3, 1, 30, 0, S, 'fall back twice 重复的一小时'],                 // 01:30 twice in New York
];
for (const p of PLANTED) add(...p);
for (let t = Date.UTC(2019, 2, 10); t <= Date.UTC(2026, 1, 27); t += 86400000) {
  const d = new Date(t), n = 1 + Math.floor(rnd() * 2);
  for (let k = 0; k < n; k++) add(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 9 + k * 5, Math.floor(rnd() * 59), 0, rnd() < 0.5 ? M : S, POOL[Math.floor(rnd() * POOL.length)]);
}
lines.sort((a, b) => Date.UTC(a.y, a.mo - 1, a.d, a.h, a.mi, a.s) - Date.UTC(b.y, b.mo - 1, b.d, b.h, b.mi, b.s));
const pad = n => String(n).padStart(2, '0');
const iso = x => `${x.y}-${pad(x.mo)}-${pad(x.d)}`;
const CHAT = lines.map(x => `[${x.d}/${x.mo}/${x.y}, ${pad(x.h)}:${pad(x.mi)}:${pad(x.s)}] ${x.who}: ${x.text}`).join('\n') + '\n';
const PER_YEAR = {};
for (const x of lines) PER_YEAR[x.y] = (PER_YEAR[x.y] || 0) + 1;
const chatFiles = () => [{ name: '_chat.txt', data: Buffer.from(CHAT) }];

/* Wall-clock time in a zone → the instant (so a faked clock reads that time there). */
function tzOffset(tz, ms) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ms;
}
const wall = (tz, y, mo, d, h = 10, mi = 0, s = 0) => {
  const w = Date.UTC(y, mo - 1, d, h, mi, s);
  let t = w - tzOffset(tz, w);
  return w - tzOffset(tz, t);
};

/* ---------------------------------------------------------------- sessions */
const browser = await chromium.launch();
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;   // e.g. --only E3
const run = id => !ONLY || ONLY.split(',').includes(id);

async function session(o = {}) {
  const ctx = await browser.newContext({
    timezoneId: o.tz || 'Asia/Singapore', locale: o.locale || 'en-US',
    viewport: o.viewport || { width: 1280, height: 860 }, isMobile: !!o.isMobile, hasTouch: !!o.hasTouch,
    deviceScaleFactor: o.dsf || 1, colorScheme: o.colorScheme || 'light',
    reducedMotion: o.reducedMotion || 'no-preference', forcedColors: o.forcedColors || 'none',
  });
  if (o.lang) await ctx.addInitScript(l => { try { localStorage.setItem('wa-viewer-lang', l); } catch (_) { /* blocked */ } }, o.lang);
  for (const f of o.init || []) await ctx.addInitScript(f);
  const net = [], errors = [];
  await ctx.route('**/*', r => {
    const u = r.request().url();
    if (/^(file|blob|data):/.test(u)) return r.continue();
    net.push(u); return r.abort();
  });
  const page = await ctx.newPage();
  const watch = pg => {
    pg.on('pageerror', e => errors.push(String(e && e.message || e)));
    pg.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  };
  watch(page);
  await page.goto(pathToFileURL(VIEWER).href);
  if (o.now) await page.clock.setSystemTime(o.now);
  if (o.cpu) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: o.cpu }); }
  if (o.drop !== false) { await dropFiles(page, chatFiles()); await waitForChat(page, { timeout: o.timeout || 90000 }); await settle(page, 150); }
  return { ctx, page, net, errors, watch };
}

/* Open one Memories page and wait until it is drawn (never a "reading …%" left). */
async function memOpen(page, p, timeout = 60000) {
  await page.evaluate(p => openAnalytics(p), p);
  await page.waitForFunction(p => {
    const b = document.getElementById('an-body');
    return b && b.dataset.page === p && !document.getElementById('mem-progress') && !b.querySelector('.an-loading');
  }, p, { timeout });
  await settle(page, 120);
  return page.evaluate(() => (document.getElementById('mem-nav') ? document.getElementById('mem-nav').innerText + '\n' : '') + document.getElementById('an-body').innerText);
}
/* Every Memories page + Year in review; returns { texts, hung, overflow }. */
async function walk(page, { timeout = 60000, pages = null } = {}) {
  const texts = {}, hung = [], overflow = [];
  const list = (await page.evaluate(() => memPages())).filter(p => !pages || pages.includes(p));   // People only in a group
  for (const p of list) {
    try { texts[p] = await memOpen(page, p, timeout); } catch (e) { hung.push(p); continue; }
    const ov = await page.evaluate(() => { const b = document.getElementById('an-body'); return b.scrollWidth - b.clientWidth; });
    if (ov > 2) overflow.push(`${p} +${ov}px`);
  }
  try {
    await page.evaluate(() => { closeAnalytics(); yrOpenLatest(); });
    await page.waitForFunction(() => { const c = document.getElementById('yr-card'); return c && c.innerText.trim().length > 0; }, null, { timeout });
    await settle(page, 150);
    texts.year = await page.evaluate(() => document.getElementById('yr-card').closest('[role="dialog"], .yr, #yr') ? document.getElementById('yr-card').closest('[role="dialog"], .yr, #yr').innerText : document.getElementById('yr-card').innerText);
    await page.evaluate(() => { try { yrClose(); } catch (_) { /* closed */ } closeAnalytics(); });
  } catch (_) { hung.push('year'); }
  return { texts, hung, overflow };
}
const BAD_TEXT = /NaN|Invalid Date|\bundefined\b|\[object |\{[a-z][a-zA-Z]*\}|Infinity/;
const badText = texts => Object.entries(texts).map(([p, s]) => { const m = s.match(BAD_TEXT); return m ? `${p}: …${s.slice(Math.max(0, m.index - 30), m.index + 30).replace(/\s+/g, ' ')}…` : null; }).filter(Boolean);
const AR_DIGITS = /[٠-٩۰-۹]/;
const DE_WORDS = /\b(Januar|Februar|März|Mai|Juni|Juli|Oktober|Dezember|Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag)\b/;

/* What the engine and the model say about dates, read in the page. */
const dateFacts = (page, nowWall) => page.evaluate(({ planted, nowWall }) => {
  const m = memModel();
  const byText = new Map(state.messages.map((x, i) => [x.text, i]));
  const wrong = [];
  for (const [y, mo, d, , , , , text] of planted) {
    const i = byText.get(text);
    const want = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const got = i == null ? 'missing' : _memIso(m.msgDay[i]);
    if (got !== want) wrong.push(`${text.slice(0, 18)}: ${got} ≠ ${want}`);
    if (i != null && m.said[_memDayNo(y, mo - 1, d) - m.d0] < 1) wrong.push(`${text.slice(0, 18)}: calendar empty`);
  }
  const first = m.firsts.find(f => f.key === 'message');
  const years = {};
  for (const y of [2011, 2019, 2020, 2024, 2026]) { const yd = memYearData(y); years[y] = yd ? yd.total : 0; }
  const today = new Date();
  const otd = memOnThisDay(m, today).map(x => ({ day: _memIso(x.day), ago: x.ago, off: x.offset }));
  return { wrong, first: first ? _memIso(m.msgDay[first.idx]) : null, years, otd, todayLocal: `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()} ${today.getHours()}:${String(today.getMinutes()).padStart(2, '0')}`, nowWall };
}, { planted: PLANTED, nowWall });

const finish = async (s, label, { allowErr = null } = {}) => {
  const errs = allowErr ? s.errors.filter(e => !allowErr.test(e)) : s.errors;
  check(`${label}: no page error, no network request`, !errs.length && !s.net.length, JSON.stringify({ errs: errs.slice(0, 3), net: s.net.slice(0, 2) }));
  await s.ctx.close();
};

/* ---------------------------------------------------------------- E1 */
if (run('E1')) {
console.log('\nE1  time zones: every message keeps the day it was typed on');
const ZONES = ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kathmandu', 'America/St_Johns', 'Europe/London', 'America/New_York', 'America/Santiago', 'Pacific/Apia'];
for (const tz of ZONES) {
  const s = await session({ tz, now: wall(tz, 2026, 3, 10, 10) });
  const f = await dateFacts(s.page, '2026-3-10 10:00');
  const yearsOk = f.years[2019] === PER_YEAR[2019] && f.years[2020] === PER_YEAR[2020] && f.years[2024] === PER_YEAR[2024] && f.years[2011] === PER_YEAR[2011];
  const otdOk = f.otd.length >= 3 && f.otd[0].day === '2025-03-10' && f.otd.every(x => x.day.slice(5, 7) === '03' && Math.abs(+x.day.slice(8) - 10) <= 3 && +x.day.slice(0, 4) === 2026 - x.ago);
  check(`E1 ${tz}: planted dates, first message, year totals, On this day`, !f.wrong.length && f.first === '2011-12-29' && yearsOk && otdOk && f.todayLocal === f.nowWall,
    JSON.stringify({ wrong: f.wrong, first: f.first, years: f.years, want: { 2011: PER_YEAR[2011], 2019: PER_YEAR[2019], 2020: PER_YEAR[2020], 2024: PER_YEAR[2024] }, otd: f.otd.slice(0, 3), today: f.todayLocal }));
  if (tz === 'Pacific/Kiritimati' || tz === 'America/Santiago') {
    const w = await walk(s.page);
    check(`E1 ${tz}: every Memories page and Year in review drawn, nothing broken on screen`, !w.hung.length && !badText(w.texts).length, JSON.stringify({ hung: w.hung, bad: badText(w.texts) }));
  }
  await finish(s, `E1 ${tz}`);
}
}

/* ---------------------------------------------------------------- E2 */
if (run('E2')) {
console.log('\nE2  the clock');
{
  const tz = 'Asia/Singapore';
  // 29 Feb in a leap year: On this day reads 29 Feb in leap years and 28 Feb in others.
  let s = await session({ tz, now: wall(tz, 2028, 2, 29, 9) });
  let f = await dateFacts(s.page, '2028-2-29 9:00');
  const y24 = f.otd.find(x => x.day.startsWith('2024')), y25 = f.otd.find(x => x.day.startsWith('2025'));
  check('E2 29 Feb: 2024 shows 29 Feb, 2025 shows 28 Feb', y24 && y24.day === '2024-02-29' && y24.off === 0 && y25 && y25.day === '2025-02-28' && y25.off === 0, JSON.stringify(f.otd));
  let w = await walk(s.page);
  check('E2 29 Feb: every page drawn, nothing broken on screen', !w.hung.length && !badText(w.texts).length, JSON.stringify({ hung: w.hung, bad: badText(w.texts) }));
  await finish(s, 'E2 29 Feb');

  // New Year's Eve 23:59:59, then midnight passes with Memories open.
  s = await session({ tz, now: wall(tz, 2025, 12, 31, 23, 59, 50) });
  const a = await memOpen(s.page, 'today');
  await s.page.evaluate(() => closeAnalytics());
  await s.page.clock.setSystemTime(wall(tz, 2026, 1, 1, 0, 0, 30));
  const b = await memOpen(s.page, 'today');
  const otdB = await s.page.evaluate(() => memOnThisDay(memModel(), new Date()).map(x => _memIso(x.day)));
  check('E2 midnight on New Year\'s Eve: reopening Today reads 1 January (On this day moves to 1 Jan)', /Dec(ember)? 31/.test(a) && /Jan(uary)? 1\b/.test(b) && otdB[0] === '2025-01-01',
    JSON.stringify({ before: a.slice(0, 120).replace(/\s+/g, ' '), after: b.slice(0, 120).replace(/\s+/g, ' '), otdB: otdB.slice(0, 2) }));
  await finish(s, 'E2 New Year');

  // A DST night (02:30 does not exist in New York on 8 Mar 2026).
  s = await session({ tz: 'America/New_York', now: wall('America/New_York', 2026, 3, 8, 3, 30) });
  f = await dateFacts(s.page, '2026-3-8 3:30');
  check('E2 a DST night in New York: today is 8 March, On this day 2025-03-08', f.todayLocal === f.nowWall && f.otd[0] && f.otd[0].day === '2025-03-08' && !f.wrong.length, JSON.stringify({ today: f.todayLocal, otd: f.otd.slice(0, 2), wrong: f.wrong }));
  await finish(s, 'E2 DST night');

  // Before the chat began, and 30 years later.
  for (const [label, when] of [['before the first message (2010)', wall(tz, 2010, 6, 1, 10)], ['30 years later (2056)', wall(tz, 2056, 3, 10, 10)]]) {
    s = await session({ tz, now: when });
    f = await dateFacts(s.page, '');
    w = await walk(s.page);
    const neg = Object.entries(w.texts).filter(([, t]) => /-\d+ (years?|days?|months?)|in -\d|−\d+ ?年|-\d+ ?年前/.test(t)).map(([p]) => p);
    check(`E2 ${label}: every page drawn, no negative "years ago", nothing broken on screen`, !w.hung.length && !badText(w.texts).length && !neg.length && f.otd.every(x => x.ago > 0),
      JSON.stringify({ hung: w.hung, bad: badText(w.texts), neg, otd: f.otd.slice(0, 2) }));
    await finish(s, `E2 ${label}`);
  }
}
}

/* ---------------------------------------------------------------- E3 */
if (run('E3')) {
console.log('\nE3  browser locales × interface language');
for (const locale of ['en-US', 'en-GB', 'zh-CN', 'zh-TW', 'zh-HK', 'ja-JP', 'ar-EG', 'de-DE']) {
  const s = await session({ locale, now: wall('Asia/Singapore', 2026, 3, 10, 10) });
  const out = [];
  for (const lang of ['en', 'zh']) {
    await s.page.evaluate(l => { closeAnalytics(); setLanguage(l); }, lang);
    const w = await walk(s.page, { pages: ['today', 'story', 'days', 'numbers'] });
    const all = Object.values(w.texts).join('\n');
    const total = await s.page.evaluate(() => state.messages.length);
    const want = total.toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US');
    const numbers = await memOpen(s.page, 'numbers');
    out.push({ lang, hung: w.hung, bad: badText(w.texts), ar: AR_DIGITS.test(all), de: lang === 'en' && DE_WORDS.test(all), total: numbers.includes(want) ? 'ok' : `no "${want}"` });
  }
  check(`E3 ${locale}: both interfaces drawn; numbers and dates in the interface's language`,
    out.every(o => !o.hung.length && !o.bad.length && !o.ar && !o.de && o.total === 'ok'), JSON.stringify(out));
  await finish(s, `E3 ${locale}`);
}
}

/* ---------------------------------------------------------------- E4 */
if (run('E4')) {
console.log('\nE4  how the screen is set up');
for (const [label, o] of [
  ['reduced motion + dark', { reducedMotion: 'reduce', colorScheme: 'dark' }],
  ['forced colours', { forcedColors: 'active' }],
  ['200 % zoom (640 px at 2×)', { viewport: { width: 640, height: 430 }, dsf: 2 }],
  ['a 320 px phone', { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, dsf: 2 }],
  ['a 3840 px screen', { viewport: { width: 3840, height: 2160 } }],
]) {
  const s = await session({ ...o, now: wall('Asia/Singapore', 2026, 3, 10, 10) });
  const w = await walk(s.page);
  check(`E4 ${label}: every page drawn, nothing wider than the screen, nothing broken`, !w.hung.length && !w.overflow.length && !badText(w.texts).length, JSON.stringify({ hung: w.hung, overflow: w.overflow, bad: badText(w.texts) }));
  await finish(s, `E4 ${label}`);
}
}

/* ---------------------------------------------------------------- E5 */
if (run('E5')) {
console.log('\nE5  missing browser features');
const STUBS = {
  'no Worker': () => { window.Worker = function () { throw new Error('Worker blocked'); }; },
  'a Worker that never answers': () => {
    window.Worker = class { constructor() {} postMessage() {} terminate() {} addEventListener() {} removeEventListener() {} };
  },
  'no Intl.Segmenter': () => { try { delete Intl.Segmenter; } catch (_) { /* */ } Intl.Segmenter = undefined; },
  'no DecompressionStream': () => { delete window.DecompressionStream; },
  'no IndexedDB': () => { Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true }); },
  'IndexedDB full': () => {
    const q = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); };
    IDBObjectStore.prototype.put = q; IDBObjectStore.prototype.add = q;
  },
  'localStorage blocked': () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('The operation is insecure.', 'SecurityError'); }, configurable: true }); },
  'localStorage full': () => { Storage.prototype.setItem = function () { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }; },
  'no requestIdleCallback': () => { delete window.requestIdleCallback; delete window.cancelIdleCallback; },
  'no OffscreenCanvas': () => { delete window.OffscreenCanvas; },
  'no CSS Highlight API': () => { try { delete CSS.highlights; } catch (_) { /* */ } delete window.Highlight; },
};
for (const [label, stub] of Object.entries(STUBS)) {
  const s = await session({ init: [stub], now: wall('Asia/Singapore', 2026, 3, 10, 10) });
  const w = await walk(s.page, { timeout: 45000 });
  const words = await s.page.evaluate(async () => {
    const v = await Promise.race([memCore(), new Promise(r => setTimeout(() => r(null), 30000))]);
    return v ? v.words({ k: 15 }).map(x => x.head) : null;
  });
  // The planted chat's most-said words: 晚安 and coffee, in any order; "ok" may be there; never "the" / "is".
  const sensible = words && words.includes('晚安') && words.includes('coffee') && !words.includes('is');
  let search = 'skipped';
  if (label === 'no CSS Highlight API') {
    await s.page.evaluate(() => { const i = document.getElementById('search-input'); i.value = '晚安'; doSearch('晚安'); });
    await settle(s.page, 400);
    search = await s.page.evaluate(() => document.querySelectorAll('#chat-area .msg-row').length > 0 ? 'ok' : 'blank');
  }
  check(`E5 ${label}: every page drawn, the most-said words sensible, nothing broken on screen`,
    !w.hung.length && !badText(w.texts).length && sensible && search !== 'blank', JSON.stringify({ hung: w.hung, bad: badText(w.texts), words, search }));
  await finish(s, `E5 ${label}`, { allowErr: /MemCore: no dictionary|quota|QuotaExceeded|insecure|SecurityError/i });
}
}

/* ---------------------------------------------------------------- E6 */
if (run('E6')) {
console.log('\nE6  a 6× slower CPU');
{
  const t = Date.now();
  const s = await session({ cpu: 6, now: wall('Asia/Singapore', 2026, 3, 10, 10), timeout: 150000 });
  const w = await walk(s.page, { timeout: 120000 });
  check('E6 6× CPU: the chat and every Memories page arrive (≤ 4 min)', !w.hung.length && !badText(w.texts).length && Date.now() - t < 240000, JSON.stringify({ hung: w.hung, ms: Date.now() - t }));
  await finish(s, 'E6');
}
}

/* ---------------------------------------------------------------- E7 */
if (run('E7')) {
console.log('\nE7  two tabs; a reload while Memories is building');
{
  const s = await session({ now: wall('Asia/Singapore', 2026, 3, 10, 10) });
  const p2 = await s.ctx.newPage(); s.watch(p2);
  await p2.goto(pathToFileURL(VIEWER).href);
  await dropFiles(p2, chatFiles()); await waitForChat(p2, { timeout: 90000 });
  // Each tab keeps a bookmark of its own; after both reload, both are there.
  await s.page.evaluate(() => toggleBookmark(50));
  await p2.evaluate(() => toggleBookmark(60));
  await settle(s.page, 300); await settle(p2, 300);
  await s.page.reload();
  await dropFiles(s.page, chatFiles()); await waitForChat(s.page, { timeout: 90000 });
  const kept = await s.page.evaluate(() => [50, 60].map(i => !!(state.chatMeta && state.chatMeta.bookmarks && state.chatMeta.bookmarks[i])));
  // Known limit (open question for Lai, refine/s3/REPORT.md): each tab saves the chat's whole record, so
  // the tab that saves last wins and a bookmark made in the other tab is lost. Checked here: both tabs keep
  // working and the last save is read back whole. Turn this into "both kept" if the tabs learn to merge.
  check('E7 two tabs on one chat: both keep working; the last save is read back whole (known: the other tab\'s bookmark is not merged)', kept[1] === true, JSON.stringify({ kept }));
  // Reload while the engine is reading; reopen; Memories builds in full and the kept counts are whole.
  await s.page.evaluate(() => openAnalytics('words'));
  await s.page.waitForTimeout(150);
  await s.page.reload();
  await dropFiles(s.page, chatFiles()); await waitForChat(s.page, { timeout: 90000 });
  const w = await walk(s.page);
  const store = await s.page.evaluate(async () => {
    const all = (await dbGetAll()).filter(r => r && r.chatId === state.chatId);
    return { records: all.length, bm60: !!(state.chatMeta && state.chatMeta.bookmarks && state.chatMeta.bookmarks[60]), msgs: state.messages.length };
  });
  check('E7 a reload in the middle of building Memories: reopened, every page drawn; one record for the chat, its bookmark still there',
    !w.hung.length && !badText(w.texts).length && store.records === 1 && store.bm60 && store.msgs === lines.length, JSON.stringify({ hung: w.hung, bad: badText(w.texts), store, want: lines.length }));
  await p2.close();
  await finish(s, 'E7');
}
}

await browser.close();
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed  (${Math.round((Date.now() - T0) / 1000)} s)`);
process.exit(failed.length ? 1 : 0);
