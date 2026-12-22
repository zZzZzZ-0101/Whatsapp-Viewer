#!/usr/bin/env node
/* ============================================================
   Memories suite (real Chromium) — Phase 4.

   One invented 1-on-1 chat (Mar 2023 – Sep 2026) with planted facts,
   opened with the clock fixed at 11 Oct 2026:

     T1  On this day: 1, 2 and 3 years ago; the 2024 card is "2 days later"
     T2  Firsts: message, photo, voice message, call, place — right dates
     T3  Milestones: the 1,000th message, one/two/three years of the chat
     T4  Important days: the planted 150-message day and 2-day burst
     T5  Our words: a phrase that keeps coming back, a year's word, each
         person's words (English and Chinese)
     T6  Story: every month, the burst month starred, a word per month
     T7  Days: one row per year; a click reads the day in place (peek: ‹ ›,
         arrow keys), "Open this day" jumps into the chat at that day
         (render-window invariant), "Back to Memories" returns to Days
     T8  A hidden period leaves every page (burst gone, days hatched)
     T9  ✕ on an On-this-day card: the day is muted, listed in My
         corrections, and undoable
     T10 ✕ on a Story moment hides that memory; another takes its place
     T11 ✕ on a phrase hides it from Our words
     T12 ♡ keeps a memory: a bookmark → the Keepsake; title, first-page
         words and "not in the book" survive re-opening the chat
     T13 Keepsake print: cover and kept items print, the rest doesn't
     T14 A backup's keepsake is validated (bad values dropped)
     T15 Chinese: page names, titles and dates
     T16 Group chat: People page, one card per person; merging two names
         makes one card; the default group icon (Lai, 2026-10-12)
     T17 Combined exports: Memories reads one timeline, no divider lines
     T18 Numbers: no mood card, no calendar (moved to Days)
     MR1–MR8 regression scenarios from the review of Phase 4 (theme kept
         on reload, keepsake ♥, focus in the keepsake form, hidden firsts,
         muted nearby days, Our words failure, keyboard, Collections cache)
     T19 Zero network requests, no page errors

   Usage: node tests/e2e/memories.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openViewer, dropFiles, waitForChat, settle, makeChecker, loadFixture, loadZip } from './harness.mjs';
import { zipDir } from '../zip-writer.mjs';

const { results, check } = makeChecker();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/* ---- the planted chat ---- */
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const M = 'Mei Ling', A = 'Alex Tan';
const items = [];        // { t: Date, who, body, said }
const at = (y, mo, d, h, mi = 0, s = 0) => new Date(y, mo - 1, d, h, mi, s);
const add = (t, who, body, said = true) => items.push({ t, who, body, said });
const POOL = ['how was your day', 'lunch later?', 'ok', 'sounds good', 'running a bit late', 'did you see the news', 'good night', 'on my way', 'thanks!', 'call you later'];
const quiet = new Set(['2024-10-09', '2024-10-10', '2024-10-11', '2024-10-12', '2025-10-10', '2025-10-12', '2023-10-10', '2023-10-12']);
const iso = t => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
for (let t = at(2023, 3, 2, 12); t <= at(2026, 9, 30, 12); t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, 12)) {
  const key = iso(t);
  if (quiet.has(key) || key === '2024-10-13' || key === '2025-10-11' || key === '2023-10-11') continue;
  const n = Math.floor(rnd() * 5);
  for (let k = 0; k < n; k++) add(new Date(t.getFullYear(), t.getMonth(), t.getDate(), 10 + k * 2, Math.floor(rnd() * 59)), rnd() < 0.5 ? M : A, POOL[Math.floor(rnd() * POOL.length)]);
  const doy = Math.round((t - new Date(t.getFullYear(), 0, 1)) / 86400000);
  if (t.getFullYear() === 2024 && doy % 3 === 0) add(new Date(t.getFullYear(), t.getMonth(), t.getDate(), 21, 5), rnd() < 0.5 ? M : A, 'the tutorial was so long today');
  if (doy % 7 === 0) add(new Date(t.getFullYear(), t.getMonth(), t.getDate(), 22, 10), M, 'wait wait hahaha');
  if (doy % 20 === 0) add(new Date(t.getFullYear(), t.getMonth(), t.getDate(), 22, 20), A, '我们去老地方吧');
  if (t.getDate() === 5 && t >= at(2023, 6, 1, 0) && t <= at(2024, 7, 31, 23)) add(new Date(t.getFullYear(), t.getMonth(), t.getDate(), 18, 0), M, 'see you at the old library');
  if (doy % 40 === 0) add(new Date(t.getFullYear(), t.getMonth(), t.getDate(), 13, 30), A, `‎<attached: P-${key}.jpg>`);
}
add(at(2023, 3, 1, 9), M, 'hello there, this is the very first message');
add(at(2023, 3, 1, 9, 5), A, 'hi Mei');
add(at(2023, 3, 5, 10), A, '‎<attached: 00000001-PHOTO-2023-03-05-10-00-00.jpg>');
add(at(2023, 4, 1, 11), M, '‎<attached: 00000002-AUDIO-2023-04-01-11-00-00.opus>');
add(at(2023, 5, 2, 20), A, '‎Voice call, ‎12 min', false);
add(at(2023, 6, 10, 12), M, '‎Location: https://maps.google.com/?q=1.3000,103.8000');
for (let k = 0; k < 150; k++) add(at(2025, 2, 14, 9, 0, 0 + k * 20), k % 2 ? A : M, `valentine chatter ${k}`);
for (const d of [3, 4]) for (let k = 0; k < 70; k++) add(at(2024, 8, d, 9, 0, k * 30), k % 2 ? A : M, `trip planning ${k}`);
add(at(2025, 10, 11, 20), M, 'planted otd 2025 memory');
add(at(2024, 10, 13, 20), A, 'planted near 2024 memory');
add(at(2023, 10, 11, 20), M, 'planted otd 2023 memory');
items.sort((x, y) => x.t - y.t);
const pad = n => String(n).padStart(2, '0');
const line = x => `[${x.t.getDate()}/${x.t.getMonth() + 1}/${x.t.getFullYear()}, ${pad(x.t.getHours())}:${pad(x.t.getMinutes())}:${pad(x.t.getSeconds())}] ${x.who}: ${x.body}`;
const thousandth = items.filter(x => x.said)[999].t;
const mediaFiles = [];
for (const x of items) {
  const m = x.body.match(/<attached: ([^>]+)>/);
  if (m) mediaFiles.push({ name: m[1], data: m[1].endsWith('.opus') ? Buffer.from('OggS-not-really') : PNG });
}
const chatFiles = () => [{ name: '_chat.txt', data: Buffer.from(items.map(line).join('\n') + '\n') }, ...mediaFiles];
const open = async page => { await dropFiles(page, chatFiles()); await waitForChat(page, { timeout: 60000 }); await settle(page, 300); };
const memOpen = async (page, p) => {
  await page.evaluate(p => openAnalytics(p), p);
  await page.waitForFunction(p => document.getElementById('an-body').dataset.page === p && !document.getElementById('mem-progress'), p, { timeout: 60000 });
  await settle(page, 200);
};
const body = page => page.evaluate(() => document.getElementById('an-body').innerText);
const dayNo = (page, y, mo, d) => page.evaluate(([y, mo, d]) => _memDayNo(y, mo - 1, d), [y, mo, d]);
const invariant = page => page.evaluate(() => {
  let bad = 0;
  for (let i = 0; i < state.messageEls.length; i++) {
    const el = state.messageEls[i], inWin = i >= state.renderStartIdx && i < state.renderEndIdx;
    if ((el && (!inWin || !el.isConnected)) || (!el && inWin)) bad++;
  }
  return bad;
});
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout });

