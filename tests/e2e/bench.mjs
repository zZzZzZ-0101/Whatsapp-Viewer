#!/usr/bin/env node
/* ============================================================
   Scale benchmark — modelled on the real chat this viewer was
   built for (≈123k messages, 377 days, ≈12k media files).

   Records: time to first chat paint (loadMs = app time from the viewer's
   'wa:load' User Timing measure; wallMs = harness wall time), JS heap after load, how
   many message rows exist in memory vs in the DOM, search
   latency, a far scrubber jump, analytics open time, how long the
   screen freezes when a Memories page opens — and,
   since Phase 1, the same export opened as a .zip (built-in reader:
   load time, heap, and how many entries were extracted at load).

   Appends a line to tests/bench-history.jsonl (COMMITTED) so
   the numbers survive across phases and years. Hardware differs
   between machines — compare runs from the same environment.

   Usage: node tests/e2e/bench.mjs [--messages 123000] [--media 12000] [--label "phase-2"]
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openViewer, loadFixture, loadZip, settle, dragSlider, windowState } from './harness.mjs';
import { zipDir } from '../zip-writer.mjs';
import { memFreezes, openFreezeChat } from './mem-freeze.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const N = arg('messages', '123000'), M = arg('media', '12000'), label = arg('label', 'unlabelled');
const dir = `tests/out/fx-bench-${N}`;
if (!fs.existsSync(dir + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', dir, '--messages', N, '--media', M], { stdio: 'inherit' });

const appLoadMs = p => p.waitForFunction(() => performance.getEntriesByName('wa:load', 'measure').length > 0, null, { timeout: 60000 })
  .then(() => p.evaluate(() => Math.round(performance.getEntriesByName('wa:load', 'measure').pop().duration)))
  .catch(() => null);

const { browser, page } = await openViewer();
const r = { when: new Date().toISOString(), label, messages: +N, mediaRequested: +M };
r.mediaFiles = fs.readdirSync(dir).length - 1;
r.env = process.env.CLAUDE_CODE_REMOTE ? 'claude code cloud VM' : (process.env.CI ? 'github actions' : 'local');
// loadMs = the app's own time (files handed over → chat painted), from the
// viewer's User Timing measure 'wa:load'. wallMs = what the harness waited,
// which also includes Playwright transferring every file into the page
// (≈1.7 s for 7,458 files on the cloud VM) — kept for comparison with the
// pre-Phase-2 history, where loadMs meant this wall time.
r.wallMs = await loadFixture(page, dir, { timeout: 600000 });
r.loadMs = await appLoadMs(page);
r.heapMB = await page.evaluate(() => { try { if (window.gc) gc(); } catch (_) {} return performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null; });
const w = await windowState(page);
r.domRows = w.domRows;
r.rowsInMemory = await page.evaluate(() => state.messageEls.filter(Boolean).length);
// Since Phase 2 the trigram index builds in idle time after first paint, so
// a search typed in the first moments scans instead. Record both:
// searchColdMs = right after paint (scan fallback if the index isn't ready),
// indexReadyMs = chat painted → index usable, searchMs = with the index.
r.searchColdMs = await page.evaluate(async () => {
  const t = performance.now(); doSearch('needle12'); return Math.round(performance.now() - t);
});
await page.waitForFunction(() => !!state.trigramIndex, null, { timeout: 120000 });
r.indexReadyMs = await page.evaluate(() => {
  const shown = performance.getEntriesByName('wa:chat-shown', 'mark').pop();
  return shown ? Math.round(performance.now() - shown.startTime) : null;
});
r.searchMs = await page.evaluate(async () => {
  const t = performance.now(); doSearch('needle12'); return +(performance.now() - t).toFixed(1);
});
await page.fill('#search-input', ''); await settle(page);
let t = Date.now(); await dragSlider(page, 1, 0.02, 2, 5); await settle(page, 300); r.farJumpMs = Date.now() - t - 300;
t = Date.now(); await page.click('#analytics-btn'); await page.waitForSelector('.an-card', { timeout: 120000 }); r.analyticsMs = Date.now() - t;   // Memories → Today
// Memories pages (Phase 4): the model is cached, "Our words" runs in slices.
t = Date.now(); await page.click('[data-mem-page="numbers"]'); await page.waitForSelector('.wc-word', { timeout: 120000 }); r.numbersMs = Date.now() - t;
t = Date.now(); await page.click('[data-mem-page="days"]'); await page.waitForSelector('.mem-cal-svg', { timeout: 120000 }); r.daysMs = Date.now() - t;
t = Date.now(); await page.click('[data-mem-page="words"]'); await page.waitForSelector('.mem-words', { timeout: 120000 }); r.wordsMs = Date.now() - t;
t = Date.now(); await page.click('[data-mem-page="story"]'); await page.waitForSelector('.mem-month', { timeout: 120000 }); r.storyMs = Date.now() - t;
r.memHeapMB = await page.evaluate(() => { if (window.gc) gc(); return performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null; });
await browser.close();

// Same export as a .zip (deflate), opened in a fresh browser.
const zipPath = `${dir}.zip`;
if (!fs.existsSync(zipPath)) fs.writeFileSync(zipPath, zipDir(dir, { prefix: 'WhatsApp Chat - Bench/' }));
{
  const { browser: zb, page: zp } = await openViewer();
  r.zipWallMs = await loadZip(zp, zipPath, { timeout: 600000 });
  r.zipLoadMs = await appLoadMs(zp);
  r.zipHeapMB = await zp.evaluate(() => { try { if (window.gc) gc(); } catch (_) {} return performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null; });
  r.zipExtractedAtLoad = await zp.evaluate(() => zipStats.extracted);
  await zb.close();
}
// The longest time the screen stands still when a Memories page opens, first and again,
// at full speed and at a phone's (CPU ÷ 4); this chat and 25 years (2026-12-22).
if (N === '123000') for (const chat of ['123k', '25y']) for (const rate of [1, 4]) {
  const { browser: fb, page: fp } = await openViewer();
  await openFreezeChat(fp, chat);
  const f = await memFreezes(fp, rate);
  delete f.heapMB;
  (r.freezeMs = r.freezeMs || {})[`${chat}/${rate}x`] = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.max]));
  await fb.close();
}
console.log(JSON.stringify(r, null, 2));
fs.appendFileSync('tests/bench-history.jsonl', JSON.stringify(r) + '\n');
