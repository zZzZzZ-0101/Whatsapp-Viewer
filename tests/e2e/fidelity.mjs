#!/usr/bin/env node
/* ============================================================
   test:fidelity — the chat reads as WhatsApp shows it (2026-11-24, Lai:
   "@someone is a function, not text"; "bold is what they typed")

     F1  formatting: *bold*, _italic_, ~strike~, ```mono```, `inline code`,
         nesting; and what must stay as typed (snake_case, 2*3*4, a price
         with *, a link with underscores)
     F2  WhatsApp's 2024 blocks: "* " / "- " bullets, "1. " numbers, "> "
         quotes — alone, between lines, with formatting inside
     F3  @mentions: iPhone's isolated names (@⁨Name⁩), plain names (the
         longest participant name wins, "@Bob" is not "@Bo"), phone numbers,
         a non-contact (~ Name), punctuation after it, an e-mail is not one,
         an unknown isolated name is still a mention, the reader's own name
         for the person is shown, inside bold; a tap opens that person
     F4  people: "~ Name" (not in the exporter's contacts) shows the ~ muted
         and its avatar letter is the name's, not "~"; a username (@name)
         likewise
     F5  round video notes (PTV files) are drawn round
     F6  search finds a mentioned name; zero network requests, no errors
     F7  a very long message folds with "Read more" (as WhatsApp); a tap
         shows it all; a search hit in the folded part unfolds it

   Usage: node tests/e2e/fidelity.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { openViewer, loadFixture, settle, makeChecker } from './harness.mjs';

const { results, check } = makeChecker();
const FX = 'tests/out/fx-fidelity';
{
  fs.rmSync(FX, { recursive: true, force: true }); fs.mkdirSync(FX, { recursive: true });
  const at = (m, s = 0) => `[06/01/2026, 10:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}]`;
  const L = [
    `${at(0)} Ana Lee: ‎Ana Lee created group "Picnic"`,
    `${at(1)} Ana Lee: hello everyone`,
    `${at(2)} Bo: hi Ana`,
    `${at(3)} +65 9123 4567: hi from my number`,
    `${at(4)} ~ Lai Zzz: hi, I'm new here`,
    `${at(5)} @lai.user: hi with a username`,
    `${at(6)} Bo: @⁨Ana Lee⁩ are you bringing the cake?`,
    `${at(7)} Ana Lee: @6591234567 can you drive?`,
    `${at(8)} Bo: ‎<attached: 00000009-PTV-2026-01-06-10-08-00.mp4>`,
    `${at(9)} Ana Lee: shopping list:`,
    '* bread',
    '* *cheese*',
    `${at(10)} Bo: see you at 10`,
    `${at(11)} Ana Lee: Long story. ` + 'We drove up the mountain road for hours and the view kept changing at every bend. '.repeat(30) + 'The very end: zebra crossing.',
  ];
  fs.writeFileSync(path.join(FX, '_chat.txt'), L.join('\n') + '\n');
  fs.writeFileSync(path.join(FX, '00000009-PTV-2026-01-06-10-08-00.mp4'), Buffer.from('not really a video'));
}

const { browser, page, net, errors } = await openViewer();
await loadFixture(page, FX);
await page.click('#who-note .who-btn').catch(() => {});
await settle(page, 300);

/* What a text renders to, as a compact tag string: <b>, <i>, <s>, <code>,
   <ul><li>, <ol>, <q> (blockquote), <@Sender|shown> (a mention), plain text. */
const R = t => page.evaluate(text => {
  const d = document.createElement('div');
  renderRichText(d, text);
  const walk = n => {
    if (n.nodeType === 3) return n.nodeValue;
    const inner = [...n.childNodes].map(walk).join('');
    switch (n.tagName) {
      case 'STRONG': return `<b>${inner}</b>`;
      case 'EM': return `<i>${inner}</i>`;
      case 'S': return `<s>${inner}</s>`;
      case 'CODE': return n.classList.contains('wa-mono') ? `<pre>${inner}</pre>` : `<code>${inner}</code>`;
      case 'UL': return `<ul>${inner}</ul>`;
      case 'OL': return `<ol${n.start > 1 ? ' ' + n.start : ''}>${inner}</ol>`;
      case 'LI': return `<li>${inner}</li>`;
      case 'BLOCKQUOTE': return `<q>${inner}</q>`;
      case 'A': return `<a>${inner}</a>`;
      default: return n.classList && n.classList.contains('wa-mention') ? `<@${n.dataset.sender || '?'}|${inner}>` : inner;
    }
  };
  return walk(d);
}, t);