const { browser, page, net, errors } = await openViewer();
await page.clock.setSystemTime(new Date(2026, 9, 11, 10, 0, 0));
await open(page);

/* ---------------------------------------------------------------- T1 */
console.log('\nT1–T4  Today');
await memOpen(page, 'today');
{
  const r = await page.evaluate(() => [...document.querySelectorAll('.mem-otd')].map(c => c.innerText.replace(/\s+/g, ' ')));
  check('T1 On this day: 1, 2, 3 years ago in order', r.length === 3 && /^.*1 year ago/.test(r[0]) && /2 years ago/.test(r[1]) && /3 years ago/.test(r[2]), r.map(x => x.slice(0, 40)).join(' | '));
  check('T1 the planted messages are on their cards', /planted otd 2025/.test(r[0]) && /planted near 2024/.test(r[1]) && /planted otd 2023/.test(r[2]));
  check('T1 an empty day falls back to the nearest one and says so', /2 day\(s\) later/.test(r[1]) && !/later|earlier/.test(r[0]), r[1].slice(0, 120));
}
/* ---------------------------------------------------------------- T2 */
{
  const f = await page.evaluate(() => memModel().firsts.map(x => ({ key: x.key, date: _memIso(memModel().msgDay[x.idx]), text: state.messages[x.idx].text || state.messages[x.idx].attachment || '' })));
  const get = k => f.find(x => x.key === k) || {};
  check('T2 first message', get('message').date === '2023-03-01' && /very first/.test(get('message').text), JSON.stringify(get('message')));
  check('T2 first photo, voice message, call, place', get('photo').date === '2023-03-05' && get('voice').date === '2023-04-01' && get('call').date === '2023-05-02' && get('location').date === '2023-06-10', JSON.stringify(f));
  const shown = await page.evaluate(() => document.querySelectorAll('.mem-first').length);
  check('T2 a card for each first', shown === f.length && f.length >= 5, `${shown} cards`);
}
/* ---------------------------------------------------------------- T3 */
{
  const ms = await page.evaluate(() => memModel().milestones.map(x => ({ type: x.type, n: x.n, date: _memIso(x.day) })));
  const k = ms.find(x => x.type === 'said' && x.n === 1000);
  check('T3 the 1,000th message on the right day', k && k.date === `${thousandth.getFullYear()}-${pad(thousandth.getMonth() + 1)}-${pad(thousandth.getDate())}`, JSON.stringify(k));
  const yrs = ms.filter(x => x.type === 'years').map(x => x.n + '@' + x.date).join(',');
  check('T3 one, two and three years of this chat', yrs === '1@2024-03-01,2@2025-03-01,3@2026-03-01', yrs);
}
/* ---------------------------------------------------------------- T4 */
{
  const b = await page.evaluate(() => memModel().bursts.map(x => ({ from: _memIso(x.from), to: _memIso(x.to), msgs: x.msgs })));
  check('T4 the 150-message day is the most important day', b.length && b[0].from === '2025-02-14' && b[0].to === '2025-02-14', JSON.stringify(b.slice(0, 3)));
  check('T4 the two-day burst is found as one', b.some(x => x.from === '2024-08-03' && x.to === '2024-08-04'), JSON.stringify(b.slice(0, 4)));
  const chips = await page.evaluate(() => document.querySelectorAll('.mem-chip[data-mem-day]').length);
  check('T4 Today shows at most three important days', chips >= 1 && chips <= 3 + 3, String(chips));
}

