#!/usr/bin/env node
/* ============================================================
   Appearance as three separate choices (Lai, 2026-10-14: "the themes and
   the skin and the 强调色 must work differently … each block chooses one,
   and together three decisions handle three separate things").

     theme   the surfaces      bright | light | clean | dark
     skin    the decoration    none | panda | pig
     accent  the colour        green, ten colours, bamboo | ink | sakura | peach

     A1  every old combined theme (v5) migrates to its three choices and
         looks EXACTLY as it did: every colour token, the pattern and its
         colour (tests/appearance-reference.json, captured from the file
         before the split)
     A2  an accent picked next to an old panda/pig theme is kept; an old
         backup's settings migrate the same way when imported
     A3  each choice changes only its own area: the skin never changes a
         colour, the theme never changes the skin or accent, the accent never
         changes the surfaces' theme or the pattern's presence
     A4  all 168 combinations stay readable: header text, chat text on the
         background and on your bubbles, accent text on cards — WCAG AA 4.5
     A5  Settings: three blocks, a click changes only its own choice, the
         pattern controls appear only with a skin, both languages
     A7  a theme switch changes every colour in the same frame: no
         background fades behind text that has already changed (2026-12-04:
         a button's text on its old background read at 1.24 : 1 for 0.15 s,
         and the CI accessibility audit caught it)
     A6  zero network requests, no page errors

   Usage: node tests/e2e/appearance.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { openViewer, makeChecker, fromMenu } from './harness.mjs';

const { results, check } = makeChecker();
const REF = JSON.parse(fs.readFileSync(new URL('../appearance-reference.json', import.meta.url), 'utf8'));
const OLD = {
  bamboo: ['light', 'panda', 'bamboo'], ink: ['light', 'panda', 'ink'], nightbamboo: ['dark', 'panda', 'bamboo'],
  sakura: ['light', 'pig', 'sakura'], peach: ['light', 'pig', 'peach'], strawberrynight: ['dark', 'pig', 'sakura'],
  bright: ['bright', 'none', 'default'], light: ['light', 'none', 'default'], clean: ['clean', 'none', 'default'], dark: ['dark', 'none', 'default'],
};
const { browser, page, net, errors } = await openViewer();
const KEY = await page.evaluate(() => SETTINGS_KEY);
const tokens = () => page.evaluate(names => { const cs = getComputedStyle(document.body); return Object.fromEntries(names.map(k => [k, cs.getPropertyValue(k).trim()])); }, REF.tokens);
const choice = () => page.evaluate(() => [settings.theme, settings.skin, settings.accent]);

// A1 — the old themes, migrated, look exactly as before.
console.log('\nA1  old themes migrate and look the same');
for (const [old, want] of Object.entries(OLD)) {
  await page.evaluate(([k, old]) => localStorage.setItem(k, JSON.stringify({ theme: old, accent: 'default', settingsVersion: 5 })), [KEY, old]);
  await page.reload();
  const got = await choice(), tok = await tokens();
  const diff = REF.tokens.filter(k => tok[k] !== REF.themes[old][k]);
  check(`A1 "${old}" → ${want.join(' + ')}, every colour and the pattern unchanged`,
    JSON.stringify(got) === JSON.stringify(want) && diff.length === 0,
    `got ${got.join(' + ')}${diff.length ? '; differs: ' + diff.slice(0, 4).map(k => `${k} ${String(REF.themes[old][k]).slice(0, 24)} → ${String(tok[k]).slice(0, 24)}`).join(', ') : ''}`);
}
// The very old default (v4 Bright) still becomes 竹林.
await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ theme: 'bright' })), KEY);
await page.reload();
check('A1 settings from before Phase 5 (Bright, the old default) become light + panda + bamboo', JSON.stringify(await choice()) === '["light","panda","bamboo"]', (await choice()).join(' + '));

// A2 — an accent the reader picked stays; backups migrate too.
console.log('\nA2  a chosen accent stays; old backups migrate');
await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ theme: 'sakura', accent: 'teal', settingsVersion: 5 })), KEY);
await page.reload();
check('A2 sakura + teal accent → light + pig + teal (the accent kept)', JSON.stringify(await choice()) === '["light","pig","teal"]', (await choice()).join(' + '));
const imported = await page.evaluate(() => { const s = sanitizeSettings({ theme: 'nightbamboo', accent: 'default', settingsVersion: 5 }); return [s.theme, s.skin, s.accent]; });
check('A2 an old backup\'s settings (night bamboo) migrate when imported', JSON.stringify(imported) === '["dark","panda","bamboo"]', imported.join(' + '));

// A3 — each choice changes only its own area.
console.log('\nA3  each choice changes only its own area');
const set = (t, sk, a) => page.evaluate(([t, sk, a]) => { settings.theme = t; settings.skin = sk; settings.accent = a; applySettings(settings); }, [t, sk, a]);
const COLOUR = REF.tokens.filter(k => !k.startsWith('--doodle'));
const colours = async () => { const t = await tokens(); return Object.fromEntries(COLOUR.map(k => [k, t[k]])); };
let skinOk = true, skinWhy = '';
for (const [t, a] of [['light', 'bamboo'], ['dark', 'sakura'], ['bright', 'default'], ['clean', 'blue']]) {
  await set(t, 'none', a); const c0 = await colours();
  for (const sk of ['panda', 'pig']) {
    await set(t, sk, a); const c1 = await colours();
    const d = COLOUR.filter(k => c0[k] !== c1[k]);
    if (d.length) { skinOk = false; skinWhy += `${t}/${a}/${sk}: ${d.join(' ')} `; }
  }
}
check('A3 the skin never changes a colour (4 themes × 2 skins)', skinOk, skinWhy);
let themeOk = true, themeWhy = '';
for (const sk of ['none', 'panda', 'pig']) for (const t of ['bright', 'light', 'clean', 'dark']) {
  await set(t, sk, 'peach');
  const r = await page.evaluate(() => ({ c: [settings.skin, settings.accent], pattern: !!document.documentElement.style.getPropertyValue('--doodle-tile'), cls: document.body.classList.contains('has-skin') }));
  if (r.c[0] !== sk || r.c[1] !== 'peach' || r.pattern !== (sk !== 'none') || r.cls !== (sk !== 'none')) { themeOk = false; themeWhy += `${sk}/${t} `; }
}
check('A3 the theme never changes the skin or the accent; the pattern follows the skin alone', themeOk, themeWhy);
let accOk = true, accWhy = '';
const surfaceClass = () => page.evaluate(() => ['theme-bright', 'theme-light', 'theme-clean', 'theme-dark', 'has-skin'].filter(c => document.body.classList.contains(c)).join(' '));
for (const t of ['bright', 'light', 'clean', 'dark']) {
  await set(t, 'panda', 'default'); const base = await surfaceClass(); const accent0 = (await tokens())['--accent'];
  for (const a of ['blue', 'amber', 'bamboo', 'ink', 'sakura', 'peach']) {
    await set(t, 'panda', a);
    const now = await surfaceClass(), acc = (await tokens())['--accent'];
    if (now !== base || acc === accent0) { accOk = false; accWhy += `${t}/${a}: ${now} accent ${acc} `; }
  }
}
check('A3 the accent changes the colour, never the theme or the skin', accOk, accWhy);

// A4 — every combination readable.
console.log('\nA4  every combination readable');
const combos = await page.evaluate(() => {
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bad = [];
  let n = 0;
  for (const t of THEME_KEYS) for (const sk of SKIN_KEYS) for (const a of ACCENT_KEYS) {
    settings.theme = t; settings.skin = sk; settings.accent = a; applySettings(settings); n++;
    const cs = getComputedStyle(document.body), g = k => _cssRgba(cs.getPropertyValue(k).trim());
    const card = g('--card-bg') || [255, 255, 255, 1];
    const pairs = [['header', '--hero-text', '--hero-bg'], ['chat', '--text', '--bg'], ['your bubbles', '--text', '--bubble-me'], ['accent on cards', '--accent-ink', '--card-bg']];
    for (const [what, fg, bg] of pairs) {
      const f = g(fg), b = g(bg);
      if (!f || !b) continue;
      const r = ratio(f, b[3] < 1 ? card : b);
      if (r < 4.5) bad.push(`${t}+${sk}+${a} ${what} ${r.toFixed(2)}`);
    }
  }
  return { n, bad };
});
check(`A4 all ${combos.n} combinations: header, chat, bubbles and accent text ≥ 4.5:1`, combos.n === 168 && combos.bad.length === 0, combos.bad.slice(0, 6).join(' | '));

// A5 — the Settings panel.
console.log('\nA5  Settings: three blocks');
await set('light', 'panda', 'bamboo');
await fromMenu(page, 'settings-btn');
await page.click('#st-tab-look');             // Settings in pages (2026-11-29): Theme · Skin · Accent are on Look
await page.waitForTimeout(200);
const clickTile = async sel => { const h = await page.$(sel); await h.scrollIntoViewIfNeeded(); await h.click(); await page.waitForTimeout(100); return choice(); };
const afterSkin = await clickTile('#skin-grid [data-skin="pig"]');
const afterTheme = await clickTile('#wp-grid [data-theme="dark"]');
const afterAccent = await clickTile('#accent-grid [data-accent="violet"]');
const afterNone = await clickTile('#skin-grid [data-skin="none"]');
const rowHidden = await page.evaluate(() => $('doodle-row').hidden);
const active = await page.evaluate(() => ['#wp-grid', '#skin-grid', '#accent-grid'].map(g => [...document.querySelectorAll(g + ' .theme-tile.active')].length));
check('A5 each click changes only its own choice',
  JSON.stringify(afterSkin) === '["light","pig","bamboo"]' && JSON.stringify(afterTheme) === '["dark","pig","bamboo"]' &&
  JSON.stringify(afterAccent) === '["dark","pig","violet"]' && JSON.stringify(afterNone) === '["dark","none","violet"]',
  JSON.stringify([afterSkin, afterTheme, afterAccent, afterNone]));
check('A5 one tile active in each block; the pattern controls hidden without a skin', JSON.stringify(active) === '[1,1,1]' && rowHidden === true, JSON.stringify({ active, rowHidden }));
const labels = await page.evaluate(() => { setLanguage('zh'); const l = ['#skin-grid [data-skin="panda"]', '#accent-grid [data-accent="sakura"]'].map(s => document.querySelector(s).textContent.trim()); setLanguage('en'); return l; });
check('A5 the new choices are named in Chinese too', JSON.stringify(labels) === '["熊猫","樱花"]', JSON.stringify(labels));

// A7: the frame after a switch already shows the final colours.
{
  const lag = [];
  for (const [from, to] of [['dark/none/default', 'light/pig/sakura'], ['light/pig/sakura', 'bright/none/default'], ['bright/none/default', 'dark/pig/teal']]) {
    lag.push(await page.evaluate(async ([from, to]) => {
      const set = c => { const [th, sk, a] = c.split('/'); settings.theme = th; settings.skin = sk; settings.accent = a; applySettings(settings); };
      // Real buttons and notes in the page, shown, as the chat shows them.
      const box = document.createElement('div'); box.className = 'media-note'; box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999';
      box.innerHTML = '<span>note</span><button class="pm-btn" type="button">Not now</button><button class="pm-btn primary" type="button">Show</button>';
      document.body.appendChild(box);
      set(from);
      await new Promise(r => setTimeout(r, 400));
      set(to);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const els = [...document.querySelectorAll('body, body *')].filter(e => e.getClientRects().length);
      const snap = () => els.map(e => { const c = getComputedStyle(e); return c.color + '|' + c.backgroundColor + '|' + c.borderTopColor; });
      const a = snap();
      await new Promise(r => setTimeout(r, 700));
      const b = snap();
      const diff = els.filter((e, i) => a[i] !== b[i]).map(e => (e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]));
      box.remove();
      return `${from} → ${to}: ${diff.length}${diff.length ? ' (' + [...new Set(diff)].slice(0, 5).join(', ') + ')' : ''}`;
    }, [from, to]));
  }
  check('A7 a theme switch changes every colour in the same frame (no fading background behind new text)', lag.every(l => / 0$/.test(l)), lag.join(' · '));
}

check('A6 zero network requests, no page errors', net.length === 0 && errors.length === 0, net.concat(errors).slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
