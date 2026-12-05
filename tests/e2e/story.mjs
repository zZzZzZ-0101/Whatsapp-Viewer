#!/usr/bin/env node
/* ============================================================
   Memories → Story: the same past, a different window each day
   (Lai, 2026-10-15: "it always feels the same every time you look at it").

     S1  the same day gives the same wall, however often it is opened
     S2  the next day shows other real moments in most months
     S3  unseen first: a month with ≥ 5 candidates repeats no line in 5 days
     S4  the facts never change: counts, bars, the word of the month
     S5  📌 keeps a line for its month across days; unpinning lets it change
     S6  ✕ hides a moment for good: it never comes back on a later day
     S7  Settings switch off → exactly the old fixed wall, no lens labels
     S8  the Story's memory survives a backup; a malformed one is dropped
     S9  Chinese labels; zero network requests, no page errors

   Usage: node tests/e2e/story.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openViewer, loadFixture, settle, makeChecker } from './harness.mjs';

const { results, check } = makeChecker();
const FX = 'tests/out/fx-story';
if (!fs.existsSync(FX + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', FX, '--messages', '8000', '--media', '400'], { stdio: 'ignore' });
const { browser, page, net, errors } = await openViewer();
const DAY0 = new Date('2026-11-02T10:00:00');
const at = k => new Date(DAY0.getTime() + k * 86400000);
await page.clock.setSystemTime(at(0));
await loadFixture(page, FX);
await settle(page, 600);

/* The wall as the reader sees it: per month, the quote's index, the photo,
   the lens label, and the month's facts. */
const wall = () => page.evaluate(async () => {
  openAnalytics('story');
  for (let k = 0; k < 60 && !document.querySelector('#an-body .mem-month'); k++) await new Promise(r => setTimeout(r, 50));
  // Wait for the off-thread MemCore Worker to finish populating month words so
  // slow runners don't snapshot Story before .mem-month-w has rendered.
  if (typeof memWords === 'function') await memWords();
  await new Promise(r => setTimeout(r, 100));
  return [...document.querySelectorAll('#an-body .mem-month')].map(el => ({
    label: el.querySelector('.mem-month-h').textContent.trim(),
    q: el.querySelector('.mem-month-q') ? parseInt(el.querySelector('[data-mem-pin-idx]').dataset.memPinIdx, 10) : -1,
    p: el.querySelector('.mem-month-img') ? el.querySelector('.mem-month-img').dataset.memPhoto : null,
    lens: el.querySelector('.mem-month-lens') ? el.querySelector('.mem-month-lens').textContent : null,
    bars: el.querySelector('.mem-spark') ? el.querySelector('.mem-spark').innerHTML : '',
    word: el.querySelector('.mem-month-w') ? el.querySelector('.mem-month-w').textContent : '',
  }));
});
const pools = await page.evaluate(() => memModel().years.flatMap(y => y.months).filter(m => m.said).map(m => ({ k: memMonthKey(m), q: m.quotePool.length, p: m.photoPool.length, fixedQ: m.quoteIdx, fixedP: m.photoIdx })));
const close = () => page.evaluate(() => closeAnalytics());

// S1 — same day, same wall.
console.log('\nS1  the same day, the same wall');
const w0 = await wall(); await close();
const w0b = await wall(); await close();
await page.reload(); await page.waitForSelector('#in-folder', { state: 'attached' });
await loadFixture(page, FX); await settle(page, 400);
const w0c = await wall(); await close();
const sameDay = JSON.stringify(w0) === JSON.stringify(w0b) && JSON.stringify(w0) === JSON.stringify(w0c);
check(`S1 the wall is identical on re-open and after re-loading the chat (${w0.length} months)`, w0.length > 6 && sameDay, sameDay ? '' : 'differs');
check('S1 each quote carries a lens label (busiest days / a date / a first)', w0.filter(m => m.q >= 0).every(m => m.lens), '');

// S2 + S4 — the next day.
console.log('\nS2  the next day');
await page.clock.setSystemTime(at(1));
const w1 = await wall(); await close();
const multi = pools.filter(p => p.q > 1).map(p => p.k);
const changed = w0.filter((m, i) => m.q !== w1[i].q || m.p !== w1[i].p).length;
check(`S2 the next day shows other moments in most months (${changed} of ${w0.length})`, changed >= Math.ceil(multi.length * 0.6), `${changed} changed, ${multi.length} months with > 1 candidate`);
const factsSame = w0.every((m, i) => m.label === w1[i].label && m.bars === w1[i].bars && m.word === w1[i].word);
check('S4 the facts stay: month counts, daily bars, word of the month', factsSame, '');
const seenNow = await page.evaluate(() => (state.chatMeta.story.seen || []).length);
check('S2 what day 1 showed is now remembered as seen', seenNow > 0, `seen=${seenNow}`);

// S3 — unseen first over 5 days.
console.log('\nS3  unseen first');
const rich = pools.find(p => p.q >= 8);
const seq = [];
for (let d = 2; d < 7; d++) {
  await page.clock.setSystemTime(at(d));
  const w = await wall(); await close();
  seq.push(w.find(m => m.label.startsWith(w0[pools.indexOf(rich)].label.split(' ')[0]) && m.label === w0[pools.indexOf(rich)].label).q);
}
check(`S3 a month with ${rich ? rich.q : 0} candidates shows 5 different lines on 5 days`, rich && new Set(seq).size === 5, JSON.stringify(seq));