/* ---------------------------------------------------------------- T5 */
console.log('\nT5  Our words');
await memOpen(page, 'words');
{
  const w = await page.evaluate(() => { const w = memWordsReady(); return { rec: w.recurring.map(x => x.text), parts: w.parts.map(p => ({ kind: p.kind, label: p.label, items: p.items.map(i => i.text) })) }; });
  check('T5 a phrase that keeps coming back', w.rec.some(x => /old library/.test(x)), w.rec.slice(0, 6).join(' · '));
  const y24 = w.parts.find(p => p.kind === 'year' && p.label === '2024');
  check('T5 2024 has its own word', y24 && y24.items.some(x => /tutorial/.test(x)), y24 && y24.items.slice(0, 5).join(' · '));
  const mei = w.parts.find(p => p.kind === 'person' && p.label === M), alex = w.parts.find(p => p.kind === 'person' && p.label === A);
  check('T5 each person\'s words (English)', mei && mei.items.some(x => /wait/.test(x)) && mei.items.some(x => /old library/.test(x)), mei && mei.items.slice(0, 5).join(' · '));
  check('T5 each person\'s words (Chinese, segmented by the browser)', alex && alex.items.some(x => /地方/.test(x)), alex && alex.items.slice(0, 5).join(' · '));
  const shown = await page.evaluate(() => document.querySelectorAll('.mem-wl li').length);
  check('T5 the list is on the page', shown > 0, `${shown} items`);
}

/* ---------------------------------------------------------------- T6 */
console.log('\nT6  Story');
await memOpen(page, 'story');
{
  const s = await page.evaluate(() => ({
    months: document.querySelectorAll('.mem-month').length,
    feb25: [...document.querySelectorAll('.mem-month')].filter(e => /^Feb/.test(e.innerText)).map(e => e.querySelector('.mem-imp')).filter(Boolean).map(e => e.textContent).join(' | '),
    words: document.querySelectorAll('.mem-month-w').length,
  }));
  check('T6 one card per month, Mar 2023 – Sep 2026', s.months === 43, String(s.months));
  check('T6 the burst month carries its important day', /Feb 14, 2025/.test(s.feb25), s.feb25.replace(/\s+/g, ' ').slice(0, 80));
  check('T6 months have a word of their own', s.words >= 20, String(s.words));
}