// ---------- F1 ----------
console.log('\nF1  formatting');
const F1 = [
  ['*bold*', '<b>bold</b>'],
  ['_it_ and ~gone~', '<i>it</i> and <s>gone</s>'],
  ['```mono  spaced```', '<pre>mono  spaced</pre>'],
  ['use `npm test` now', 'use <code>npm test</code> now'],
  ['*bold _and italic_*', '<b>bold <i>and italic</i></b>'],
  ['snake_case_name stays', 'snake_case_name stays'],
  ['2*3*4 = 24', '2*3*4 = 24'],
  ['price $5 * 2 = $10', 'price $5 * 2 = $10'],
  ['see https://x.com/a_b_c', 'see <a>https://x.com/a_b_c</a>'],
  ['a lone ` backtick', 'a lone ` backtick'],
];
for (const [inp, want] of F1) { const got = await R(inp); check(`F1 ${JSON.stringify(inp)}`, got === want, got); }

// ---------- F2 ----------
console.log('\nF2  lists and quotes');
const F2 = [
  ['* bread\n* milk', '<ul><li>bread</li><li>milk</li></ul>'],
  ['- one\n- two', '<ul><li>one</li><li>two</li></ul>'],
  ['1. first\n2. second', '<ol><li>first</li><li>second</li></ol>'],
  ['3. third\n4. fourth', '<ol 3><li>third</li><li>fourth</li></ol>'],
  ['> just a quote', '<q>just a quote</q>'],
  ['shopping:\n* *cheese*\n* bread', 'shopping:<ul><li><b>cheese</b></li><li>bread</li></ul>'],
  ['hello\n> said before\nbye', 'hello<q>said before</q>bye'],
  ['-5 degrees today', '-5 degrees today'],
  ['*not a list*\nsecond line', '<b>not a list</b>\nsecond line'],
];
for (const [inp, want] of F2) { const got = await R(inp); check(`F2 ${JSON.stringify(inp)}`, got === want, got); }

// ---------- F3 ----------
console.log('\nF3  @mentions');
const F3 = [
  ['@⁨Ana Lee⁩ hi', '<@Ana Lee|@Ana Lee> hi'],
  ['thanks @Ana Lee, see you', 'thanks <@Ana Lee|@Ana Lee>, see you'],
  ['@6591234567 can you drive?', '<@+65 9123 4567|@+65 9123 4567> can you drive?'],
  ['@\u2068~\u202fLai Zzz\u2069 welcome', '<@~\u202fLai Zzz|@Lai Zzz> welcome'],   // the export's narrow space stays in the name
  ['ask @Bo.', 'ask <@Bo|@Bo>.'],
  ['@Bob is not here', '@Bob is not here'],
  ['mail ana@example.com', 'mail ana@example.com'],
  ['@⁨Someone Else⁩ who?', '<@?|@Someone Else> who?'],
  ['*@Ana Lee* thanks', '<b><@Ana Lee|@Ana Lee></b> thanks'],
];
for (const [inp, want] of F3) { const got = await R(inp); check(`F3 ${JSON.stringify(inp)}`, got === want, got); }
await page.evaluate(() => { state.chatMeta.displayNames['Ana Lee'] = 'Annie'; invalidateNameAvatarCache(); });
const renamed = await R('@⁨Ana Lee⁩ hi');
check('F3 the reader\'s own name for the person is shown', renamed === '<@Ana Lee|@Annie> hi', renamed);
await page.evaluate(() => { delete state.chatMeta.displayNames['Ana Lee']; invalidateNameAvatarCache(); });
const inChat = await page.evaluate(async () => {
  const i = state.messages.findIndex(m => (m.text || '').includes('cake'));
  await navigateTo(i);
  await new Promise(r => setTimeout(r, 500));
  const b = state.messageEls[i] && state.messageEls[i].querySelector('.wa-mention');
  if (!b) return { found: false };
  const color = getComputedStyle(b).color;
  b.click();
  await new Promise(r => setTimeout(r, 400));
  const rows = [...document.querySelectorAll('#pm-participants .pp-row')].filter(r => r.offsetParent).map(r => r.dataset.sender);
  closeProfileModal();
  return { found: true, color, rows };
});
check('F3 in the chat a mention is a coloured button; a tap opens that person', inChat.found && JSON.stringify(inChat.rows) === '["Ana Lee"]', JSON.stringify(inChat));

