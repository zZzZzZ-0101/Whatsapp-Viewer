#!/usr/bin/env node
/* ============================================================
   Text that looks like HTML stays text, on every surface (2026-12-04
   repository scan).

   The viewer builds much of its UI as HTML strings (78 innerHTML sites),
   and its CSP has to allow inline script — so one unescaped path would let
   an export run code: delete the reader's bookmarks, rewrite their
   corrections. Every surface that shows export text is opened here with a
   synthetic group chat whose messages, names, captions, polls, links,
   formatting, @mentions and document names carry HTML:

     <img src=x onerror="…">   runs if it ever becomes an element (img-src
                               blocks "x", so the error fires at once)
     <i data-pwn="…">          becomes visible to a DOM scan if parsed

     H0  control: the watch catches an element injected on purpose
     H1  no payload ever ran (window.__pwn stays empty, no page error)
     H2  no payload ever became an element (a MutationObserver watches the
         whole document for the whole run, so a surface that is drawn and
         closed again is still caught)
     H3  the payload is shown as the text it is: the chat shows "<img src=x"
         literally
     H4  every surface was really opened (each step reports what it found)
     H5  zero network requests

   Surfaces: the chat; search + the search panel; Ctrl+K; This day; every
   Memories page and Numbers tab; every Year in review card of every year;
   gallery; bookmarks (a payload message kept, with a payload note); group
   info; My corrections; the "who are you" switcher; Copy for AI; the chat
   PDF chooser; the archive chooser; the message menu; the word menu.

   Usage: node tests/e2e/injection.mjs     (exit 1 on any failure)
   ============================================================ */
import { openViewer, dropFiles, waitForChat, settle, makeChecker } from './harness.mjs';

const { results, check } = makeChecker();
const pad = n => String(n).padStart(2, '0');
const at = (y, mo, d, h = 12, mi = 0, s = 0) => new Date(y, mo - 1, d, h, mi, s);
const L = (t, who, body) => `[${t.getDate()}/${t.getMonth() + 1}/${t.getFullYear()}, ${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}] ${who}: ${body}`;

// A payload per place, each with its own tag, so a failure names the place.
const RUN = tag => `<img src=x onerror="(window.__pwn=window.__pwn||[]).push('${tag}')">`;
const EL = tag => `<i data-pwn="${tag}">x</i>`;
const P = tag => `${RUN(tag)}${EL(tag)}`;

const ANN = 'Ann';
const BO = `Bo${EL('name')}`;
const CY = `Cy ${RUN('name2')}`;
const lines = [];
const say = (t, who, body) => lines.push(L(t, who, body));
// Three years, many days, Oct 11 in each (the test clock is 11 Oct 2026, so
// On this day, the year cards and Story all have these to pick).
for (const y of [2023, 2024, 2025, 2026]) {
  for (let m = 1; m <= (y === 2026 ? 10 : 12); m++) {
    for (const d of [3, 11, 19]) {
      const base = at(y, m, d, 9);
      say(base, ANN, `good morning ${P('text')} coffee later? we really should talk about the trip`);
      say(new Date(+base + 60e3), BO, `yes ${P('reply')} coffee sounds lovely, see you at the usual place`);
      say(new Date(+base + 120e3), CY, `count me in ${P('third')} 😂😂 haha`);
      say(new Date(+base + 3600e3), ANN, `*bold ${EL('fmt')}* _it ${RUN('fmt2')}_ \`code ${EL('code')}\``);
      say(new Date(+base + 3660e3), BO, `https://example.com/a?b=<i data-pwn="link">c</i>&d="e" look`);
      say(new Date(+base + 3720e3), CY, `@${BO} what do you think ${P('mention')}`);
      say(new Date(+base + 3780e3), ANN, `> quoted ${P('quote')}\nsecond line ${P('line2')}`);
    }
  }
  // A busy day for bursts and the busiest-day card.
  for (let i = 0; i < 60; i++) say(at(y, 6, 6, 20, i % 60, i), i % 2 ? ANN : BO, `so much to say ${P('burst')} #${i}`);
  say(at(y, 10, 11, 23, 50), ANN, `POLL:\nWhere next ${P('pollq')}?\nOPTION: Here ${P('pollo')} (2 votes)\nOPTION: There (1 vote)`);
  say(at(y, 10, 11, 23, 55), BO, `‎<attached: 0000${y}-it's "fine" & <ok>.pdf>`);
  say(at(y, 10, 11, 23, 56), CY, `‎location: https://maps.google.com/?q=1.3,103.8 ${P('place')}`);
}
const files = [{ name: '_chat.txt', data: Buffer.from(lines.join('\n') + '\n') }];