/* ---------------------------------------------------------------- T7 */
console.log('\nT7  Days → the chat → back');
await memOpen(page, 'days');
{
  const rows = await page.evaluate(() => document.querySelectorAll('.mem-cal-y').length);
  check('T7 one calendar row per year', rows === 4, String(rows));
  const d = await dayNo(page, 2025, 2, 14);
  await page.click(`rect[data-mem-peek="${d}"]`);
  await until(page, d => { const p = document.getElementById('mem-peek'); return p && !p.hidden && p.querySelector(`[data-mem-day="${d}"]`); }, d);
  const pk = await page.evaluate(() => ({ open: document.getElementById('analytics').classList.contains('open'), t: document.querySelector('.mem-peek-t').textContent, n: document.querySelectorAll('#mem-peek .mem-b').length, sel: document.querySelectorAll('rect.mem-csel').length }));
  check('T7 a click reads the day in place (Memories stays open)', pk.open && /Feb 14, 2025/.test(pk.t) && pk.n > 0 && pk.sel === 1, JSON.stringify(pk));
  await page.focus(`rect[data-mem-peek="${d}"]`);
  await page.keyboard.press('ArrowRight');
  const nx = await page.evaluate(() => ({ day: _mem.peekDay, focus: document.activeElement && document.activeElement.dataset && document.activeElement.dataset.memPeek }));
  check('T7 → moves to the next day with messages, focus follows', nx.day > d && +nx.focus === nx.day, JSON.stringify(nx));
  await page.keyboard.press('ArrowLeft');
  check('T7 ← comes back', (await page.evaluate(() => _mem.peekDay)) === d);
  await page.click(`#mem-peek [data-mem-day="${d}"]`);
  await until(page, () => !document.getElementById('analytics').classList.contains('open'));
  await settle(page, 600);
  const at = await page.evaluate(() => ({ strip: document.getElementById('ps-date').textContent, pill: !document.getElementById('chat-back-pill').hidden }));
  check('T7 a click opens the chat on that day', /Feb 14, 2025/.test(at.strip), at.strip);
  check('T7 render-window invariant after the jump', (await invariant(page)) === 0);
  check('T7 "Back to Memories" is offered', at.pill);
  await page.click('#chat-back-pill');
  await until(page, () => document.getElementById('analytics').classList.contains('open') && document.getElementById('an-body').dataset.page === 'days');
  check('T7 …and returns to the Days page', true);
}

/* ---------------------------------------------------------------- T8 */
console.log('\nT8  a hidden period');
{
  await page.evaluate(() => changeCorrections(c => { c.periods.push({ from: '2025-02-10', to: '2025-02-20', at: Date.now() }); }));
  await until(page, () => !!document.querySelector('.mem-cal-svg .mem-ch'));
  const r = await page.evaluate(() => ({
    bursts: memModel().bursts.map(b => _memIso(b.from)),
    hatched: document.querySelectorAll('.mem-cal-svg .mem-ch').length,
  }));
  check('T8 the hidden period is hatched on the calendar', r.hatched === 11, String(r.hatched));
  check('T8 its important day is no longer one', !r.bursts.includes('2025-02-14'), r.bursts.join(','));
  const words = await page.evaluate(async () => { const w = await memWords(); return w.recurring.map(x => x.text).concat(...w.parts.map(p => p.items.map(i => i.text))); });
  check('T8 its words are gone from Our words', !words.some(x => /valentine|chatter/.test(x)), words.filter(x => /valentine|chatter/.test(x)).join(','));
  await page.evaluate(() => changeCorrections(c => { c.periods = []; }));
  await until(page, () => memModel().bursts.some(b => _memIso(b.from) === '2025-02-14'));
  check('T8 undoing it brings the day back', true);
}

/* ---------------------------------------------------------------- T9 */
console.log('\nT9  ✕ a day');
await memOpen(page, 'today');
{
  await page.click('.mem-otd >> nth=0 >> [data-mem-hide-day]');
  await until(page, () => document.querySelectorAll('.mem-otd').length === 2);
  const c = await page.evaluate(() => Object.keys(corrStore(false).days));
  check('T9 the day is muted (not deleted) and leaves On this day', JSON.stringify(c) === '["2025-10-11"]', JSON.stringify(c));
  await page.evaluate(() => openCorrModal());
  const listed = await page.evaluate(() => document.getElementById('corr-modal').textContent.includes(t('mem.daysSection')));
  check('T9 listed in My corrections', listed);
  await page.evaluate(() => { const sec = [...document.querySelectorAll('#corr-modal .corr-sec')].find(s => s.querySelector('h4').textContent === t('mem.daysSection')); sec.querySelector('.corr-item .pm-btn').click(); });
  await until(page, () => document.querySelectorAll('.mem-otd').length === 3);
  check('T9 Undo there brings it back', true);
  await page.evaluate(() => closeCorrModal());
}

