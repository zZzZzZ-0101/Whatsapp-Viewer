#!/usr/bin/env node
/* ============================================================
   How long does the screen freeze when a Memories page opens? (2026-12-22)

   For each page, first and second open: the longest main-thread block (Long
   Tasks API, 0 = nothing ≥ 50 ms), the sum of the blocks, and the time from
   the click until the page stands still. Two chats: the 123k bench fixture
   and 25 years (67,720 messages, Chinese + English). bench.mjs records the
   same numbers for the current build; this file compares two builds, taking
   turns (A B, B A, …) so a busy machine disturbs both alike, and prints the
   medians and the median paired difference.

   Usage: node tests/e2e/mem-freeze.mjs --a old.html --b new.html
            [--pairs 5] [--rate 1|4] [--chat 123k|25y]
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openViewer, loadFixture, dropFiles, waitForChat, settle } from './harness.mjs';
import { generateLongGold } from '../gen-memory-gold.mjs';

export async function openFreezeChat(page, chat) {
  if (chat === '25y') {
    await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(generateLongGold(10).text) }]);
    await waitForChat(page, { timeout: 120000 });
    return;
  }
  const dir = 'tests/out/fx-bench-123000';
  if (!fs.existsSync(dir + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', dir, '--messages', '123000', '--media', '12000'], { stdio: 'ignore' });
  await loadFixture(page, dir, { timeout: 120000 });
}

/* Opens Memories and walks its pages. Two walks: Numbers right after Today was drawn (hardly anything prepared), then —
   with the engine ready — Days, Story, Our words and Numbers, each twice. */
export async function memFreezes(page, rate = 1) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await page.evaluate(() => {
    window.__frz = [];
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__frz.push(e.duration); }).observe({ type: 'longtask' });
  });
  const still = () => page.evaluate(() => new Promise(done => {
    // two quiet stretches of 120 ms in a row, no "computing" placeholder left
    let n = window.__frz.length, quiet = 0;
    const tick = () => {
      const busy = !!document.querySelector('#an-body .an-loading');
      quiet = window.__frz.length === n && !busy ? quiet + 1 : 0;
      n = window.__frz.length;
      if (quiet >= 2) done(performance.now()); else setTimeout(tick, 120);
    };
    setTimeout(tick, 120);
  }));
  const open = async p => {
    const t0 = await page.evaluate(p => { window.__frz.length = 0; const t = performance.now(); document.querySelector(`[data-mem-page="${p}"]`).click(); return t; }, p);
    const t1 = await still();
    const l = await page.evaluate(() => window.__frz.slice());
    return { max: Math.round(Math.max(0, ...l)), sum: Math.round(l.reduce((a, b) => a + b, 0)), still: Math.round(t1 - t0 - 240) };
  };
  const out = {};
  await page.evaluate(() => openAnalytics('today'));
  await page.waitForSelector('#an-body .mem-head, #an-body .an-card', { timeout: 60000 });
  out.numbersAtOnce = await open('numbers');
  await page.evaluate(() => memCore());
  await page.waitForTimeout(rate > 1 ? 2500 : 1200);
  for (const p of ['days', 'story', 'words', 'numbers']) { out[p] = await open(p); await open('today'); }
  for (const p of ['days', 'story', 'words', 'numbers']) { out[p + 'Again'] = await open(p); await open('today'); }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  // What is still held: one gc() left up to 40 MB of garbage uncollected, which differed by ±10 MB.
  await cdp.send('HeapProfiler.enable'); await cdp.send('Performance.enable'); await page.waitForTimeout(2000);
  for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
  out.heapMB = +((await cdp.send('Performance.getMetrics')).metrics.find(m => m.name === 'JSHeapUsedSize').value / 1048576).toFixed(1);
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
  const A = arg('a'), B = arg('b'), pairs = +arg('pairs', 5), rate = +arg('rate', 1), chat = arg('chat', '123k');
  if (!process.env.WV_FREEZE_ONE) {
    const self = fileURLToPath(import.meta.url), runs = { A: [], B: [] };
    const one = (k, f) => runs[k].push(JSON.parse(execFileSync('node', [self, '--rate', String(rate), '--chat', chat],
      { env: { ...process.env, VIEWER: path.resolve(f), WV_FREEZE_ONE: '1' }, maxBuffer: 1 << 24 }).toString().trim().split('\n').pop()));
    for (let i = 0; i < pairs; i++) for (const k of i % 2 ? ['B', 'A'] : ['A', 'B']) if (k === 'A' ? A : B) one(k, k === 'A' ? A : B);
    const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
    console.log(`${chat}, CPU ${rate}×, ${pairs} pairs — longest freeze ms (sum · ms until still)`);
    const val = (r, k, f) => (k === 'heapMB' ? r[k] : r[k][f]);
    for (const k of Object.keys((runs.A[0] || runs.B[0]))) {
      const col = X => runs[X].length ? (k === 'heapMB' ? String(med(runs[X].map(r => r[k]))) : `${med(runs[X].map(r => r[k].max))} (${med(runs[X].map(r => r[k].sum))} · ${med(runs[X].map(r => r[k].still))})`) : '—';
      const d = runs.A.length && runs.B.length ? med(runs.A.map((r, i) => +(val(runs.B[i], k, 'max') - val(r, k, 'max')).toFixed(1))) : '';
      console.log(`  ${k.padEnd(14)} A ${col('A').padEnd(22)} B ${col('B').padEnd(22)} Δ ${d}`);
    }
  } else {
    const { browser, page } = await openViewer();
    await openFreezeChat(page, chat);
    console.log(JSON.stringify(await memFreezes(page, rate)));
    await browser.close();
  }
}
