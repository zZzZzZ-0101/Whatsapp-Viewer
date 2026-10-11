#!/usr/bin/env node
/* ============================================================
   README screenshots, made from a synthetic showcase chat.

   No real export is ever photographed: the chat below is written
   here, and its "photos" are gradients drawn on a canvas inside the
   page. Re-run after a visible UI change:

     npm run screenshots        → docs/images/*.png
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { openViewer, dropFiles, waitForChat, settle } from '../tests/e2e/harness.mjs';

const OUT = 'docs/images';
fs.mkdirSync(OUT, { recursive: true });

let clock = 0;
const day = d => `${d}/3/2026`;
const at = (d, hm, who, body) => `[${day(d)}, ${hm}:00] ${who}${who ? ': ' : ''}${body}`;
const A = 'Alex Tan', M = 'Mei Ling';
const LINES = [
  at(1, '08:00', '', '‎Messages and calls are end-to-end encrypted. Only people in this chat can read, listen to, or share them.'),
  at(1, '19:02', A, 'Made it to the coast 🌊 the sunset tonight is unreal'),
  at(1, '19:02', A, '‎<attached: 00000001-PHOTO-2026-03-01-19-02-10.jpg>'),
  at(1, '19:02', A, '‎<attached: 00000002-PHOTO-2026-03-01-19-02-11.jpg>'),
  at(1, '19:02', A, '‎<attached: 00000003-PHOTO-2026-03-01-19-02-12.jpg>'),
  at(1, '19:05', M, 'Wow!! Save me a seat next time'),
  at(1, '19:06', M, '🥹'),
  at(1, '19:20', A, '‎Missed voice call'),
  at(1, '19:31', M, 'Sorry, was on the train — call you in 10?'),
  at(1, '19:42', M, '‎Voice call, 18 min'),
  at(2, '09:15', A, 'Dinner on Friday? Picking a place:'),
  at(2, '09:15', A, 'POLL:\nWhere should we eat?\nOPTION: The noodle place (2 votes)\nOPTION: Sushi bar (1 vote)\nOPTION: Cook at home (0 votes)'),
  at(2, '09:40', M, '> Dinner on Friday? Picking a place:\nNoodles, always noodles 🍜'),
  at(2, '18:58', A, 'Location: https://maps.google.com/?q=1.28967,103.85007'),
  at(2, '18:59', A, 'Here — by the river, look for the blue lanterns'),
  at(2, '19:03', M, 'On my way ❤️'),
  at(2, '23:10', M, 'Thank you for tonight. Best evening in ages'),
  at(2, '23:12', A, 'Same. Let\'s not wait another year 😊'),
];
for (let d = 3; d <= 28; d++) for (let k = 0; k < 6; k++) {
  const who = (d + k) % 2 ? A : M;
  LINES.push(at(d, `${String(8 + k * 2).padStart(2, '0')}:${String(10 + d).padStart(2, '0')}`, who,
    ['good morning ☀️', 'how did the interview go?', 'it went well I think!', 'proud of you', 'movie later?', 'yes please 🍿', 'miss you', 'see you soon'][(d * 6 + k) % 8]));
}

const { browser, page } = await openViewer({ viewport: { width: 1280, height: 800 } });

// Synthetic "photos": soft gradients drawn in the page.
const photos = await page.evaluate(() => {
  const palettes = [['#ff9a8b', '#ff6a88', '#2b2d6e'], ['#fbd786', '#f7797d', '#3a1c71'], ['#a1c4fd', '#c2e9fb', '#1e3c72']];
  return palettes.map(([a, b, c]) => {
    const cv = document.createElement('canvas'); cv.width = 800; cv.height = 600;
    const g = cv.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 600); gr.addColorStop(0, a); gr.addColorStop(0.55, b); gr.addColorStop(1, c);
    g.fillStyle = gr; g.fillRect(0, 0, 800, 600);
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.arc(560, 330, 70, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 420, 800, 180);
    return cv.toDataURL('image/png').split(',')[1];
  });
});

await dropFiles(page, [
  { name: '_chat.txt', data: Buffer.from(LINES.join('\n') + '\n') },
  ...photos.map((b64, i) => ({ name: `0000000${i + 1}-PHOTO-2026-03-01-19-02-1${i}.jpg`, data: Buffer.from(b64, 'base64') })),
]);
await waitForChat(page, { timeout: 60000 });
await settle(page, 400);
await page.evaluate(() => { if (typeof navigateTo === 'function') navigateTo(1); });
await settle(page, 800);
await page.screenshot({ path: path.join(OUT, 'chat.png') });

// Dark theme, scrolled to the poll / location / call cards.
await page.evaluate(() => { settings.theme = 'dark'; applySettings(settings); navigateTo(11); });
await settle(page, 800);
await page.screenshot({ path: path.join(OUT, 'chat-dark.png') });
await page.evaluate(() => { settings.theme = 'bright'; applySettings(settings); });

// "Today" a year after the synthetic chat, so On this day has something to show.
await page.clock.setFixedTime(new Date(2027, 2, 14, 10, 0, 0));
await page.evaluate(() => openAnalytics('today'));
await page.waitForSelector('.an-card', { timeout: 60000 });
await settle(page, 800);
await page.screenshot({ path: path.join(OUT, 'memories.png') });
await browser.close();

// Phone.
{
  const { browser: b, page: p } = await openViewer({ viewport: { width: 390, height: 844 } });
  await dropFiles(p, [
    { name: '_chat.txt', data: Buffer.from(LINES.join('\n') + '\n') },
    ...photos.map((b64, i) => ({ name: `0000000${i + 1}-PHOTO-2026-03-01-19-02-1${i}.jpg`, data: Buffer.from(b64, 'base64') })),
  ]);
  await waitForChat(p, { timeout: 60000 });
  await settle(p, 400);
  await p.evaluate(() => navigateTo(1));
  await settle(p, 800);
  await p.screenshot({ path: path.join(OUT, 'phone.png') });
  await b.close();
}
console.log('screenshots →', OUT, fs.readdirSync(OUT).join(', '));