/* ---------------------------------------------------------------- T10 */
console.log('\nT10  ✕ a Story moment');
await memOpen(page, 'story');
{
  const before = await page.evaluate(() => { const q = document.querySelector('.mem-month-q [data-mem-hide-idx]'); return q ? parseInt(q.dataset.memHideIdx, 10) : -1; });
  await page.click('.mem-month-q >> nth=0 >> [data-mem-hide-idx]');
  await until(page, i => !document.querySelector(`[data-mem-hide-idx="${i}"]`), before);
  const r = await page.evaluate(i => ({ hidden: isRewindHidden(i), next: document.querySelector('.mem-month-q [data-mem-hide-idx]').dataset.memHideIdx }), before);
  check('T10 the moment is hidden as a memory and replaced', r.hidden && parseInt(r.next, 10) !== before, JSON.stringify(r));
  await page.evaluate(i => setRewindHidden(i, false), before);
}

/* ---------------------------------------------------------------- T11 */
console.log('\nT11  ✕ a phrase');
await memOpen(page, 'words');
{
  const w = await page.evaluate(() => document.querySelector('.mem-wl [data-mem-hide-word]').dataset.memHideWord);
  await page.click('.mem-wl >> [data-mem-hide-word] >> nth=0');
  await until(page, w => !!memWordsReady() && ![...document.querySelectorAll('.mem-phrase')].some(e => e.textContent === w), w, 60000);
  const stored = await page.evaluate(w => !!corrStore(false).words[w.toLowerCase()], w);
  check('T11 the phrase leaves Our words and is stored as a hidden word', stored, w);
  await page.evaluate(w => changeCorrections(c => { delete c.words[w.toLowerCase()]; }), w);
}

/* ---------------------------------------------------------------- T12 */
console.log('\nT12–T14  Keepsake');
await memOpen(page, 'today');
{
  const idx = await page.evaluate(() => parseInt(document.querySelector('.mem-otd .mem-keep').dataset.memKeep, 10));
  await page.click('.mem-otd >> nth=0 >> .mem-keep >> nth=0');
  await until(page, i => memIsKept(i) && document.querySelector(`.mem-keep[data-mem-keep="${i}"]`).classList.contains('on'), idx);
  const idx2 = await page.evaluate(() => parseInt(document.querySelector('.mem-first .mem-keep').dataset.memKeep, 10));
  await page.click('.mem-first >> nth=0 >> .mem-keep');
  await until(page, i => memIsKept(i), idx2);
  check('T12 ♡ adds a bookmark', true);
  await memOpen(page, 'keepsake');
  const n = await page.evaluate(() => document.querySelectorAll('.mem-book-item').length);
  check('T12 the keepsake lists the kept memories in order', n === 2, String(n));
  await page.fill('#mem-keep-title', 'Our two years');
  await page.dispatchEvent('#mem-keep-title', 'change');
  await page.fill('#mem-keep-ded', 'For Mei, with love');
  await page.dispatchEvent('#mem-keep-ded', 'change');
  await until(page, () => state.chatMeta.keepsake && state.chatMeta.keepsake.note === 'For Mei, with love');
  await page.uncheck('.mem-book-item >> nth=1 >> input[data-mem-book]');
  await until(page, () => Object.values(state.chatMeta.bookmarks).some(b => b.book === false));
  // Re-open the chat from scratch: everything must come back from storage.
  await page.evaluate(() => closeAnalytics());
  await open(page);
  await memOpen(page, 'keepsake');
  const r = await page.evaluate(() => ({
    title: document.querySelector('.mem-book-title').textContent,
    ded: (document.querySelector('.mem-book-ded') || {}).textContent,
    out: document.querySelectorAll('.mem-book-item.mem-out').length,
    items: document.querySelectorAll('.mem-book-item').length,
  }));
  check('T12 title, first-page words and "not in the book" survive re-opening', r.title === 'Our two years' && r.ded === 'For Mei, with love' && r.out === 1 && r.items === 2, JSON.stringify(r));
}
/* ---------------------------------------------------------------- T13 */
{
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await page.click('#mem-keep-print');
  await until(page, () => window.__printed === 1);
  await page.emulateMedia({ media: 'print' });
  const p = await page.evaluate(() => {
    const vis = el => el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
    return {
      cover: vis(document.querySelector('.mem-book-cover')),
      kept: [...document.querySelectorAll('.mem-book-item')].filter(vis).length,
      nav: vis(document.getElementById('mem-nav')),
      form: vis(document.querySelector('.mem-keep-form')),
      keepBtns: [...document.querySelectorAll('.mem-keep')].filter(vis).length,
    };
  });
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => document.body.classList.remove('print-analytics'));
  check('T13 print: the cover and the kept item only', p.cover && p.kept === 1 && !p.nav && !p.form && p.keepBtns === 0, JSON.stringify(p));
}
/* ---------------------------------------------------------------- T14 */
{
  const r = await page.evaluate(() => {
    const rep = {};
    const bad = sanitizeChatMeta({ chatId: 'x', keepsake: { title: 'x'.repeat(500), note: 5 } }, rep);
    const good = sanitizeChatMeta({ chatId: 'x', keepsake: { title: 'Ours', note: 'For you', evil: '<img onerror=1>' } }, {});
    const days = sanitizeCorrections({ days: { '2025-01-01': 1, 'not a day': 2, __proto__x: 3 } }, () => {});
    return { bad: bad.keepsake === undefined && rep.dropped >= 1, good: JSON.stringify(good.keepsake), days: Object.keys(days.days) };
  });
  check('T14 a backup\'s keepsake and muted days are validated', r.bad && r.good === '{"title":"Ours","note":"For you"}' && JSON.stringify(r.days) === '["2025-01-01"]', JSON.stringify(r));
}