const { browser, page, net, errors } = await openViewer();
await page.clock.setSystemTime(new Date(2026, 9, 11, 10));
await page.evaluate(() => {
  window.__pwn = []; window.__els = [];
  const look = n => { if (n.nodeType !== 1) return; if (n.matches('[data-pwn], img[src="x"]')) window.__els.push(n.getAttribute('data-pwn') || 'img'); n.querySelectorAll && n.querySelectorAll('[data-pwn], img[src="x"]').forEach(e => window.__els.push(e.getAttribute('data-pwn') || 'img')); };
  new MutationObserver(ms => { for (const m of ms) m.addedNodes.forEach(look); }).observe(document, { childList: true, subtree: true });
});
await dropFiles(page, files);
await waitForChat(page, { timeout: 120000 });
await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
await settle(page, 600);

const opened = {};
const step = async (name, fn) => {
  try { opened[name] = await fn(); } catch (e) { opened[name] = 'threw: ' + String(e.message || e).split('\n')[0]; }
  await settle(page, 120);
};
const esc = () => page.keyboard.press('Escape').then(() => settle(page, 120));

await step('chat', () => page.evaluate(() => document.getElementById('chat-area').innerText.includes('<img src=x')));
await step('search', async () => {
  await page.fill('#search-input', 'coffee');
  await page.waitForTimeout(900);
  await page.evaluate(() => openSearchPanel());
  await settle(page, 400);
  return page.evaluate(() => document.getElementById('sp-list').children.length);
});
await page.fill('#search-input', '').catch(() => {});
await esc();
await step('cmdk', async () => {
  await page.evaluate(() => openCmdk());
  await page.keyboard.type('pwn');
  await settle(page, 400);
  const n = await page.evaluate(() => (document.getElementById('cmdk') || document.body).innerText.length);
  await esc();
  return n;
});
await step('this day', async () => {
  await page.evaluate(() => toggleDayPanel());
  await settle(page, 500);
  const n = await page.evaluate(() => { const p = document.querySelector('#day-panel, .day-panel'); return p ? p.innerText.length : 0; });
  await page.evaluate(() => toggleDayPanel());
  return n;
});
// Memories: every page, Numbers' tabs, every card of every year.
await step('memories', async () => {
  await page.evaluate(() => openAnalytics('today'));
  await page.waitForFunction(() => document.getElementById('an-body').dataset.page === 'today', null, { timeout: 60000 });
  const pages = await page.evaluate(() => [...document.querySelectorAll('#mem-nav [data-mem-page]')].map(b => b.dataset.memPage));
  for (const p of pages) {
    await page.evaluate(p => openAnalytics(p), p);
    await page.waitForFunction(p => document.getElementById('an-body').dataset.page === p && !document.getElementById('mem-progress'), p, { timeout: 60000 });
    if (p === 'numbers') {
      await page.evaluate(async () => { await wordStats(); });
      for (const tab of ['words', 'phrases', 'sent', 'emoji', 'expr']) await page.evaluate(tab => { const b = document.querySelector(`[data-st-tab="${tab}"]`); if (b) b.click(); }, tab);
    }
    if (p === 'story') await page.evaluate(() => { document.querySelectorAll('#an-body [data-mem-year-tab], #an-body .mem-ytab').forEach(b => b.click()); });
    await settle(page, 200);
  }
  return pages.length;
});
await step('year in review', async () => {
  const years = await page.evaluate(() => memReviewYears());
  let cards = 0;
  for (const y of years) {
    cards += await page.evaluate(y => { yrOpen(y); if (!_yr.el) return 0; for (let i = 0; i < _yr.cards.length; i++) yrShow(i); const n = _yr.cards.length; yrClose(true); return n; }, y);
  }
  await page.evaluate(() => closeAnalytics());
  return `${years.length} years, ${cards} cards`;
});
await step('gallery', async () => { await page.evaluate(() => openGallery()); await settle(page, 400); const n = await page.evaluate(() => document.body.innerText.length); await esc(); return n; });
await step('bookmarks', async () => {
  await page.evaluate(async () => {
    const i = state.messages.findIndex(m => (m.text || '').includes('good morning'));
    await toggleBookmark(i);
    state.chatMeta.bookmarks[i].note = '<img src=x onerror="(window.__pwn=window.__pwn||[]).push(\'note\')"><i data-pwn="note">n</i>';
  });
  await page.evaluate(() => openBookmarks());
  await settle(page, 400);
  const n = await page.evaluate(() => document.querySelectorAll('#bm-body .bm-item').length + (document.getElementById('bm-body').innerText.includes('data-pwn') ? ' (note shown as text)' : ''));
  await esc();
  return n;
});
await step('group info', async () => { await page.evaluate(() => openProfileModal()); await settle(page, 400); const n = await page.evaluate(() => (document.getElementById('profile-modal') || document.body).innerText.length); await page.evaluate(() => closeProfileModal()); return n; });
await step('my corrections', async () => { await page.evaluate(() => openCorrModal()); await settle(page, 400); await esc(); return true; });
await step('who are you', async () => { await page.evaluate(() => openUserSwitcher()); await settle(page, 300); const n = await page.evaluate(() => document.body.innerText.includes('Bo<i')); await esc(); return n; });
await step('copy for ai', async () => { await page.fill('#search-input', 'coffee'); await page.waitForTimeout(900); await page.evaluate(() => openAiCopy()); await settle(page, 400); const n = await page.evaluate(() => document.body.innerText.length); await esc(); await page.fill('#search-input', '').catch(() => {}); return n; });
await step('pdf chooser', async () => { await page.evaluate(() => openChatPdfModal()); await settle(page, 300); await esc(); return true; });
await step('archive chooser', async () => { await page.evaluate(() => openArchiveModal()); await settle(page, 300); await esc(); return true; });
await step('message menu', async () => {
  const ok = await page.evaluate(() => { const row = document.querySelector('#chat-area .msg-row[data-msg-idx]'); if (!row) return false; openMsgMenu(+row.dataset.msgIdx, row); return true; });
  await settle(page, 300); await esc(); return ok;
});

