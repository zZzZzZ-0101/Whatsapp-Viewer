#!/usr/bin/env node
/* ============================================================
   README screenshots, made from synthetic showcase chats.

   No real export is ever photographed: the chats below are written here
   (two friends and a cat called Mochi, plus a family group), and their
   "photos" are gradients drawn on a canvas inside the page. Re-run after a
   visible UI change:

     npm run screenshots        → docs/images/*.png
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { openViewer, dropFiles, waitForChat, settle } from '../tests/e2e/harness.mjs';

const OUT = 'docs/images';
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.png')) fs.unlinkSync(path.join(OUT, f));

const A = 'Alex Tan', M = 'Mei Ling';
const at = (y, mo, d, hm, who, body) => `[${d}/${mo}/${y}, ${hm}:00] ${who}${who ? ': ' : ''}${body}`;
const LINES = [at(2025, 1, 4, '08:00', '', '‎Messages and calls are end-to-end encrypted. Only people in this chat can read, listen to, or share them.')];
// Fifteen months of small talk, busier in some months than others (the river shows it).
const TALK = [
  [A, 'did you feed Mochi or is she lying to me again'], [M, 'she is lying. she had TWO breakfasts'], [A, 'that cat has a better social life than me'],
  [M, 'noodles tonight?'], [A, 'is the sky blue'], [M, 'running 5 min late 🏃'], [A, 'so… 20 min then'], [M, 'rude. accurate, but rude'],
  [A, 'the plant you gave me is still alive 🌱'], [M, 'proud of you both'], [A, 'good morning ☀️'], [M, 'morning! coffee first, words later ☕'],
  [A, 'how did the interview go?'], [M, 'I think they liked me!!'], [A, 'obviously'], [M, 'movie later? 🍿'], [A, 'only if it has a cat in it'],
];
const BUSY = [1, 2, 1, 3, 2, 1, 4, 2, 1, 2, 5, 3, 2, 3, 6];   // per month, Jan 2025 → Mar 2026
let n = 0;
BUSY.forEach((w, k) => {
  const y = 2025 + Math.floor(k / 12), mo = (k % 12) + 1;
  for (let d = 1; d <= 27; d += 3) for (let j = 0; j < w; j++) {
    const [who, body] = TALK[n++ % TALK.length];
    LINES.push(at(y, mo, d, `${String(8 + j * 2).padStart(2, '0')}:${String(10 + d).padStart(2, '0')}`, who, body));
  }
});
// The showcase days (the screenshots open on these).
LINES.push(
  at(2026, 3, 28, '18:40', A, 'Made it to the coast 🌊 the sunset tonight is unreal'),
  at(2026, 3, 28, '18:41', A, '‎<attached: 00000001-PHOTO-2026-03-28-18-41-10.jpg>'),
  at(2026, 3, 28, '18:41', A, '‎<attached: 00000002-PHOTO-2026-03-28-18-41-11.jpg>'),
  at(2026, 3, 28, '18:41', A, '‎<attached: 00000003-PHOTO-2026-03-28-18-41-12.jpg>'),
  at(2026, 3, 28, '18:41', A, '‎<attached: 00000004-PHOTO-2026-03-28-18-41-13.jpg>'),
  at(2026, 3, 28, '18:41', A, '‎<attached: 00000005-PHOTO-2026-03-28-18-41-14.jpg>'),
  at(2026, 3, 28, '18:45', M, 'Wow!! Save me a seat next time'),
  at(2026, 3, 28, '18:46', M, '🥹'),
  at(2026, 3, 28, '19:20', A, '‎Missed voice call'),
  at(2026, 3, 28, '19:31', M, 'Sorry, was on the train — call you in 10?'),
  at(2026, 3, 28, '19:42', M, '‎Voice call, 18 min'),
  at(2026, 3, 29, '09:15', A, 'Dinner on Friday? Picking a place:'),
  at(2026, 3, 29, '09:15', A, 'POLL:\nWhere should we eat?\nOPTION: The noodle place (2 votes)\nOPTION: Sushi bar (1 vote)\nOPTION: Cook at home (0 votes)'),
  at(2026, 3, 29, '09:40', M, 'Noodles, always noodles 🍜 *non-negotiable*'),
  at(2026, 3, 29, '18:58', A, 'Location: https://maps.google.com/?q=1.28967,103.85007'),
  at(2026, 3, 29, '18:59', A, 'Here — by the river, look for the blue lanterns'),
  at(2026, 3, 29, '19:03', M, 'On my way ❤️'),
  at(2026, 3, 29, '23:10', M, 'Thank you for tonight. Best evening in ages'),
  at(2026, 3, 29, '23:12', A, 'Same. Let\'s not wait another year 😊'),
);
const GROUP = [
  '[2/2/2025, 09:00:00] Dad: Family dinner Sunday, who is in?', '[2/2/2025, 09:04:00] Mum: Me obviously, I am cooking', '[2/2/2025, 09:05:00] Alex Tan: in 🙋',
  '[2/2/2025, 09:06:00] Jo: in if there is dessert', '[3/3/2026, 20:00:00] Mum: Who took the good scissors', '[3/3/2026, 20:01:00] Jo: define "took"',
];

const photosIn = page => page.evaluate(() => {
  // Three clearly different scenes (a sunset, a night sky, a green hill), so
  // only the real copies below are "photos sent twice".
  const scene = k => {
    const cv = document.createElement('canvas'); cv.width = 800; cv.height = 600;
    const g = cv.getContext('2d');
    const sky = [['#ff9a8b', '#ff6a88', '#2b2d6e'], ['#0b1026', '#1b2a5a', '#3a4f8f'], ['#7fc8f8', '#bfe6ff', '#e8f6ff']][k];
    const gr = g.createLinearGradient(0, 0, 0, 600); gr.addColorStop(0, sky[0]); gr.addColorStop(0.55, sky[1]); gr.addColorStop(1, sky[2]);
    g.fillStyle = gr; g.fillRect(0, 0, 800, 600);
    if (k === 0) { g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.arc(560, 330, 70, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, 420, 800, 180); }
    if (k === 1) { g.fillStyle = '#fff'; for (let i = 0; i < 90; i++) g.fillRect((i * 97) % 800, (i * 53) % 380, 3, 3); g.fillStyle = '#f5f3ce'; g.beginPath(); g.arc(180, 140, 50, 0, Math.PI * 2); g.fill(); g.fillStyle = '#05070f'; g.fillRect(0, 470, 800, 130); }
    if (k === 2) { g.fillStyle = '#4caf50'; g.beginPath(); g.moveTo(0, 600); g.quadraticCurveTo(300, 280, 800, 520); g.lineTo(800, 600); g.fill(); g.fillStyle = '#ffd54f'; g.beginPath(); g.arc(650, 120, 60, 0, Math.PI * 2); g.fill(); }
    return cv;
  };
  window.__scene = scene;
  return [0, 1, 2].map(k => scene(k).toDataURL('image/png').split(',')[1]);
});
// "Photos sent twice": the first photo sent again (the same file), and the
// second one as a slightly darker copy (a look-alike the viewer only asks about).
const copiesIn = page => page.evaluate(() => {
  // The hill again, saved once more as a JPEG (what forwarding does): the same picture, not the same file.
  return [window.__scene(2).toDataURL('image/jpeg', 0.92).split(',')[1]];
});
async function setup(viewport, lang = 'en') {
  const v = await openViewer({ viewport });
  const { page } = v;
  if (lang !== 'en') await page.evaluate(l => setLanguage(l), lang);
  await page.evaluate(() => { settings.autoHideCopies = true; saveSettings(settings); });
  await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(GROUP.join('\n') + '\n') }]);
  await waitForChat(page, { timeout: 60000 });
  await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
  const photos = await photosIn(page);
  await dropFiles(page, [
    { name: '_chat.txt', data: Buffer.from(LINES.join('\n') + '\n') },
    ...photos.map((b64, i) => ({ name: `0000000${i + 1}-PHOTO-2026-03-28-18-41-1${i}.jpg`, data: Buffer.from(b64, 'base64') })),
    { name: '00000004-PHOTO-2026-03-28-18-41-13.jpg', data: Buffer.from(photos[1], 'base64') },
    { name: '00000005-PHOTO-2026-03-28-18-41-14.jpg', data: Buffer.from((await copiesIn(page))[0], 'base64') },
  ]);
  await waitForChat(page, { timeout: 60000 });
  await page.evaluate(async A => {
    const b = [...document.querySelectorAll('.who-note .who-btn')].find(x => x.textContent.includes(A)); if (b) b.click();
    // Two bookmarks, one with a note: ★ in the river, a card in This day.
    const i = state.messages.findIndex(m => (m.text || '').startsWith('Made it to the coast'));
    await toggleBookmark(i); state.chatMeta.bookmarks[i].note = 'the coast trip';
    await toggleBookmark(Math.floor(state.messages.length * 0.45));
    await dbPut(state.chatMeta);
  }, A);
  await page.waitForFunction(() => document.querySelectorAll('#tl-river .tl-bar').length > 0, null, { timeout: 15000 });
  // Let the photo-copies scan finish (it hides the sure copy and leaves a note).
  await page.waitForFunction(() => !!(state.chatMeta && state.chatMeta.copyScan), null, { timeout: 30000 }).catch(() => {});
  await settle(page, 600);
  await quiet(page);
  return v;
}
const shoot = (page, name, clip) => page.screenshot({ path: path.join(OUT, name), ...(clip ? { clip } : {}) });
// Notes and notices that would sit over the picture.
const quiet = page => page.evaluate(() => { for (const id of ['copy-note', 'copy-auto-note', 'link-note', 'kept-note']) document.getElementById(id)?.remove(); document.querySelector('.who-note')?.remove(); $('corr-toast').classList.remove('open'); });
const goTo = (page, text) => page.evaluate(async t => { const i = state.messages.findIndex(m => (m.text || '').startsWith(t)); await navigateTo(i, { block: 'start' }); }, text);

// Computer: the list, the chat, the river, This day.
{
  const { browser, page } = await setup({ width: 1440, height: 900 });
  await goTo(page, 'Made it to the coast'); await settle(page, 900);
  await page.click('#contact-info'); await settle(page, 900);
  await shoot(page, 'hero.png');
  // Dark, on the poll / location / call cards.
  await page.evaluate(() => { closeDayPanel(true); settings.theme = 'dark'; applySettings(settings); });
  await goTo(page, 'Dinner on Friday'); await settle(page, 900);
  await shoot(page, 'dark.png');
  await page.evaluate(() => { settings.theme = 'light'; applySettings(settings); });
  // Immersive reading.
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('f'); await settle(page, 700);
  await shoot(page, 'immersive.png');
  await page.keyboard.press('f'); await settle(page, 400);
  // ⌘K.
  await page.keyboard.press('Control+k'); await page.keyboard.type('2025-07'); await settle(page, 400);
  await shoot(page, 'cmdk.png');
  await page.keyboard.press('Escape'); await settle(page, 300);
  // Memories: on this day — "today" a year on, so it has something to show
  // (the clock is fixed only now: a frozen clock from the start upsets the
  // scroll timing the other shots rely on).
  await page.clock.setFixedTime(new Date(2027, 2, 29, 10, 0, 0));
  await page.evaluate(() => openAnalytics('today'));
  await page.waitForSelector('.an-card', { timeout: 60000 }); await settle(page, 900);
  await shoot(page, 'memories.png');
  // Numbers: what you say most (read on the device, then shown).
  await page.evaluate(() => openAnalytics('numbers'));
  await page.waitForFunction(() => document.querySelector('#st-say [data-st-tab]'), null, { timeout: 60000 });
  await page.evaluate(() => { const b = $('an-body'), c = $('st-say'); b.scrollTop = c.offsetTop - b.offsetTop - 140; }); await settle(page, 500);
  await shoot(page, 'numbers.png');
  // A year in review, on its busiest-day card.
  await page.evaluate(() => { yrOpen(memReviewYears()[0]); const k = _yr.cards.findIndex(c => c.includes('data-mem-day')); yrShow(Math.max(0, k)); });
  await settle(page, 700);
  await shoot(page, 'year.png');
  await page.evaluate(() => yrClose(true));
  await page.keyboard.press('Escape'); await settle(page, 400);
  // The river: several bookmarks in one month become one ★ with a number.
  await page.evaluate(async () => {
    const n = state.messages.length;
    for (const f of [0.62, 0.625, 0.63, 0.635, 0.64, 0.3]) await toggleBookmark(Math.floor(n * f));
    riverMarks();
  });
  await settle(page, 500);
  const tl = await page.$eval('#timeline-bar', e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top - 40, width: r.width, height: r.height + 40 }; });
  await shoot(page, 'river.png', tl);
  // Photos sent twice.
  await page.evaluate(() => openCopiesPanel('hidden'));
  await page.waitForFunction(() => !_cp.busy && $('copies-modal').classList.contains('open'), null, { timeout: 60000 }); await settle(page, 900);
  await shoot(page, 'copies.png');
  await page.keyboard.press('Escape'); await settle(page, 300);
  // Settings → Look, and the manual.
  await page.evaluate(() => { openSettings('look'); const p = document.querySelector('#settings-book .book-pages'); p.scrollTop = $('skin-grid').offsetTop - p.offsetTop - 60; }); await settle(page, 500);
  await shoot(page, 'settings.png');
  await page.evaluate(() => { closeSettings(); openInfoModal('welcome'); }); await settle(page, 500);
  await shoot(page, 'manual.png');
  await browser.close();
}
// The same in Chinese, for README.zh-CN.md.
{
  const { browser, page } = await setup({ width: 1440, height: 900 }, 'zh');
  await goTo(page, 'Made it to the coast'); await settle(page, 900);
  await page.click('#contact-info'); await settle(page, 900);
  await shoot(page, 'hero-zh.png');
  await page.evaluate(() => closeDayPanel(true));
  await page.evaluate(() => { openSettings('look'); const p = document.querySelector('#settings-book .book-pages'); p.scrollTop = $('skin-grid').offsetTop - p.offsetTop - 60; }); await settle(page, 500);
  await shoot(page, 'settings-zh.png');
  await page.evaluate(() => { closeSettings(); openInfoModal('welcome'); }); await settle(page, 500);
  await shoot(page, 'manual-zh.png');
  await page.evaluate(() => closeInfoModal());
  await page.clock.setFixedTime(new Date(2027, 2, 29, 10, 0, 0));
  await page.evaluate(() => openAnalytics('today'));
  await page.waitForSelector('.an-card', { timeout: 60000 }); await settle(page, 900);
  await shoot(page, 'memories-zh.png');
  await browser.close();
}
// Phone: the list first, then the chat.
{
  // The chat first, while its photos are still in the page (after a reload
  // only its kept text is there), then the list a reload opens on.
  const { browser, page } = await setup({ width: 390, height: 844 });
  await goTo(page, 'Made it to the coast'); await settle(page, 900);
  await shoot(page, 'phone-chat.png');
  await page.reload(); await page.waitForSelector('#recent-chats .rc-card'); await settle(page, 600);
  await quiet(page);
  await shoot(page, 'phone-list.png');
  await browser.close();
}
{
  const { browser, page } = await setup({ width: 390, height: 844 }, 'zh');
  await goTo(page, 'Made it to the coast'); await settle(page, 900);
  await quiet(page);
  await shoot(page, 'phone-chat-zh.png');
  await page.reload(); await page.waitForSelector('#recent-chats .rc-card'); await settle(page, 600);
  await quiet(page);
  await shoot(page, 'phone-list-zh.png');
  await browser.close();
}
console.log('screenshots →', OUT, fs.readdirSync(OUT).join(', '));