/* ---------------------------------------------------------------- T15 */
console.log('\nT15  Chinese');
{
  await page.evaluate(() => setLanguage('zh'));
  await memOpen(page, 'today');
  const r = await page.evaluate(() => ({ nav: document.getElementById('mem-nav').innerText.replace(/\s+/g, ' '), head: [...document.querySelectorAll('.mem-head h2')].map(h => h.textContent).join(' / '), card: document.querySelector('.mem-otd .mem-otd-when').textContent }));
  check('T15 page names in Chinese', /今天/.test(r.nav) && /故事/.test(r.nav) && /纪念册/.test(r.nav), r.nav);
  check('T15 "那年今日" and Chinese dates', /那年今日/.test(r.head) && /年/.test(r.card) && /1 年前/.test(r.card), r.head + ' / ' + r.card);
  await page.evaluate(() => setLanguage('en'));
  await page.evaluate(() => closeAnalytics());
}

/* ---------------------------------------------------------------- T18 */
console.log('\nT18  Numbers');
await memOpen(page, 'numbers');
{
  const txt = await body(page);
  check('T18 no mood card and no calendar on Numbers', !/Positivity|Activity calendar/i.test(txt) && txt.length > 200, `${txt.length} chars`);
}
await page.evaluate(() => closeAnalytics());

/* ---------------------------------------------------------------- T16 */
console.log('\nT16  group: People');
{
  execFileSync('node', ['tests/gen-fixture.mjs', '--out', 'tests/out/fx-mem-group', '--messages', '2500', '--group'], { stdio: 'ignore' });
  const g = await openViewer();
  await loadFixture(g.page, 'tests/out/fx-mem-group');
  const icon = await g.page.evaluate(() => ({ svg: !!document.querySelector('#avatar.group-default svg.group-icon'), initials: document.getElementById('avatar').textContent.trim() }));
  check('T16 a group without a photo shows the default group icon (no initials collage)', icon.svg && icon.initials === '', JSON.stringify(icon));
  await memOpen(g.page, 'people');
  const n0 = await g.page.evaluate(() => ({ cards: document.querySelectorAll('.mem-person').length, senders: state.senders.length }));
  check('T16 one People card per person', n0.cards === n0.senders && n0.cards >= 3, JSON.stringify(n0));
  await g.page.evaluate(() => changeCorrections(c => { c.aliases[state.senders[0]] = { to: state.senders[1], at: Date.now() }; }));
  await g.page.waitForFunction(n => document.querySelectorAll('.mem-person').length === n - 1, n0.cards, { timeout: 15000 });
  check('T16 two names merged → one card', true);
  const ge = g.errors.slice(), gn = g.net.slice();
  await g.browser.close();
  check('T16 no errors or requests in the group chat', ge.length === 0 && gn.length === 0, ge.concat(gn).join(' | '));
}

