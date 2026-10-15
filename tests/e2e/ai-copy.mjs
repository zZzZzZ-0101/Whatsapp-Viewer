#!/usr/bin/env node
/* ============================================================
   Copy for AI — Step 0 of docs/AI_BRIDGE.md (real Chromium).
   A synthetic chat; every name, address and number here is made up.

     C1  the message menu has "Copy for AI…"; the preview shows this message
         and the ones around it, with no name (full or first), e-mail,
         phone digits, link digits, place, contact card or file name
     C2  unticking "Hide names" shows the names; e-mails, phones, places
         stay hidden
     C3  Copy puts exactly the previewed text on the clipboard — including
         the reader's own edit — and closes; nothing is kept afterwards
     C4  the search panel copies its results; more than 2,000 are cut and
         the dialog says so
     C5  a 240,000-character message is cut at 200,000 on whole characters
     C6  Memories → On this day → "Copy this day for AI…" copies that day
     C7  keyboard: focus stays in the dialog, Esc closes it, B does nothing
         while it is open; the dialog in Chinese
     C8  zero network requests, no page errors

   Usage: node tests/e2e/ai-copy.mjs     (exit 1 on any failure)
   ============================================================ */
import { openViewer, dropFiles, waitForChat, settle, makeChecker } from './harness.mjs';

const { results, check } = makeChecker();
const { browser, page, net, errors } = await openViewer();
await page.evaluate(() => {
  window.__clip = null;
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async s => { window.__clip = s; } }, configurable: true });
});

// ---- the synthetic chat ----
const pad = n => String(n).padStart(2, '0');
const line = (d, h, mi, who, body) => `[${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}, ${h}:${pad(mi)}:00] ${who}: ${body}`;
const A = 'Alex Tan', M = 'Mei Ling';
const L = [];
const base = new Date(2024, 0, 15);
const day = k => new Date(base.getFullYear(), base.getMonth(), base.getDate() + k);
L.push(line(day(0), 9, 0, A, 'Morning! Did you sleep well?'));
L.push(line(day(0), 9, 1, A, 'Hi Mei, my mail is alex.tan@example.org and my number is +65 9123 4567'));
L.push(line(day(0), 9, 2, M, 'See you at https://example.com/booking/98765 Alex'));
L.push(line(day(0), 9, 3, A, '‎Location: https://maps.google.com/?q=1.3521,103.8198'));
L.push(line(day(0), 9, 4, M, 'This message was deleted'));
L.push(line(day(0), 9, 5, A, '‎<attached: 00000012-PHOTO-2024-01-15-09-05-00.jpg>'));
L.push(line(day(0), 9, 6, M, '‎<attached: 00000013-Alex Tan.vcf>'));
L.push(line(day(0), 9, 7, M, 'Ok see you there'));
for (let i = 0; i < 2100; i++) L.push(line(day(1 + Math.floor(i / 50)), 10 + Math.floor((i % 50) / 10), i % 10, i % 2 ? A : M, 'hello number ' + i));
const FAM = '👨‍👩‍👧';
L.push(line(day(60), 8, 0, A, 'LONGONE ' + FAM.repeat(30000)));
// A day exactly one year before today, for "On this day".
const now = new Date(), ago = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
L.push(line(ago, 20, 0, M, 'A year ago today we said this'));
L.push(line(ago, 20, 1, A, 'and this, Mei'));
await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(L.join('\n') + '\n') }]);
await waitForChat(page, { timeout: 60000 });
await settle(page, 800);

