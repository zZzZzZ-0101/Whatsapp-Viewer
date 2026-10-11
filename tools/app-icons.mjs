#!/usr/bin/env node
/* ============================================================
   App icons for the installable app (app/): the panda mascot on the
   bamboo green, as icon.svg plus icon-192.png / icon-512.png rendered in
   Chromium. The mascot comes from the viewer itself (mascotSVG), so the
   icon always matches the landing page. Run: npm run app:icons
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { openViewer } from '../tests/e2e/harness.mjs';

const { browser, page } = await openViewer({ viewport: { width: 600, height: 600 } });
const inner = await page.evaluate(() => mascotSVG('bamboo', 100, false));
// Maskable: the mascot stays inside the central 64 % safe zone.
const body = inner.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '').replace(/ class="[^"]*"/g, '');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#4F8A66"/><g transform="translate(96 104) scale(3.2)">${body}</g></svg>\n`;
fs.writeFileSync(path.join('app', 'icon.svg'), svg);
for (const size of [192, 512]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: path.join('app', `icon-${size}.png`), omitBackground: true });
}
await browser.close();
console.log('app icons → app/icon.svg, icon-192.png, icon-512.png');
