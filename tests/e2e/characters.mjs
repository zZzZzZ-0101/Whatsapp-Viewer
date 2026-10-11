#!/usr/bin/env node
/* ============================================================
   Characters & emoji suite (real Chromium).

   Every place that shortens text for display (position strip,
   reply quotes, search cards and snippets, bookmarks, Rewind,
   reply-network labels) must cut between whole characters. A cut
   inside an emoji leaves half of it — a lone surrogate, a dangling
   zero-width joiner, a single regional-indicator letter — which the
   browser draws as an empty box or a box with a cross (L-23).

     C1  truncateText / graphemeCut: every cut of every test string
         ends on a grapheme boundary and fits the limit
     C2  a chat made only of "dangerous" text (ZWJ families, flags,
         skin tones, keycaps, tag flags, CJK Extension B, combining
         accents) at every offset: no broken character anywhere in the
         page after opening every surface that shortens text

   Usage: node tests/e2e/characters.mjs     (exit 1 on any failure)
   ============================================================ */
import { openViewer, dropFiles, waitForChat, settle, makeChecker } from './harness.mjs';

const { results, check } = makeChecker();
const { browser, page, net, errors } = await openViewer();

// One of each kind of multi-unit character.
const CLUSTERS = ['👨‍👩‍👧', '🐷', '🏳️‍🌈', '🇸🇬', '👍🏽', '1️⃣', 'é', '𠀀', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '🐖', '❤️', '🧑🏾‍💻'];
const danger = (k, len = 420) => {
  let s = 'a'.repeat(k);
  for (let i = 0; s.length < len; i++) s += CLUSTERS[i % CLUSTERS.length];
  return s;
};

const _seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const boundaryAtOrAfter = (s, i) => { for (const { index } of _seg.segment(s)) if (index >= i) return index; return s.length; };

/* Runs in the page: list broken characters in a string. */
const BROKEN_FN = `(s) => {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF) { const d = s.charCodeAt(i + 1); if (d >= 0xDC00 && d <= 0xDFFF) { i++; continue; } out.push('lone high surrogate'); }
    else if (c >= 0xDC00 && c <= 0xDFFF) out.push('lone low surrogate');
  }
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  for (const { segment } of seg.segment(s)) {
    if (/\\u200D$/.test(segment)) out.push('ends with ZWJ ' + JSON.stringify(segment));
    if (/^[\\u{1F1E6}-\\u{1F1FF}]$/u.test(segment)) out.push('single flag letter ' + JSON.stringify(segment));
    if (/^[\\u{1F3FB}-\\u{1F3FF}]$/u.test(segment)) out.push('lone skin tone');
    if (/^[\\u{E0020}-\\u{E007F}]+$/u.test(segment)) out.push('lone tag characters');
  }
  return out;
}`;

/* ----------------------------------------------------------------- C1 */
console.log('\nC1  grapheme-safe cutting');
{
  const r = await page.evaluate(({ CLUSTERS, BROKEN_FN }) => {
    if (typeof graphemeCut !== 'function') return { cases: 0, bad: ['graphemeCut/truncateText missing'] };
    const broken = eval(BROKEN_FN);
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const bounds = s => { const b = new Set([0]); for (const { index, segment } of seg.segment(s)) b.add(index + segment.length); return b; };
    let cases = 0, bad = [];
    for (let k = 0; k < 14; k++) {
      let s = 'a'.repeat(k);
      for (let i = 0; s.length < 90; i++) s += CLUSTERS[i % CLUSTERS.length];
      const b = bounds(s);
      for (let max = 0; max <= s.length + 1; max++) {
        cases++;
        const cut = graphemeCut(s, max);
        const t = truncateText(s, max);
        if (cut.length > max || !s.startsWith(cut) || !b.has(cut.length)) bad.push(`graphemeCut k=${k} max=${max}`);
        if (s.length <= max ? t !== s : t !== cut + '…') bad.push(`truncateText k=${k} max=${max}`);
        if (broken(t).length) bad.push(`broken k=${k} max=${max}`);
      }
    }
    return { cases, bad };
  }, { CLUSTERS, BROKEN_FN });
  check(`C1 ${r.cases} cuts end on a character boundary`, r.bad.length === 0, r.bad.slice(0, 4).join(' | '));
}