// S5 — pin.
console.log('\nS5  📌 keeps a line');
const mi = pools.indexOf(rich);
await page.clock.setSystemTime(at(7));
await wall();
const pinnedQ = await page.evaluate(i => { const b = document.querySelectorAll('#an-body .mem-month')[i].querySelector('[data-mem-pin]'); b.click(); return parseInt(b.dataset.memPinIdx, 10); }, mi);
await settle(page, 200);
const after = await page.evaluate(i => { const el = document.querySelectorAll('#an-body .mem-month')[i]; return { lens: el.querySelector('.mem-month-lens').textContent, on: el.querySelector('[data-mem-pin]').classList.contains('on') }; }, mi);
await close();
const pinDays = [];
for (let d = 8; d < 11; d++) { await page.clock.setSystemTime(at(d)); pinDays.push((await wall())[mi].q); await close(); }
check('S5 a pinned line stays on later days, marked "Kept by you"', pinDays.every(q => q === pinnedQ) && after.on && /Kept by you/.test(after.lens), JSON.stringify({ pinnedQ, pinDays, after }));
await wall();
await page.evaluate(i => document.querySelectorAll('#an-body .mem-month')[i].querySelector('[data-mem-pin]').click(), mi);
await settle(page, 200); await close();
const freed = [];
for (let d = 11; d < 14; d++) { await page.clock.setSystemTime(at(d)); freed.push((await wall())[mi].q); await close(); }
check('S5 unpinned, the month changes again', freed.some(q => q !== pinnedQ), JSON.stringify(freed));

// S6 — hide for good.
console.log('\nS6  ✕ hides for good');
await page.clock.setSystemTime(at(14));
await wall();
const hidden = await page.evaluate(i => { const el = document.querySelectorAll('#an-body .mem-month')[i]; const q = parseInt(el.querySelector('[data-mem-pin-idx]').dataset.memPinIdx, 10); el.querySelector('[data-mem-hide-idx]').click(); return q; }, mi);
await settle(page, 400); await close();
let back = false;
for (let d = 15; d < 15 + Math.min(rich.q, 25); d++) { await page.clock.setSystemTime(at(d)); if ((await wall())[mi].q === hidden) back = true; await close(); }
check('S6 a hidden line never comes back (checked over as many days as the month has lines, up to 25)', !back, `hidden=${hidden}`);

// S7 — the switch.
console.log('\nS7  Settings: the fixed wall');
await page.evaluate(() => { openSettings(); $('set-story-changes').click(); closeSettings(); });
const fixedNow = await wall(); await close();
const fixedRef = await page.evaluate(() => memModel().years.flatMap(y => y.months).filter(m => m.said).map(m => ({ q: m.quoteIdx, p: m.photoIdx >= 0 ? state.messages[m.photoIdx].attachment : null })));
const sameAsOld = fixedNow.length === fixedRef.length && fixedNow.every((m, i) => m.q === fixedRef[i].q && m.p === fixedRef[i].p && !m.lens);
check('S7 switched off: the longest line of the busiest day and the first photo, no lens labels — the old wall', sameAsOld, JSON.stringify(fixedNow.map((m, i) => [m.q, fixedRef[i].q, m.p, fixedRef[i].p, m.lens]).filter(x => x[0] !== x[1] || x[2] !== x[3] || x[4]).slice(0, 3)));
await page.evaluate(() => { openSettings(); $('set-story-changes').click(); closeSettings(); });
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem(SETTINGS_KEY)).storyChanges);
check('S7 the switch is remembered', stored === true, String(stored));

// S8 — backups.
console.log('\nS8  backups');
const s8 = await page.evaluate(async () => {
  const meta = await dbGet(state.chatId);
  const kept = sanitizeChatMeta(JSON.parse(JSON.stringify(meta)));
  const bad = sanitizeChatMeta({ ...meta, story: { day: 'x', seen: ['<img>'] } }, { dropped: 0 });
  return { had: !!meta.story, keptSame: JSON.stringify(kept.story) === JSON.stringify(meta.story), badDropped: bad.story === undefined };
});
check('S8 the Story\'s memory survives a backup; a malformed one is dropped', s8.had && s8.keptSame && s8.badDropped, JSON.stringify(s8));

// S9 — Chinese.
const zh = await page.evaluate(async () => {
  setLanguage('zh');
  openAnalytics('story');
  for (let k = 0; k < 60 && !document.querySelector('#an-body .mem-month-lens'); k++) await new Promise(r => setTimeout(r, 50));
  const r = { lens: [...document.querySelectorAll('#an-body .mem-month-lens')].map(e => e.textContent).slice(0, 12), sw: $('set-story-changes').labels[0].textContent };
  closeAnalytics(); setLanguage('en');
  return r;
});
check('S9 lens labels and the switch in Chinese', zh.lens.length && zh.lens.every(s => /[一-鿿]/.test(s)) && zh.sw === '回忆每天展示不同的内容', JSON.stringify(zh));
check('S9 zero network requests', net.length === 0, net.join(', '));
check('S9 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
