#!/usr/bin/env node
/* ============================================================
   test:search — search refinements from the 2026-11-27 research (MARKET
   "Ideas researched"): accents ignored (idea 1) and "Did you mean …?"
   (idea 3). Synthetic chat.

     S1  accents ignored: cafe → café, sao paulo → São Paulo, heisse →
         heiße, jurgen → Jürgen, lodz → Łódź, Vietnamese without marks
     S2  what must NOT fold: Korean found as typed (no jamo split),
         Japanese dakuten kept (かんはって does not find がんばって), Hindi
         as typed; the index agrees with reading every message
     S3  the highlight marks exactly the accented word ("café")
     S4  "Did you mean …?": a one-word search with no result suggests the
         chat's own close words; a click searches it; nonsense gets none;
         Chinese label
     S5  zero network requests, no page errors

   Usage: node tests/e2e/search.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { openViewer, loadFixture, settle, makeChecker } from './harness.mjs';

const { results, check } = makeChecker();
const DIR = 'tests/out/fx-search';
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
const A = 'Ana Souza', B = 'Bo Kim';
const lines = [
  "Let's meet at the café on Rua São Paulo",
  'Ich heiße Jürgen, by the way',
  'The Łódź trip photos are up',
  'Hẹn gặp lại ngày mai nhé',
  '사랑해요 정말로',
  'がんばってね',
  'नमस्ते दोस्त',
  'that restaurant was great',
  'the restaurant again tonight?',
  'restaurant booked for eight',
  'see you there',
];
const L = lines.map((s, i) => `[0${1 + (i % 5)}/06/2025, 1${i % 10}:00:00] ${i % 2 ? B : A}: ${s}`);
for (let i = 0; i < 40; i++) L.push(`[10/06/2025, 12:${String(i).padStart(2, '0')}:00] ${i % 2 ? A : B}: filler line ${i}`);
fs.writeFileSync(`${DIR}/_chat.txt`, L.join('\n') + '\n');

const { browser, page, net, errors } = await openViewer();
await loadFixture(page, DIR);
await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
await page.waitForFunction(() => !!state.trigramIndex && !!state.wordFreq, null, { timeout: 30000 });
const search = q => page.evaluate(async q => { $('search-input').value = q; doSearch(q); await new Promise(r => setTimeout(r, 400)); return state.matches.map(i => state.messages[i].text); }, q);

// S1
const s1 = {};
for (const [q, want] of [['cafe', 'café'], ['sao paulo', 'São Paulo'], ['heisse', 'heiße'], ['jurgen', 'Jürgen'], ['lodz', 'Łódź'], ['hen gap lai', 'Hẹn gặp lại']]) {
  const r = await search(q);
  s1[q] = r.length === 1 && r[0].includes(want);
}
check('S1 accents ignored: cafe, sao paulo, heisse, jurgen, lodz, Vietnamese without marks', Object.values(s1).every(Boolean), JSON.stringify(s1));
const exact = (await search('café')).length === 1 && (await search('CAFÉ')).length === 1;
check('S1 typing the accent (or capitals) still finds it', exact);

// S2
const s2 = { ko: (await search('사랑')).length === 1, jaKept: (await search('がんばって')).length === 1, jaNoDakuten: (await search('かんはって')).length === 0, hi: (await search('दोस्त')).length === 1 };
const agree = await page.evaluate(() => {
  // The index and reading every message find the same for folded queries.
  const out = [];
  for (const q of ['cafe', 'sao', 'jurgen', 'lodz', '사랑', 'restaurant']) {
    const fq = searchFold(q);
    const brute = []; for (let i = 0; i < state.messages.length; i++) { const m = state.messages[i]; if (isSearchable(m) && searchFold((m.text || '') + ' ' + (m.sender || '')).includes(fq)) brute.push(i); }
    const cand = searchCandidates(fq);
    out.push(cand !== null && brute.length > 0 && brute.every(i => cand.includes(i)));
  }
  return out.every(Boolean);
});
check('S2 Korean found as typed, Japanese dakuten kept, Hindi as typed; the index agrees with a full read', Object.values(s2).every(Boolean) && agree, JSON.stringify({ ...s2, agree }));

// S3
await search('cafe');
await settle(page, 300);
const marked = await page.evaluate(() => { const i = state.matches[0]; navigateTo(i); return new Promise(r => setTimeout(() => { const row = state.messageEls[i]; const mk = row && row.querySelector('mark, .search-hl, .hl'); r(mk ? mk.textContent : (document.querySelector('#sp-list mark') || {}).textContent || null); }, 700)); });
check('S3 the highlight marks exactly "café"', marked === 'café', JSON.stringify(marked));

// S4
await page.evaluate(() => { settings.showSearchPanel = true; });
await search('restuarant');
await settle(page, 300);
const s4 = await page.evaluate(() => ({ none: state.matches.length === 0, sug: [...document.querySelectorAll('#sp-empty .sp-suggest-btn')].map(b => b.textContent) }));
await page.click('#sp-empty .sp-suggest-btn >> nth=0');
await settle(page, 500);
const after = await page.evaluate(() => ({ q: $('search-input').value, n: state.matches.length }));
const nonsense = await page.evaluate(async () => { $('search-input').value = 'qzxvbn'; doSearch('qzxvbn'); await new Promise(r => setTimeout(r, 400)); return document.querySelectorAll('#sp-empty .sp-suggest-btn').length; });
await page.evaluate(() => setLanguage('zh'));
await search('restuarant');
await settle(page, 300);
const zh = await page.evaluate(() => (document.querySelector('#sp-empty .sp-suggest') || {}).textContent || '');
await page.evaluate(() => setLanguage('en'));
check('S4 "restuarant" finds nothing and suggests "restaurant · 3"; a click searches it', s4.none && s4.sug[0] === 'restaurant · 3' && after.q === 'restaurant' && after.n === 3, JSON.stringify({ s4, after }));
check('S4 nonsense gets no suggestion; the label is Chinese in Chinese', nonsense === 0 && zh.includes('你是不是要找'), JSON.stringify({ nonsense, zh }));

// S5
check('S5 zero network requests, no page errors', net.length === 0 && errors.length === 0, net.concat(errors).slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