// ---------- F4 ----------
console.log('\nF4  people');
const f4 = await page.evaluate(async () => {
  const i = state.messages.findIndex(m => m.sender && m.sender.includes('Lai Zzz'));
  await navigateTo(i);
  await new Promise(r => setTimeout(r, 400));
  const row = state.messageEls[i];
  const label = row && row.querySelector('.sender-name');
  return { sender: state.messages[i].sender, tilde: !!(label && label.querySelector('.name-tilde')), labelText: label && label.textContent, init1: initialOf('~ Lai Zzz'), init2: initialOf('@lai.user'), init3: initialOf('+65 9123 4567') };
});
check('F4 "~ Name" shows the ~ muted, as WhatsApp does', f4.tilde && /Lai Zzz/.test(f4.labelText || ''), JSON.stringify(f4));
check('F4 avatar letters skip ~ and @ (L, L) and keep a number\'s +', f4.init1 === 'L' && f4.init2 === 'L' && f4.init3 === '+', JSON.stringify(f4));

// ---------- F5 ----------
console.log('\nF5  round video notes');
const f5 = await page.evaluate(async () => {
  const i = state.messages.findIndex(m => /PTV/.test(m.attachment || ''));
  await navigateTo(i);
  await new Promise(r => setTimeout(r, 1500));
  const row = state.messageEls[i];
  const el = row && (row.querySelector('.video-note') || row.querySelector('video'));
  return el ? { cls: el.className, radius: getComputedStyle(el).borderRadius, w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) } : null;
});
check('F5 a PTV video is drawn round and square', !!f5 && /video-note/.test(f5.cls) && /50%|9999px/.test(f5.radius) && Math.abs(f5.w - f5.h) <= 2, JSON.stringify(f5));

// ---------- F6 ----------
console.log('\nF6  search, privacy, errors');
const f6 = await page.evaluate(async () => { $('search-input').value = 'Ana Lee are'; doSearch('Ana Lee are'); await new Promise(r => setTimeout(r, 400)); return state.matches.length; });
check('F6 search finds the text around a mention (the invisible marks do not get in the way)', f6 === 1, String(f6));
// ---------- F7 ----------
console.log('\nF7  long messages');
const f7 = await page.evaluate(async () => {
  const i = state.messages.findIndex(m => (m.text || '').startsWith('Long story'));
  await navigateTo(i);
  await new Promise(r => setTimeout(r, 400));
  const row = state.messageEls[i], t = row.querySelector('.msg-text'), more = row.querySelector('.read-more');
  const folded = t.classList.contains('is-long') && t.getBoundingClientRect().height < t.scrollHeight;
  const h0 = t.getBoundingClientRect().height;
  more && more.click();
  await new Promise(r => setTimeout(r, 100));
  return { i, folded, label: more && more.textContent, h0: Math.round(h0), h1: Math.round(t.getBoundingClientRect().height), gone: !row.querySelector('.read-more') };
});
check('F7 a very long message folds with "Read more"; a tap shows it all', f7.folded && f7.label === 'Read more' && f7.h1 > f7.h0 * 1.5 && f7.gone, JSON.stringify(f7));
await page.evaluate(() => closeSearchPanel());
await page.evaluate(() => navigateTo(0));
await page.fill('#search-input', 'zebra crossing');
await page.press('#search-input', 'Enter');
await page.waitForTimeout(900);
const f7b = await page.evaluate(i => {
  const row = state.messageEls[i];
  const t = row && row.querySelector('.msg-text');
  const domMark = t && t.querySelector('.highlight');
  let hlMark = !!domMark, visible = !!domMark && domMark.getBoundingClientRect().height > 0;
  if (!hlMark && t && window.CSS && CSS.highlights) {
    const cur = CSS.highlights.get('wa-search-current');
    if (cur) {
      for (const r of cur) {
        if (t.contains(r.startContainer)) {
          hlMark = true;
          if (r.getBoundingClientRect().height > 0) visible = true;
        }
      }
    }
  }
  return { long: t && t.classList.contains('is-long'), mark: hlMark, visible };
}, f7.i);
check('F7 a search hit in the folded part unfolds the message', f7b.long === false && f7b.mark, JSON.stringify(f7b));
check('F6 zero network requests', net.length === 0, net.slice(0, 3).join(', '));
check('F6 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
