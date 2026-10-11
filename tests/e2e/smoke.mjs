#!/usr/bin/env node
/* ============================================================
   Smoke + metrics suite (real Chromium). Run after every change.

   Loads two synthetic exports (iOS-EN 1-on-1, Android-ZH group)
   and checks the things a person grieving a lost chat would
   notice first: does it open, are the photos there, does search
   work, does it stay offline, is it fast.

   Writes tests/out/metrics.json so phases can compare before/after.
   Usage: node tests/e2e/smoke.mjs          (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openViewer, loadFixture, windowState, settle, makeChecker } from './harness.mjs';
import { regressionScenarios } from './regressions.mjs';

const fixtures = [
  ['tests/out/fx-ios', ['--messages', '3000']],
  ['tests/out/fx-zh', ['--format', 'android-zh', '--group', '--messages', '2000']],
];
for (const [dir, flags] of fixtures) {
  if (!fs.existsSync(dir + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', dir, ...flags], { stdio: 'inherit' });
}

// Requests the file is allowed to ATTEMPT (they are blocked here anyway).
// Empty since Phase 1 (L-04): ANY request fails the suite. Never add one
// without Lai's explicit approval.
const ALLOWED_ATTEMPTS = [];

const { results, check } = makeChecker();
const metrics = {};

// ---- 1-on-1, iOS English ------------------------------------------------
{
  console.log('\niOS-EN 1-on-1 (3k messages)');
  const { browser, page, net, errors, warnings } = await openViewer();
  const ms = await loadFixture(page, 'tests/out/fx-ios');
  metrics.iosLoadMs = ms;
  const w = await windowState(page);
  check('chat opens and shows messages', w.visible > 0, `visible=${w.visible} total=${w.total}`);
  check('two participants detected', (await page.evaluate(() => state.senders.length)) === 2);
  const buildErrors = warnings.filter(x => /\[buildIndices\] error|task error/.test(x));
  check('no message fails to render', buildErrors.length === 0, buildErrors[0] ? buildErrors[0].split('\n')[0] : '');
  const bundles = await page.evaluate(() => state.bundles.length);
  const albumsInWindow = await page.evaluate(() => state.bundles.filter(b => b.firstIdx >= state.renderStartIdx && b.firstIdx < state.renderEndIdx).length);
  const albumRows = await page.locator('.album-row').count();
  check('photo albums are visible', albumsInWindow === 0 || albumRows === albumsInWindow, `bundles=${bundles} inWindow=${albumsInWindow} rendered=${albumRows}`);
  check('DOM stays bounded (windowed)', w.domRows <= 5500, `domRows=${w.domRows}`);
  // Search
  await page.fill('#search-input', 'needle3'); await page.waitForTimeout(500); await settle(page, 400);
  const found = await page.evaluate(() => state.matches.length);
  check('search finds a known token', found >= 1, `matches=${found}`);
  await page.fill('#search-input', ''); await settle(page);
  // UI paths no suite ran before (found with npm run coverage, 2026-10-11)
  {
    const sideOk = () => page.evaluate(() => {
      let bad = 0, n = 0;
      forEachRenderedRow((el, m) => {
        if (!m || m.isSystem || !el.classList.contains('msg-row') || el.classList.contains('album-row')) return;
        n++; if (el.classList.contains('me') !== (m.sender === state.myName)) bad++;
      });
      return { n, bad };
    });
    const before = await sideOk();
    const [me, other] = await page.evaluate(() => [state.myName, state.senders.find(s => s !== state.myName)]);
    await page.evaluate(o => switchActiveUser(o), other); await settle(page, 300);
    const after = await sideOk();
    await page.evaluate(m => switchActiveUser(m), me); await settle(page, 300);
    check('U1 switching "me" flips every rendered row to the right side', before.bad === 0 && after.bad === 0 && after.n > 0, JSON.stringify({ before, after }));
    const shown = sel => page.evaluate(s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden'; }, sel);
    await page.evaluate(() => openLightboxFor(state.imageList[0].filename)); await settle(page, 300);
    const lb = await shown('#lightbox');
    await page.evaluate(() => closeLightbox()); await settle(page, 300);
    check('U2 lightbox opens and closes', lb && !(await shown('#lightbox')));
    const audioIdx = await page.evaluate(() => state.messages.findIndex(m => m.attachment && /AUDIO/.test(m.attachment) && hasMedia(m.attachment)));
    await page.evaluate(i => openMediaPlayer(i), audioIdx); await settle(page, 300);
    const mp = await shown('#media-player');
    await page.evaluate(() => closeMediaPlayer()); await settle(page, 300);
    check('U3 media player opens for a voice note and closes', audioIdx >= 0 && mp && !(await shown('#media-player')), `audioIdx=${audioIdx}`);
    await page.evaluate(() => openInfoModal()); await settle(page);
    const info = await shown('#info-modal');
    await page.evaluate(() => closeInfoModal()); await settle(page);
    check('U4 info modal opens and closes', info && !(await shown('#info-modal')));
  }
  // Offline rule
  const unexpected = net.filter(u => !ALLOWED_ATTEMPTS.some(r => r.test(u)));
  check('no unexpected network requests', unexpected.length === 0, unexpected.join(', '));
  metrics.networkAttempts = net;
  metrics.iosHeapMB = await page.evaluate(() => performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null);
  metrics.iosPrebuiltRows = await page.evaluate(() => state.messageEls.filter(Boolean).length);
  // No filter since Phase 1: the missing html2canvas.min.js and the blocked
  // font request were the only expected errors, and both are gone.
  check('no page errors', errors.length === 0, errors.join(' | ').slice(0, 200));
  await browser.close();
}

// ---- Group, Android Chinese ---------------------------------------------
{
  console.log('\nAndroid-ZH group (2k messages, 5 people)');
  const { browser, page, warnings } = await openViewer();
  metrics.zhLoadMs = await loadFixture(page, 'tests/out/fx-zh');
  const info = await page.evaluate(() => ({ senders: state.senders.length, group: isGroupChat(), name: getResolvedGroupName(), title: $('contact-name').textContent }));
  check('5 participants detected', info.senders === 5, JSON.stringify(info));
  check('group name detected from system line', info.name === 'Weekend Crew', info.name);
  const del = await page.evaluate(() => state.messages.filter(m => m.isDeleted).length);
  check('Chinese deleted-message variants recognised', del > 0, `deleted=${del}`);
  const buildErrors = warnings.filter(x => /\[buildIndices\] error|task error/.test(x));
  check('no message fails to render', buildErrors.length === 0, buildErrors[0] ? buildErrors[0].split('\n')[0] : '');
  await browser.close();
}

// ---- Phase 1 regression scenarios (L-04 fonts/export, L-06, L-07, L-10, L-11, L-12)
await regressionScenarios({ check, metrics });

fs.mkdirSync('tests/out', { recursive: true });
fs.writeFileSync('tests/out/metrics.json', JSON.stringify({ when: new Date().toISOString(), metrics, results }, null, 2));
console.log('\nmetrics:', JSON.stringify(metrics));
const failed = results.filter(r => !r.ok);
console.log(`${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