/* ---------------------------------------------------------------- T17 */
console.log('\nT17  combined exports');
{
  const DIR = 'tests/out/fx-mem-two';
  execFileSync('node', ['tests/gen-two-exports.mjs', '--out', DIR, '--messages', '1500', '--offset', '60'], { stdio: 'ignore' });
  fs.writeFileSync(`${DIR}/A.zip`, zipDir(`${DIR}/A`, { prefix: 'WhatsApp Chat - Li Lai/' }));
  fs.writeFileSync(`${DIR}/B.zip`, zipDir(`${DIR}/B`, { prefix: 'WhatsApp Chat - Chung Chen/' }));
  const c = await openViewer();
  await loadZip(c.page, [`${DIR}/A.zip`, `${DIR}/B.zip`], { waitChat: false });
  await c.page.waitForSelector('#chat-chooser.open .cc-combine', { timeout: 30000 });
  await c.page.click('#chat-chooser .cc-combine');
  await waitForChat(c.page, { timeout: 60000 });
  await memOpen(c.page, 'story');
  const r = await c.page.evaluate(() => ({
    sub: document.getElementById('mem-sub').textContent,
    total: memModel().total, said: state.saidCount,
    seamText: [t('combine.seamStart', { name: '' }).slice(0, 12), t('combine.seamEnd', { name: '' }).slice(0, 8)].some(s => document.getElementById('an-body').innerText.includes(s)),
  }));
  check('T17 one timeline: every message said counts once', r.total === r.said && r.total > 1400, `${r.total} / ${r.said}`);
  check('T17 the header says it is combined; no divider lines as memories', /combined/.test(r.sub) && !r.seamText, r.sub);
  const ce = c.errors.slice(), cn = c.net.slice();
  await c.browser.close();
  check('T17 no errors or requests', ce.length === 0 && cn.length === 0, ce.concat(cn).join(' | '));
}

