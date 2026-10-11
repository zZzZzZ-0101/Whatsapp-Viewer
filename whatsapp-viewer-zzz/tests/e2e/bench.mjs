#!/usr/bin/env node
/* ============================================================
   Scale benchmark — modelled on the real chat this viewer was
   built for (≈123k messages, 377 days, ≈12k media files).

   Records: time to first chat paint, JS heap after load, how
   many message rows exist in memory vs in the DOM, search
   latency, a far scrubber jump, and analytics open time — and,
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

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const N = arg('messages', '123000'), M = arg('media', '12000'), label = arg('label', 'unlabelled');
const dir = `tests/out/fx-bench-${N}`;
if (!fs.existsSync(dir + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', dir, '--messages', N, '--media', M], { stdio: 'inherit' });

const { browser, page } = await openViewer();
const r = { when: new Date().toISOString(), label, messages: +N, mediaRequested: +M };
r.mediaFiles = fs.readdirSync(dir).length - 1;
r.env = process.env.CLAUDE_CODE_REMOTE ? 'claude code cloud VM' : (process.env.CI ? 'github actions' : 'local');
r.loadMs = await loadFixture(page, dir, { timeout: 600000 });
r.heapMB = await page.evaluate(() => { try { if (window.gc) gc(); } catch (_) {} return performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null; });
const w = await windowState(page);
r.domRows = w.domRows;
r.rowsInMemory = await page.evaluate(() => state.messageEls.filter(Boolean).length);
r.searchMs = await page.evaluate(async () => {
  const t = performance.now(); doSearch('needle12'); return Math.round(performance.now() - t);
});
await page.fill('#search-input', ''); await settle(page);
let t = Date.now(); await dragSlider(page, 1, 0.02, 2, 5); await settle(page, 300); r.farJumpMs = Date.now() - t - 300;
t = Date.now(); await page.click('#analytics-btn'); await page.waitForSelector('.an-card', { timeout: 120000 }); r.analyticsMs = Date.now() - t;
await browser.close();

// Same export as a .zip (deflate), opened in a fresh browser.
const zipPath = `${dir}.zip`;
if (!fs.existsSync(zipPath)) fs.writeFileSync(zipPath, zipDir(dir, { prefix: 'WhatsApp Chat - Bench/' }));
{
  const { browser: zb, page: zp } = await openViewer();
  r.zipLoadMs = await loadZip(zp, zipPath, { timeout: 600000 });
  r.zipHeapMB = await zp.evaluate(() => { try { if (window.gc) gc(); } catch (_) {} return performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null; });
  r.zipExtractedAtLoad = await zp.evaluate(() => zipStats.extracted);
  await zb.close();
}
console.log(JSON.stringify(r, null, 2));
fs.appendFileSync('tests/bench-history.jsonl', JSON.stringify(r) + '\n');