const LEAKS = ['Alex Tan', 'Mei Ling', 'Alex', 'Mei', 'alex.tan@example.org', '9123', '4567', '98765', '1.3521', '103.8198', 'PHOTO-2024', '00000013'];
const leaks = s => LEAKS.filter(x => new RegExp(`(?<![\\p{L}\\p{N}])${x.replace(/[.+]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(s));
const dlg = () => page.evaluate(() => ({ open: $('ai-modal').classList.contains('open'), text: $('ai-text').value, size: $('ai-size').textContent, what: $('ai-what').textContent }));

// C1 — from the message menu, by real right-click.
console.log('\nC1  the message menu');
const idx = await page.evaluate(() => state.messages.findIndex(m => (m.text || '').startsWith('Hi Mei')));
await page.evaluate(async i => { await navigateTo(i); }, idx);
await settle(page, 400);
const row = await page.$(`.msg-row[data-msg-idx="${idx}"] .msg-text`);
await row.click({ button: 'right' });
await settle(page, 200);
const item = await page.$$eval('#msg-menu button', bs => bs.map(b => b.textContent));
await page.click('#msg-menu button:has-text("Copy for AI")');
await settle(page, 300);
const d1 = await dlg();
check('C1 the menu has "Copy for AI…" and it opens the preview', item.some(s => s.includes('Copy for AI')) && d1.open, JSON.stringify(item));
check('C1 the preview holds this message and its neighbours, as Person A / B, with placeholders',
  /Person [AB]: Hi Person [AB], my mail is name@example\.com and my number is \+00 0000 0000/.test(d1.text) && d1.text.includes('Morning!') && d1.text.includes('<location>') && d1.text.includes('<deleted message>') && d1.text.includes('<photo>') && d1.text.includes('<contact card>'),
  d1.text.split('\n').slice(0, 10).join(' ⏎ '));
check('C1 no name (full or first), e-mail, phone, link digits, place or file name', leaks(d1.text).length === 0, leaks(d1.text).join(', '));

// C2 — names shown when unticked; the rest still hidden.
console.log('\nC2  "Hide names" off');
await page.click('#ai-names');
const d2 = await dlg();
check('C2 unticked: the names are shown, e-mail / phone / place / file names still hidden',
  d2.text.includes('Alex Tan: Hi Mei') && !d2.text.includes('alex.tan@example.org') && !d2.text.includes('9123') && !d2.text.includes('1.3521') && !d2.text.includes('00000013'),
  d2.text.split('\n').slice(2, 6).join(' ⏎ '));
await page.click('#ai-names');

// C3 — Copy copies exactly what is shown, with the reader's edit.
console.log('\nC3  Copy');
await page.click('#ai-text');
await page.keyboard.press('Control+End');
await page.keyboard.type('\nMy own note.');
const shown = (await dlg()).text;
await page.click('#ai-copy');
await settle(page, 300);
const c3 = await page.evaluate(() => ({ clip: window.__clip, open: $('ai-modal').classList.contains('open'), left: $('ai-text').value }));
check('C3 the clipboard gets exactly the previewed text, the reader\'s edit included', c3.clip === shown && shown.endsWith('My own note.'), String(c3.clip).slice(-40));
check('C3 the dialog closes and keeps nothing', !c3.open && c3.left === '', JSON.stringify({ open: c3.open, left: c3.left.length }));

// C4 — search results, cut at 2,000.
console.log('\nC4  search results');
await page.fill('#search-input', 'hello number');
await page.waitForFunction(() => state.matches.length >= 2100, null, { timeout: 15000 });
await settle(page, 600);
const spVisible = await page.evaluate(() => !$('sp-ai').hidden);
await page.click('#sp-ai');
await settle(page, 300);
const d4 = await dlg();
const n4 = d4.text.split('\n').filter(l => / hello number /.test(l)).length;
check('C4 "Copy these results for AI…" is in the search panel', spVisible, '');
check('C4 2,100 results → 2,000 copied, and the dialog says it was cut', n4 === 2000 && /Cut short/.test(d4.size) && /2,100/.test(d4.size), `${n4} lines · ${d4.size}`);
await page.click('#ai-cancel');
await page.fill('#search-input', '');
await settle(page, 300);

// C5 — a huge message: 200,000 characters, whole characters only.
console.log('\nC5  a 240,000-character message');
const c5 = await page.evaluate(() => {
  const i = state.messages.findIndex(m => (m.text || '').startsWith('LONGONE'));
  const x = aiExcerpt([i]);
  const broken = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|‍$/.test(x.text);
  return { chars: x.chars, cut: x.cut, broken, tail: [...new Intl.Segmenter().segment(x.text)].pop().segment };
});
check('C5 cut at ≤ 200,000 characters, on a whole emoji, and marked as cut', c5.chars <= 200000 && c5.chars > 199000 && c5.cut && !c5.broken && c5.tail === '👨‍👩‍👧', JSON.stringify(c5));

// C6 — a day in Memories.
console.log('\nC6  On this day');
await page.evaluate(() => openAnalytics('today'));
await page.waitForSelector('#analytics [data-mem-ai-day]', { timeout: 15000 });
await page.click('#analytics [data-mem-ai-day]');
await settle(page, 300);
const d6 = await dlg();
check('C6 "Copy this day for AI…" copies exactly that day, over Memories', d6.open && d6.text.includes('A year ago today we said this') && d6.text.includes('and this, Person') && !d6.text.includes('hello number') && leaks(d6.text).length === 0,
  d6.text.split('\n').slice(0, 5).join(' ⏎ '));

// C7 — keyboard, B, Esc, Chinese.
console.log('\nC7  keyboard and Chinese');
for (let k = 0; k < 8; k++) await page.keyboard.press('Tab');
const inside = await page.evaluate(() => $('ai-modal').contains(document.activeElement));
await page.evaluate(() => document.activeElement && document.activeElement.blur());
const bm0 = await page.evaluate(() => Object.keys(state.chatMeta.bookmarks || {}).length);
await page.keyboard.press('b');
await settle(page, 150);
const bm1 = await page.evaluate(() => Object.keys(state.chatMeta.bookmarks || {}).length);
await page.keyboard.press('Escape');
await settle(page, 200);
const afterEsc = await page.evaluate(() => ({ ai: $('ai-modal').classList.contains('open'), mem: $('analytics').classList.contains('open') }));
check('C7 Tab stays inside the dialog; B does nothing while it is open', inside && bm1 === bm0, JSON.stringify({ inside, bm0, bm1 }));
check('C7 Esc closes the dialog first (Memories stays open under it)', !afterEsc.ai && afterEsc.mem, JSON.stringify(afterEsc));
await page.evaluate(() => closeAnalytics());
const zh = await page.evaluate(() => {
  setLanguage('zh');
  openAiCopy(aiAround(5), t('ai.whatAround'));
  const r = { title: $('ai-title').textContent, copy: $('ai-copy').textContent, head: $('ai-text').value.split('\n')[0], what: $('ai-what').textContent };
  closeAiCopy(); setLanguage('en');
  return r;
});
check('C7 the dialog and the copied header in Chinese', zh.title === '复制给 AI' && zh.copy === '复制' && zh.head.startsWith('一段导出的 WhatsApp 聊天') && zh.what.includes('前后'), JSON.stringify(zh));

check('C8 zero network requests', net.length === 0, net.join(', '));
check('C8 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