/* ----------------------------------------------------------------- C2 */
console.log('\nC2  no broken characters in any shortened text');
{
  let clock = 0;
  const at = (who, body) => { const m = clock++; const h = 8 + Math.floor(m / 60) % 12, mi = m % 60; return `[${3 + Math.floor(m / 720)}/2/2026, ${h}:${String(mi).padStart(2, '0')}:00 am] ${who}: ${body}`; };
  // Names longer than the reply-network label (13 + …) with an emoji across the cut.
  const PEOPLE = ['abcdefghijkl🐷🐷 Pig', 'Mei 👨‍👩‍👧 family of four', 'abcdefghijk🇸🇬🇸🇬 SG'];
  const lines = [];
  for (let k = 0; k < 14; k++) {
    for (let p = 0; p < 3; p++) {
      const who = PEOPLE[(k + p) % 3];
      const body = danger(k + p);
      // a search hit at varying positions, so the snippet window starts mid-emoji
      const cut = boundaryAtOrAfter(body, 60 + k * 7);
      const withHit = body.slice(0, cut) + ' needle ' + body.slice(cut);
      lines.push(at(who, withHit));
      // a reply quote ("> " lines) longer than the 120-unit preview
      lines.push(at(PEOPLE[(k + p + 1) % 3], '> ' + danger(k + 3) + '\n' + danger(k, 40)));
    }
  }
  await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(lines.join('\n') + '\n') }]);
  await waitForChat(page, { timeout: 30000 });
  await settle(page, 300);

  const scan = () => page.evaluate((BROKEN_FN) => {
    const broken = eval(BROKEN_FN);
    const found = [];
    const where = el => {
      for (let e = el; e && e !== document.body; e = e.parentElement) if (e.id || (e.classList && e.classList.length)) return e.id ? '#' + e.id : '.' + e.classList[0];
      return 'body';
    };
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) { if (/^(SCRIPT|STYLE)$/.test(n.parentElement && n.parentElement.tagName)) continue; const b = broken(n.nodeValue); if (b.length) found.push(where(n.parentElement) + ': ' + b[0]); }
    for (const el of document.querySelectorAll('[title]')) { const b = broken(el.getAttribute('title')); if (b.length) found.push(where(el) + '[title]: ' + b[0]); }
    return [...new Set(found)];
  }, BROKEN_FN);

  // 1. chat rows incl. reply quotes, and the position strip after scrolling
  await page.evaluate(() => { const a = document.getElementById('chat-area') || document.querySelector('.chat-area'); if (a) { a.scrollTop = a.scrollHeight / 3; a.dispatchEvent(new Event('scroll')); } updateScrollDateIndicator(); });
  await settle(page, 300);
  let f = await scan();
  check('C2 chat rows, reply quotes and position strip', f.length === 0, f.slice(0, 4).join(' | '));

  // 2. search panel: result cards (context line) and snippets
  await page.fill('#search-input', 'needle');
  await page.evaluate(() => doSearch('needle'));
  await settle(page, 600);
  await page.evaluate(() => { const l = document.getElementById('sp-list'); if (l) for (let y = 0; y < l.scrollHeight; y += 300) l.scrollTop = y; });
  await settle(page, 400);
  const cards = await page.evaluate(() => document.querySelectorAll('.sp-result-snippet, .sp-result-context').length);
  f = await scan();
  check('C2 search cards and snippets', cards > 0 && f.length === 0, `cards=${cards} ` + f.slice(0, 4).join(' | '));
  await page.fill('#search-input', '');
  await page.evaluate(() => doSearch(''));
  await settle(page);

  // 3. bookmarks (stored preview + list)
  await page.evaluate(async () => {
    const ids = state.messages.map((m, i) => i).filter(i => !state.messages[i].isSystem).slice(0, 12);
    for (const i of ids) await toggleBookmark(i);
    openBookmarks();
  });
  await settle(page, 400);
  const bm = await page.evaluate(() => Object.values(state.chatMeta && state.chatMeta.bookmarks || {}).map(b => b.preview || ''));
  const bmBroken = await page.evaluate(({ BROKEN_FN, bm }) => { const broken = eval(BROKEN_FN); return bm.filter(p => broken(p).length).length; }, { BROKEN_FN, bm });
  f = await scan();
  check('C2 bookmarks list and stored previews', f.length === 0 && bmBroken === 0, `stored broken=${bmBroken} ` + f.slice(0, 4).join(' | '));
  await page.keyboard.press('Escape');
  await settle(page);

  // 4. Memories: Today (Rewind cards + context, On this day, firsts), the
  //    other pages that shorten text, and Numbers (reply-network labels)
  await page.evaluate(() => openAnalytics('today'));
  await page.waitForSelector('.an-rewind-card', { timeout: 60000 });
  await settle(page, 400);
  const rewind = await page.evaluate(() => document.querySelectorAll('.an-rewind-card').length);
  f = await scan();
  const pagesBroken = [];
  for (const p of ['story', 'words', 'people', 'collections']) {
    if (!(await page.$(`[data-mem-page="${p}"]`))) continue;
    await page.click(`[data-mem-page="${p}"]`);
    await page.waitForFunction(() => !document.getElementById('mem-progress'), null, { timeout: 60000 });
    await settle(page, 300);
    for (const x of await scan()) pagesBroken.push(p + ': ' + x);
  }
  await page.click('[data-mem-page="numbers"]');
  await settle(page, 400);
  const network = await page.evaluate(() => document.querySelectorAll('#an-body svg text').length);
  f = f.concat(pagesBroken, await scan());
  check('C2 Memories: Rewind cards, story, words, people, reply-network labels', rewind > 0 && network > 0 && f.length === 0, JSON.stringify({ rewind, network }) + ' ' + f.slice(0, 4).join(' | '));
}

check('zero network requests', net.length === 0, net.join(', '));
check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