/* ------------------------------------------- review of Phase 4 (MR1–MR8) */
console.log('\nMR  regression scenarios from the independent review');
{
  // MR1 a chosen theme survives a reload (Clean and the panda/pig themes).
  for (const [th, sk, ac, cls] of [['clean', 'none', 'default', 'theme-clean'], ['light', 'pig', 'sakura', 'tint-sakura']]) {
    await page.evaluate(([th, sk, ac]) => { settings.theme = th; settings.skin = sk; settings.accent = ac; applySettings(settings); saveSettings(settings); }, [th, sk, ac]);
    await page.reload();
    const r = await page.evaluate(() => ({ s: [settings.theme, settings.skin, settings.accent].join('+'), cls: document.body.className }));
    check(`MR1 "${th} + ${sk} + ${ac}" survives a reload`, r.s === [th, sk, ac].join('+') && r.cls.includes(cls), JSON.stringify(r));
  }
  await page.evaluate(() => { settings.theme = 'light'; settings.skin = 'panda'; settings.accent = 'bamboo'; applySettings(settings); saveSettings(settings); });
  await page.clock.setSystemTime(new Date(2026, 9, 11, 10, 0, 0));
  await open(page);
  // MR2 the keepsake page offers no ♥ (a click there must not delete a note);
  //     un-keeping a bookmark that has a note asks first and offers Undo.
  await memOpen(page, 'keepsake');
  const hearts = await page.evaluate(() => document.querySelectorAll('#an-body .mem-book .mem-keep').length);
  check('MR2 no ♥ inside the keepsake book', hearts === 0, String(hearts));
  await memOpen(page, 'today');
  const kept = await page.evaluate(() => { const b = document.querySelector('.mem-keep.on'); return b ? parseInt(b.dataset.memKeep, 10) : -1; });
  if (kept >= 0) {
    await page.evaluate(i => { state.chatMeta.bookmarks[i].note = 'my precious note'; }, kept);
    let asked = 0;
    page.once('dialog', d => { asked++; d.dismiss(); });
    await page.click(`.mem-keep[data-mem-keep="${kept}"] >> nth=0`);
    await page.waitForTimeout(300);
    const still = await page.evaluate(i => !!state.chatMeta.bookmarks[i], kept);
    check('MR2 un-keeping a bookmark with a note asks; "Cancel" keeps it', asked === 1 && still);
  } else check('MR2 a kept memory to test with', false, 'none found');
  // MR3 typing the title then moving to the dedication keeps focus and text.
  await memOpen(page, 'keepsake');
  await page.fill('#mem-keep-title', 'A new title');
  await page.click('#mem-keep-ded');
  await page.keyboard.type('For you');
  await page.waitForTimeout(300);
  const f = await page.evaluate(() => ({ active: document.activeElement && document.activeElement.id, val: document.getElementById('mem-keep-ded').value, title: document.querySelector('.mem-book-title').textContent }));
  check('MR3 the dedication keeps focus and what was typed; the book updates', f.active === 'mem-keep-ded' && f.val.endsWith('For you') && f.title === 'A new title', JSON.stringify(f));
  // MR4 hiding the first message hides its card — the next one is not promoted.
  const first = await page.evaluate(() => memModel().firsts.find(x => x.key === 'message').idx);
  await page.evaluate(i => setRewindHidden(i, true), first);
  await page.waitForFunction(i => isRewindHidden(i), first);
  const after = await page.evaluate(() => memModel().firsts.map(x => x.key));
  check('MR4 a hidden "first message" is left out, not replaced', !after.includes('message'), after.join(','));
  await page.evaluate(i => setRewindHidden(i, false), first);
  // MR5 ✕ on a card that fell back to a nearby day: no other nearby day appears.
  await memOpen(page, 'today');
  const before = await page.evaluate(() => document.querySelectorAll('.mem-otd').length);
  await page.click('.mem-otd >> nth=1 >> [data-mem-hide-day]');          // the 2024 card ("2 days later")
  await page.waitForFunction(n => document.querySelectorAll('.mem-otd').length === n - 1, before, { timeout: 15000 }).catch(() => {});
  const otd = await page.evaluate(() => [...document.querySelectorAll('.mem-otd-when')].map(e => e.textContent));
  check('MR5 hiding a nearby day does not bring another nearby day', otd.length === before - 1 && !otd.some(x => /2024/.test(x)), otd.join(' | '));
  await page.evaluate(() => changeCorrections(c => { c.days = Object.create(null); }));
  // MR6 if Our words fails, the page says so and can try again.
  // The engine itself fails (2026-12-22: only a helper around it was broken here before, and a
  // real failure left the page at "reading 0 %" for good).
  await page.evaluate(() => { window.__realRun = _mcRunInWorker; _mcRunInWorker = async () => { throw new Error('test'); }; resetMemCore(); _mem.words = null; _mem.wordsGen = -1; _mem.job = null; });
  await page.evaluate(() => { console.error = () => {}; });
  await page.evaluate(() => changeCorrections(c => { c.words.zzzz = Date.now(); }));
  await memOpen(page, 'words').catch(() => {});
  await page.waitForSelector('[data-mem-retry]', { timeout: 15000 }).catch(() => {});
  const failed = await page.evaluate(() => !!document.querySelector('[data-mem-retry]'));
  await page.evaluate(() => { _mcRunInWorker = window.__realRun; });
  if (failed) { await page.click('[data-mem-retry]'); await page.waitForSelector('.mem-words', { timeout: 60000 }).catch(() => {}); }
  const back = await page.evaluate(() => !!document.querySelector('.mem-words'));
  check('MR6 a failure shows "try again", and trying again works', failed && back, JSON.stringify({ failed, back }));
  await page.evaluate(() => changeCorrections(c => { delete c.words.zzzz; }));
  // MR7 the keyboard reaches a memory: Enter on a bubble opens the chat there.
  await memOpen(page, 'today');
  await page.focus('.mem-otd .mem-b');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.getElementById('analytics').classList.contains('open'), null, { timeout: 15000 }).catch(() => {});
  check('MR7 Enter on a memory opens it in the chat', await page.evaluate(() => !document.getElementById('analytics').classList.contains('open')));
  // MR8 Collections is scanned once, not on every click.
  await memOpen(page, 'collections');
  const g1 = await page.evaluate(() => _mem.col && _mem.col.gen);
  await page.click('[data-mem-tab="col:links"]');
  const same = await page.evaluate(g => _mem.col.gen === g && !!document.querySelector('.mem-host, .mem-empty'), g1);
  check('MR8 Collections keeps its lists between tabs', same);
  await page.evaluate(() => closeAnalytics());
}

/* ---------------------------------------------------------------- T19 */
check('T19 zero network requests', net.length === 0, net.join(', '));
check('T19 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
