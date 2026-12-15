#!/usr/bin/env node
/* ============================================================
   Emoji: Google's Noto Color Emoji, built into the file (Lai, 2026-10-17:
   "the emoji just uses the Noto one"; styles/14-noto-emoji.css, made by
   tools/noto-emoji.mjs). Chrome / Edge / Firefox draw it; Safari skips it
   (COLRv1) and keeps its own — not testable here.

     E1  the font is in the file (a data: URL, nothing fetched), emoji only
         (its range starts at U+2000), first in every font stack, and loads
         only once an emoji is on screen
     E2  a chat's emoji are drawn by it: 🐷, a skin tone, a family (ZWJ), a
         flag; letters, digits, #, © and Chinese are not
     E3  the file stays a single file of a sensible size; the licence is in
         the repository
     E4  zero network requests, no page errors

   Usage: node tests/e2e/emoji.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { openViewer, loadFixture, settle, makeChecker, VIEWER } from './harness.mjs';

const { results, check } = makeChecker();
const OUT = 'tests/out/fx-emoji';
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(OUT + '/_chat.txt', ['[01/03/2026, 10:00:00] Ann Lee: 🐷 our little pig', '[01/03/2026, 10:01:00] Bo Chen: haha 😂 ❤️ 👍🏽 👨‍👩‍👧 🇸🇬', '[01/03/2026, 10:02:00] Ann Lee: abc 123 # © 你好'].join('\n') + '\n');

const html = fs.readFileSync(VIEWER, 'utf8');
const { browser, page, net, errors } = await openViewer();
const face = () => page.evaluate(() => {
  const f = [...document.fonts].find(x => x.family.replace(/"/g, '') === 'WV Noto Emoji');
  return f ? { status: f.status, range: f.unicodeRange } : null;
});

console.log('\nE1  built in, emoji only, loaded when needed');
const before = await face();
const lowest = before ? Math.min(...before.range.split(',').map(r => parseInt(r.trim().replace(/^U\+/i, '').split('-')[0], 16))) : 0;
check('E1 the font is embedded as a data: URL (no web address) with tech(color-COLRv1)', /font-family: "WV Noto Emoji";[\s\S]{0,600}src: url\(data:font\/woff2;base64,[A-Za-z0-9+/=]{1000000,}\) format\("woff2"\) tech\(color-COLRv1\)/.test(html) && !/url\(https?:[^)]*woff/.test(html), '');
check(`E1 emoji only: its range starts at U+${lowest.toString(16).toUpperCase()} (letters, digits, ©, ® are below U+2000)`, !!before && lowest >= 0x2000, JSON.stringify(before && before.range.slice(0, 60)));
check('E1 nothing loaded before an emoji is on screen', !!before && before.status === 'unloaded', JSON.stringify(before && before.status));
const stacks = await page.evaluate(() => Object.values(FONT_STACKS).every(s => s.startsWith('"WV Noto Emoji",')));
check('E1 first in every font stack (system and serif)', stacks, '');

console.log('\nE2  the chat\'s emoji are Noto; the text is not');
await loadFixture(page, OUT);
await settle(page, 600);
const e2 = await page.evaluate(async () => {
  const c = document.createElement('canvas').getContext('2d');
  const w = (font, s) => { c.font = font; return c.measureText(s).width; };
  await document.fonts.load('40px "WV Noto Emoji"', '🐷');
  return {
    msg: getComputedStyle(document.querySelector('.msg-text')).fontFamily.slice(0, 20),
    text: [w('40px "WV Noto Emoji", serif', 'abc123#©你好'), w('40px serif', 'abc123#©你好')],
    has: ['🐷', '👍🏽', '👨‍👩‍👧', '🇸🇬'].map(s => document.fonts.check('40px "WV Noto Emoji"', s)),
  };
});
const after = await face();
check('E2 with emoji on screen the font is loaded and the messages use it', after && after.status === 'loaded' && /^"?WV Noto Emoji/.test(e2.msg), JSON.stringify({ after: after && after.status, msg: e2.msg }));
check('E2 🐷, a skin tone, a family and a flag are in it', e2.has.every(Boolean), JSON.stringify(e2.has));
check('E2 letters, digits, #, © and Chinese are drawn by the text font', Math.abs(e2.text[0] - e2.text[1]) < 0.01, JSON.stringify(e2.text));

console.log('\nE3  one file, a sensible size, the licence kept');
const mb = Buffer.byteLength(html) / 1048576;
// ≤ 8 MB since 2026-12-15 (was 4.5): the Chinese word dictionary (jieba, MIT, 2.16 MB) is
// embedded for Memories — Lai: "哪怕这个是 20 MB，对我来说也是可以接受的". Still one file; the
// bound keeps a sensible size checked.
check(`E3 the viewer is one file of ${mb.toFixed(1)} MB (≤ 8 MB)`, mb <= 8, String(mb));
check('E3 the font\'s licence (SIL OFL 1.1) is in the repository', /SIL Open Font License/.test(fs.readFileSync('docs/licences/OFL-Noto-Color-Emoji.txt', 'utf8')), '');
check('E3 the Chinese dictionary\'s licence (jieba, MIT) is in the repository', /MIT License/.test(fs.readFileSync('docs/licences/MIT-jieba.txt', 'utf8')), '');

check('E4 zero network requests', net.length === 0, net.join(', '));
check('E4 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
