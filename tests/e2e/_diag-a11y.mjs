import fs from 'node:fs';
import { createRequire } from 'node:module';
import { openViewer, loadFixture, settle } from './harness.mjs';
const require = createRequire(import.meta.url);
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const FX = 'tests/out/fx-phone-group';
const { browser, page } = await openViewer();
await page.evaluate(() => { settings.theme='light'; settings.skin='panda'; settings.accent='bamboo'; applySettings(settings); });
await loadFixture(page, FX);
await page.addScriptTag({ content: AXE });
await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
await settle(page, 600);
const t0 = Date.now();
await page.waitForSelector('#copy-note', { timeout: 15000 }).then(() => console.log('copy-note after', Date.now() - t0, 'ms')).catch(() => console.log('no copy-note'));
for (const c of ['light/pig/sakura', 'light/panda/ink', 'light/pig/sakura', 'dark/pig/sakura', 'bright/none/default']) {
  const [th, sk, a] = c.split('/');
  await page.evaluate(([th, sk, a]) => { settings.theme = th; settings.skin = sk; settings.accent = a; applySettings(settings); }, [th, sk, a]);
  for (const w of [0, 60, 1000]) {
    await page.waitForTimeout(w);
    const r = await page.evaluate(async () => { const el = document.getElementById('copy-note'); if (!el) return 'none';
      const res = await axe.run(el, { runOnly: ['color-contrast'] }); return res.violations.map(v => v.nodes.map(n => n.any[0]?.message?.slice(0, 140)).join(' | ')).join(' ') || 'ok';
    });
    const cs = await page.evaluate(() => { const b = document.querySelector('#copy-note .pm-btn'); if (!b) return ''; const s = getComputedStyle(b); return s.color + ' on ' + s.backgroundColor; });
    console.log(c, 'after', w, ':', r, '·', cs);
  }
}
await browser.close();