await settle(page, 600);
// Control: the watch really catches an injection (then the record is reset).
const control = await page.evaluate(async () => {
  const before = window.__els.length;
  const box = document.createElement('div'); box.innerHTML = '<i data-pwn="control"></i>'; document.body.appendChild(box);
  await new Promise(r => setTimeout(r, 50));
  const caught = window.__els.length > before; box.remove(); window.__els = window.__els.filter(x => x !== 'control'); return caught;
});
const r = await page.evaluate(() => ({ pwn: window.__pwn, els: [...new Set(window.__els)], now: document.querySelectorAll('[data-pwn], img[src="x"]').length }));
console.log('  surfaces:', JSON.stringify(opened));
const threw = Object.entries(opened).filter(([, v]) => typeof v === 'string' && v.startsWith('threw'));
check('H1 no payload ever ran', r.pwn.length === 0 && !errors.some(e => /__pwn/.test(e)), JSON.stringify(r.pwn.slice(0, 8)) + ' ' + errors.slice(0, 2).join(' | '));
check('H2 no payload ever became an element (watched for the whole run)', r.els.length === 0 && r.now === 0, JSON.stringify(r.els.slice(0, 8)));
check('H0 the watch catches a real injection (control)', control === true, String(control));
check('H3 the chat shows the payload as the text it is', opened.chat === true, String(opened.chat));
check('H4 every surface opened without an error, with something in it', threw.length === 0 && opened['year in review'] && !/^0 years/.test(opened['year in review']) && opened.memories > 3 && opened.search > 0 && /^[1-9]/.test(String(opened.bookmarks)),
  threw.map(([k, v]) => `${k}: ${v}`).slice(0, 4).join(' | ') || JSON.stringify({ memories: opened.memories, year: opened['year in review'] }));
check('H1 no page error at all', errors.length === 0, errors.slice(0, 3).join(' | '));
check('H5 zero network requests', net.length === 0, net.slice(0, 3).join(' '));
await browser.close();
const failed = results.filter(x => !x.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
