#!/usr/bin/env node
/* ============================================================
   Accessibility audit with axe-core (open-source, MPL-2.0; dev only —
   injected into the page by the test, never part of the viewer).

   WCAG 2.0 / 2.1 A and AA rules on every main screen: the landing page and
   a group chat in all ten themes (and in Bright with the loudest accents,
   whose header colours are made readable at run time), each Memories page,
   Settings, the gallery, the bookmarks and My corrections — in a light and
   a dark theme.

     A1  no "critical" or "serious" violation anywhere
         (contrast, missing names on buttons/inputs, bad ARIA, …)
     A2  "moderate" / "minor" ones are listed (not failing) so they can be
         worked down
   Report: tests/out/a11y-report.json

   Usage: node tests/e2e/a11y.mjs     (exit 1 on any critical/serious)
   ============================================================ */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { openViewer, loadFixture, settle, makeChecker, fromMenu } from './harness.mjs';

const require = createRequire(import.meta.url);
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const { results, check } = makeChecker();
const FX = 'tests/out/fx-phone-group';
if (!fs.existsSync(FX + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', FX, '--messages', '1500', '--group', '--media', '40'], { stdio: 'ignore' });

const { browser, page, net, errors } = await openViewer();
await page.addScriptTag({ content: AXE });
// Judged at rest (2026-12-22): 150 ms after the manual opens it is still fading in (opacity 0.91), and
// #info-close read 4.27 : 1; when it stands still it is 4.58. Only transitions are waited for (at most
// 3 s): the mascot's animations never end.
const still = () => page.evaluate(() => new Promise(done => {
  const t0 = performance.now();
  const look = () => document.getAnimations().some(a => a.transitionProperty && a.playState === 'running') && performance.now() - t0 < 3000 ? requestAnimationFrame(look) : done();
  requestAnimationFrame(() => requestAnimationFrame(look));
}));
const audit = async label => {
  await still();
  const r = await page.evaluate(async () => {
    const res = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, resultTypes: ['violations'] });
    return res.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, n: v.nodes.length, targets: v.nodes.slice(0, 4).map(n => n.target.join(' ')) }));
  });
  return r.map(v => ({ ...v, where: label }));
};
const found = [];
const run = async label => { found.push(...await audit(label)); };

// Theme · skin · accent (three separate choices since 2026-10-15): the ten
// looks that existed before the split, and four new mixes across all three.
const THEMES = ['bright/none/default', 'dark/none/default', 'light/none/default', 'clean/none/default',
  'light/panda/bamboo', 'light/panda/ink', 'dark/panda/bamboo', 'light/pig/sakura', 'light/pig/peach', 'dark/pig/sakura',
  'light/none/pink', 'dark/pig/teal', 'bright/panda/sakura', 'clean/pig/violet'];
const setTheme = (combo, accent) => page.evaluate(([c, ac]) => {
  const [th, sk, a] = c.split('/');
  settings.theme = th; settings.skin = sk || 'none'; settings.accent = ac || a || 'default'; applySettings(settings);
}, [combo, accent]);
for (const theme of THEMES) {
  await setTheme(theme);
  await page.waitForTimeout(150);
  await run(`${theme} · landing`);
}
await setTheme('light/panda/bamboo');
await loadFixture(page, FX);
await page.addScriptTag({ content: AXE });
await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
await settle(page, 600);
for (const theme of THEMES) {
  await setTheme(theme);
  await page.waitForTimeout(200);
  await run(`${theme} · group chat`);
}
for (const accent of ['amber', 'cyan', 'violet']) {
  await setTheme('bright/none/default', accent);
  await page.waitForTimeout(150);
  await run(`bright + ${accent} · group chat`);
}
for (const theme of ['light/panda/bamboo', 'dark/none/default']) {
  await setTheme(theme);
  for (const p of ['today', 'story', 'words', 'days', 'collections', 'people', 'numbers', 'keepsake']) {
    await page.evaluate(p => openAnalytics(p), p);
    await page.waitForFunction(p => document.getElementById('an-body').dataset.page === p && !document.getElementById('mem-progress'), p, { timeout: 60000 });
    await settle(page, 200);
    await run(`${theme} · memories · ${p}`);
  }
  await page.keyboard.press('Escape');
  for (const [label, open] of [['settings', 'settings-btn'], ['gallery', '#gallery-btn'], ['bookmarks', '#bookmarks-btn']]) {
    if (open.startsWith('#')) await page.click(open); else await fromMenu(page, open);
    await page.waitForTimeout(500);
    await run(`${theme} · ${label}`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  }
  // Settings and the manual in pages (2026-11-29): every page is scanned.
  for (const pg of ['reading', 'look', 'habits', 'data', 'about']) {
    await page.evaluate(pg => openSettings(pg), pg); await page.waitForTimeout(200);
    await run(`${theme} · settings · ${pg}`);
  }
  await page.evaluate(() => closeSettings());
  for (const ch of ['welcome', 'open', 'read', 'find', 'marks', 'memories', 'media', 'people', 'look', 'data', 'keys', 'help']) {
    await page.evaluate(ch => openInfoModal(ch), ch); await page.waitForTimeout(150);
    await run(`${theme} · manual · ${ch}`);
  }
  await page.evaluate(() => closeInfoModal());
  await page.evaluate(() => openCorrModal()); await page.waitForTimeout(300);
  await run(`${theme} · my corrections`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.evaluate(() => openChatPdfModal()); await page.waitForTimeout(300);
  await run(`${theme} · save as PDF`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.evaluate(() => openCopiesPanel('all'));
  await page.waitForFunction(() => !_cp.busy && $('copies-modal').classList.contains('open'), null, { timeout: 60000 });
  await settle(page, 300);
  await run(`${theme} · photos sent twice`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
}

// Group by rule.
const byRule = new Map();
for (const v of found) {
  const k = v.id;
  if (!byRule.has(k)) byRule.set(k, { id: v.id, impact: v.impact, help: v.help, n: 0, where: new Set(), targets: new Set() });
  const e = byRule.get(k); e.n += v.n; e.where.add(v.where); v.targets.forEach(t => e.targets.size < 6 && e.targets.add(t));
}
const rows = [...byRule.values()].sort((a, b) => ['critical', 'serious', 'moderate', 'minor'].indexOf(a.impact) - ['critical', 'serious', 'moderate', 'minor'].indexOf(b.impact));
for (const r of rows) console.log(`  [${r.impact}] ${r.id} ×${r.n} — ${r.help}\n      in: ${[...r.where].slice(0, 5).join(', ')}${r.where.size > 5 ? ' …' : ''}\n      e.g. ${[...r.targets].slice(0, 3).join(' | ')}`);
fs.writeFileSync('tests/out/a11y-report.json', JSON.stringify(rows.map(r => ({ ...r, where: [...r.where], targets: [...r.targets] })), null, 1));
const bad = rows.filter(r => r.impact === 'critical' || r.impact === 'serious');
check('A1 no critical or serious accessibility violations', bad.length === 0, bad.map(r => `${r.id}×${r.n}`).join(', '));
check('A2 moderate/minor listed (informational)', true, rows.filter(r => !bad.includes(r)).map(r => `${r.id}×${r.n}`).join(', ') || 'none');
check('A zero network requests, no page errors', net.length === 0 && errors.length === 0, net.concat(errors).slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed  (report: tests/out/a11y-report.json)`);
process.exit(failed.length ? 1 : 0);
