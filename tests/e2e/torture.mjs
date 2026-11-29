#!/usr/bin/env node
/* ============================================================
   Phase 6 · the character torture test (real Chromium).

   One synthetic chat full of the hardest text WhatsApp can export, run
   through every surface that shows text. Nothing here is real data.

     K1  every message's text and sender survive parsing exactly
         (newest emoji, ZWJ / skin-tone / tag-flag / keycap / VS15-16,
         CJK Extension B–I and variation selectors, Arabic / Hebrew with
         direction marks, combining marks, Indic, Thai, Hangul jamo)
     K2  the chat shows each text exactly as written
     K3  search finds every kind of character (a single emoji, a ZWJ
         family, a CJK Extension B character, Arabic, Hebrew), the same
         letter typed precomposed or decomposed (é = e + ◌́), and the
         highlight marks exactly the words searched for — also where
         lower-casing changes length (İstanbul)
     K4  emoji-only messages of 1–3 emoji show large, newest emoji and
         long ZWJ sequences included
     K5  no broken character anywhere after opening every surface: chat,
         position strip, search panel, Memories (every page), bookmarks
         with notes, keepsake, profile / participants, user switcher
     K6  file encodings: UTF-16 LE with and without a BOM (a Chinese chat),
         UTF-8 with invalid bytes (shown as �, never a crash)
     K7  very long messages (100,000 characters; 2,000 emoji) open, scroll
         and are found by search without freezing the page
     K8  a backup with torture text in bookmarks and notes comes back
         exactly
     K9  zero network requests, no page errors
     K10 a character no font on this device can draw (rare CJK) is shown as
         a small chip with its code, not a silent box; the text is unchanged;
         a tap explains it (ROADMAP Phase 6 step 3)

   Usage: node tests/e2e/torture.mjs     (exit 1 on any failure)
   ============================================================ */
import { openViewer, dropFiles, waitForChat, settle, makeChecker, fromMenu } from './harness.mjs';

const { results, check } = makeChecker();
/* Where two strings first differ, shown by whole characters (a detail line
   cut mid-emoji would itself print a broken character). */
const firstDiff = (a, b) => {
  const A = [...a], B = [...b];
  let k = 0; while (k < A.length && k < B.length && A[k] === B[k]) k++;
  return `first difference at character ${k}: before …${A.slice(Math.max(0, k - 12), k + 12).join('')}… after …${B.slice(Math.max(0, k - 12), k + 12).join('')}… (lengths ${A.length} / ${B.length})`;
};
const { browser, page, net, errors } = await openViewer();

const NEW_EMOJI = ['🫨', '🩷', '🪿', '🫎', '🐦‍🔥', '🍋‍🟩', '🙂‍↔️', '🧑‍🧑‍🧒', '🚶‍➡️', '🫩', '🫆', '🪾', '🫜', '🪉', '🪏', '🫟', '🇨🇶'];
const HARD_EMOJI = ['👨‍👩‍👧‍👦', '👩🏽‍🤝‍👨🏿', '🧑🏻‍❤️‍💋‍🧑🏿', '🫱🏼‍🫲🏾', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', '🏴󠁧󠁢󠁷󠁬󠁳󠁿', '🏳️‍⚧️', '#️⃣', '*️⃣', '0️⃣', '☺︎', '☺️', '✌🏿', '❤️‍🩹', '🇸🇬'];
const CJK = ['𠀀', '𠮷', '𩸽', '𪜀', '𫝀', '𫠠', '𬺰', '𰀀', '𱍐', '𲎰', '葛󠄀', '辻󠄀'];
const BODIES = [
  'new emoji ' + NEW_EMOJI.join(' '),
  'hard emoji ' + HARD_EMOJI.join(''),
  '稀有汉字 ' + CJK.join('') + ' 吉田さん',
  'مرحبا كيف حالك؟ أنا بخير 123',
  'שלום עולם, מה שלומך?',
  'mixed: hello ‏שלום‏ 2026 world',
  'embedded: ‫שלום עולם‬ then English',
  'café and café and naïve',
  'Z̴̡̛͓̳͙̈́̓a̵͎̯̍l̷̼̾g̸̹̓o̶̱̍ text',
  'नमस्ते दुनिया · สวัสดีครับ · 한글',
  "İstanbul'da buluşalım mı? 🐷",
  'see you at 🧑‍🧑‍🧒 tonight',
];
const EMOJI_ONLY = ['🫩', '🐦‍🔥🍋‍🟩', '🧑🏻‍❤️‍💋‍🧑🏿👩🏽‍🤝‍👨🏿🧑🏻‍❤️‍💋‍🧑🏿', '🇨🇶🇸🇬', '🏴󠁧󠁢󠁷󠁬󠁳󠁿'];
const PEOPLE = ['𠮷田 さくら', 'محمد 🌙', '‪+65 9123 4567‬'];
const PEOPLE_SHOWN = ['𠮷田 さくら', 'محمد 🌙', '+65 9123 4567'];   // WhatsApp's own marks around phone numbers are not part of the name

let clock = 0;
const at = (who, body) => { const m = clock++; const d = 1 + Math.floor(m / 600), h = 8 + Math.floor(m / 60) % 12, mi = m % 60; return `[${d}/3/2026, ${h}:${String(mi).padStart(2, '0')}:00] ${who}: ${body}`; };
const expected = [];      // [sender shown, text] in chat order
const lines = [];
const add = (p, body) => { lines.push(at(PEOPLE[p], body)); expected.push([PEOPLE_SHOWN[p], body]); };
// Each torture body several times (Memories needs repetition), plus emoji-only lines.
for (let r = 0; r < 6; r++) {
  BODIES.forEach((b, k) => add((k + r) % 3, b));
  EMOJI_ONLY.forEach((b, k) => add((k + r + 1) % 3, b));
  add(r % 3, 'ordinary words for the memories page, see you tomorrow');
}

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
    if (/^[\\u{E0020}-\\u{E007F}\\u{E0100}-\\u{E01EF}]+$/u.test(segment)) out.push('lone tag/variation characters');
    if (/^[\\u0300-\\u036F]+$/.test(segment)) out.push('lone combining mark');
  }
  return out;
}`;
const scan = () => page.evaluate((BROKEN_FN) => {
  const broken = eval(BROKEN_FN);
  const found = [];
  const where = el => { for (let e = el; e && e !== document.body; e = e.parentElement) if (e.id || (e.classList && e.classList.length)) return e.id ? '#' + e.id : '.' + e.classList[0]; return 'body'; };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) { if (/^(SCRIPT|STYLE)$/.test(n.parentElement && n.parentElement.tagName)) continue; const b = broken(n.nodeValue); if (b.length) found.push(where(n.parentElement) + ': ' + b[0]); }
  for (const el of document.querySelectorAll('[title],[aria-label]')) for (const a of ['title', 'aria-label']) { const v = el.getAttribute(a); if (v) { const b = broken(v); if (b.length) found.push(where(el) + `[${a}]: ` + b[0]); } }
  return [...new Set(found)];
}, BROKEN_FN);

/* ---------------------------------------------------------------- K1 K2 */
console.log('\nK1/K2  parsing and showing every text exactly');
await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(lines.join('\n') + '\n') }]);
await waitForChat(page, { timeout: 30000 });
await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
await settle(page, 500);
{
  const got = await page.evaluate(() => state.messages.filter(m => !m.isSystem).map(m => [getResolvedDisplayName(m.sender) || m.sender, m.text]));
  const bad = [];
  if (got.length !== expected.length) bad.push(`${got.length} messages, expected ${expected.length}`);
  for (let i = 0; i < Math.min(got.length, expected.length); i++) {
    if (got[i][1] !== expected[i][1]) bad.push(`text #${i}: ${JSON.stringify(got[i][1]).slice(0, 70)} ≠ ${JSON.stringify(expected[i][1]).slice(0, 70)}`);
    if (got[i][0] !== expected[i][0]) bad.push(`sender #${i}: ${JSON.stringify(got[i][0])} ≠ ${JSON.stringify(expected[i][0])}`);
  }
  check('K1 every text and sender survives parsing exactly', bad.length === 0, [...new Set(bad)].slice(0, 4).join(' | '));
  // K2: what the bubbles show (top to bottom through the whole chat).
  const shown = await page.evaluate(async () => {
    const out = new Map();
    for (let k = 0; k < 60; k++) {
      for (const row of state.chatArea.querySelectorAll('.msg-row[data-msg-idx]')) {
        const t = row.querySelector('.msg-text'); if (t) out.set(+row.dataset.msgIdx, t.textContent);
      }
      if (state.renderStartIdx === 0 && state.chatArea.scrollTop === 0) break;
      state.chatArea.scrollTop = 0; await new Promise(r => setTimeout(r, 120));
    }
    return [...out].map(([i, t]) => [i, t, state.messages[i].text]);
  });
  const diff = shown.filter(([, t, m]) => t !== m);
  check('K2 the chat shows each text exactly as written', shown.length > 0 && diff.length === 0, `${shown.length} bubbles; ` + diff.slice(0, 3).map(([i, t, m]) => `#${i} ${JSON.stringify(t).slice(0, 50)} ≠ ${JSON.stringify(m).slice(0, 50)}`).join(' | '));
}

/* ---------------------------------------------------------------- K10 */
console.log('\nK10  characters this device has no font for (Phase 6 step 3)');
{
  const body = '稀有汉字 ' + CJK.join('') + ' 吉田さん';
  const r = await page.evaluate(async ({ body, cjk }) => {
    // A real bubble: the rare-character message near the top of the chat.
    const i = state.messages.findIndex(m => m.text === body);
    await navigateTo(i);
    await new Promise(res => setTimeout(res, 300));
    const row = state.chatArea.querySelector(`.msg-row[data-msg-idx="${i}"] .msg-text`);
    const chips = row ? [...row.querySelectorAll('.glyph-missing')] : [];
    const want = cjk.filter(c => glyphMissing(String.fromCodePoint(c.codePointAt(0))));
    const got = chips.map(c => c.querySelector('.gm-ch').textContent);
    // A code no font has, always: the device draws a box, so it is marked.
    const probe = document.createElement('div'); probe.className = 'msg-text'; document.body.appendChild(probe);
    renderRichText(probe, 'abc \u{3FFFD} 中文 🐷 مرحبا 𝐁𝐨𝐥𝐝 *bold* @x');
    const pChips = [...probe.querySelectorAll('.glyph-missing')].map(c => c.dataset.cp);
    const pText = probe.textContent;
    probe.remove();
    // Tap a chip: the quiet notice names the code.
    let note = '';
    if (chips[0]) { chips[0].click(); await new Promise(res => setTimeout(res, 100)); note = document.getElementById('corr-toast').classList.contains('open') ? document.getElementById('corr-toast').textContent : ''; }
    const w = chips[0] ? chips[0].getBoundingClientRect() : { width: 0, height: 0 };
    return { box: !!(typeof _glyphProbe !== 'undefined' && _glyphProbe && _glyphProbe.box), want, got, text: row && row.textContent, pChips, pText, note, code: chips[0] && chips[0].dataset.cp, title: chips[0] && chips[0].title, w: Math.round(w.width), h: Math.round(w.height) };
  }, { body, cjk: CJK });
  check('K10 this Chromium draws one box for every missing character (the probe works here)', r.box, JSON.stringify(r.box));
  check('K10 a code no font has is shown as its code; common Han, emoji, Arabic, math letters, formatting untouched', JSON.stringify(r.pChips) === '["U+3FFFD"]' && r.pText === 'abc \u{3FFFD} 中文 🐷 مرحبا 𝐁𝐨𝐥𝐝 bold @x', `${JSON.stringify(r.pChips)} ${JSON.stringify(r.pText)}`);
  check('K10 in the bubble, exactly the rare characters this device cannot draw are marked (variation selectors kept with them)', JSON.stringify(r.got.map(s => String.fromCodePoint(s.codePointAt(0)))) === JSON.stringify(r.want.map(s => String.fromCodePoint(s.codePointAt(0)))) && r.got.every((s, k) => CJK.includes(s)), `want ${r.want.length} ${r.want.join('')} · got ${r.got.length} ${r.got.join('')}`);
  check('K10 the text is unchanged (copying keeps every character); the chip is small and says what it is', r.text === body && (r.want.length === 0 || (r.w > 10 && r.w < 80 && r.h < 30 && /^U\+[0-9A-F]{4,6}$/.test(r.code) && r.title.includes(r.code))), JSON.stringify({ text: r.text === body, w: r.w, h: r.h, code: r.code }));
  check('K10 tapping a marked character explains it in a quiet notice', r.want.length === 0 || r.note.includes(r.code), r.note.slice(0, 120));
}

/* ---------------------------------------------------------------- K3 */
console.log('\nK3  search');
{
  const queries = [['🐷', "İstanbul'da buluşalım mı? 🐷"], ['🧑‍🧑‍🧒', 'see you at 🧑‍🧑‍🧒 tonight'], ['𠮷', '稀有汉字 ' + CJK.join('') + ' 吉田さん'], ['حالك', 'مرحبا كيف حالك؟ أنا بخير 123'], ['שלומך', 'שלום עולם, מה שלומך?'], ['🫩', 'new emoji ' + NEW_EMOJI.join(' ')]];
  const res = [];
  for (const [q, want] of queries) {
    const r = await page.evaluate(async ([q, want]) => {
      doSearch(q, {});
      for (let k = 0; k < 40 && !state.matches.length; k++) await new Promise(r => setTimeout(r, 50));
      return state.matches.some(i => state.messages[i].text === want);
    }, [q, want]);
    if (!r) res.push(q);
  }
  check('K3 search finds a single emoji, a ZWJ family, CJK Ext B, Arabic, Hebrew, the newest emoji', res.length === 0, 'not found: ' + res.join(' '));
  // Precomposed vs decomposed: both spellings find both.
  const nf = await page.evaluate(async () => {
    const out = {};
    for (const q of ['café', 'café']) {
      doSearch(q, {});
      for (let k = 0; k < 40 && !state.matches.length; k++) await new Promise(r => setTimeout(r, 50));
      out[q === 'café' ? 'precomposed' : 'decomposed'] = state.matches.length;
    }
    return out;
  });
  check('K3 é typed precomposed or decomposed finds the same messages', nf.precomposed > 0 && nf.precomposed === nf.decomposed, JSON.stringify(nf));
  // Highlight exactness where lower-casing changes length.
  const hl = await page.evaluate(async () => {
    const q = 'buluşalım';
    $('search-input').value = q;   // as typed: the chat's highlight reads the box
    doSearch(q, {});
    for (let k = 0; k < 40 && !state.matches.length; k++) await new Promise(r => setTimeout(r, 50));
    await goToMatch(0);
    await new Promise(r => setTimeout(r, 300));
    let inline = [...document.querySelectorAll('.msg-row.current-match .highlight')].map(e => e.textContent);
    if (!inline.length && window.CSS && CSS.highlights) {
      const curRows = [...document.querySelectorAll('.msg-row.current-match')];
      const curHl = CSS.highlights.get('wa-search-current');
      if (curRows.length && curHl) {
        inline = [];
        for (const r of curHl) {
          if (curRows.some(row => row.contains(r.startContainer))) inline.push(r.toString());
        }
      }
    }
    try { openSearchPanel(); } catch (_) {}
    await new Promise(r => setTimeout(r, 400));
    const marks = [...document.querySelectorAll('#search-panel mark')].map(e => e.textContent);
    return { inline, marks: marks.slice(0, 3) };
  });
  check('K3 the highlight marks exactly the searched word (İstanbul: lower-casing changes length)', hl.inline.length > 0 && hl.inline.every(x => x.toLowerCase() === 'buluşalım') && hl.marks.length > 0 && hl.marks.every(x => x.toLowerCase() === 'buluşalım'), JSON.stringify(hl));
  await page.fill('#search-input', '');
  await page.evaluate(() => { doSearch(''); try { closeSearchPanel(); } catch (_) {} });
  await settle(page, 300);
}

/* ---------------------------------------------------------------- K4 */
console.log('\nK4  big emoji');
{
  const r = await page.evaluate((EMOJI_ONLY) => EMOJI_ONLY.map(e => { const i = state.messages.findIndex(m => m.text === e); return [e, i >= 0 && state.messages[i].meta && state.messages[i].meta.jumbo || 0]; }), EMOJI_ONLY);
  const want = { '🫩': 1, '🐦‍🔥🍋‍🟩': 2, '🧑🏻‍❤️‍💋‍🧑🏿👩🏽‍🤝‍👨🏿🧑🏻‍❤️‍💋‍🧑🏿': 3, '🇨🇶🇸🇬': 2, '🏴󠁧󠁢󠁷󠁬󠁳󠁿': 1 };
  const bad = r.filter(([e, n]) => want[e] !== n);
  check('K4 1–3 emoji alone show large (newest, long ZWJ, tag flags)', bad.length === 0, bad.map(([e, n]) => `${e} → ${n}`).join(', '));
}

/* ---------------------------------------------------------------- K5 */
console.log('\nK5  no broken characters on any surface');
{
  const found = [];
  const look = async label => { for (const f of await scan()) found.push(label + ' ' + f); };
  await page.evaluate(() => { state.chatArea.scrollTop = state.chatArea.scrollHeight / 2; updateScrollDateIndicator(); });
  await settle(page, 300); await look('chat');
  for (const q of ['🐷', '𠮷', 'שלום', 'cafe']) {
    await page.evaluate(q => { doSearch(q, {}); try { openSearchPanel(); } catch (_) {} }, q);
    await settle(page, 500); await look('search ' + q);
  }
  await page.evaluate(() => { doSearch(''); try { closeSearchPanel(); } catch (_) {} });
  await page.evaluate(async () => {
    const ids = state.messages.map((m, i) => i).filter(i => !state.messages[i].isSystem).slice(0, 30);
    for (const i of ids) await toggleBookmark(i);
    for (const i of ids.slice(0, 10)) state.chatMeta.bookmarks[i].note = 'note ' + state.messages[i].text;
    await dbPut(state.chatMeta);   // as the note editor saves a note
    openBookmarks();
  });
  await settle(page, 400); await look('bookmarks');
  await page.keyboard.press('Escape');
  for (const p of ['today', 'story', 'words', 'days', 'collections', 'people', 'numbers', 'keepsake']) {
    await page.evaluate(p => openAnalytics(p), p);
    await page.waitForFunction(p => document.getElementById('an-body').dataset.page === p && !document.getElementById('mem-progress'), p, { timeout: 60000 }).catch(() => {});
    await settle(page, 300); await look('memories/' + p);
  }
  await page.keyboard.press('Escape');
  await page.evaluate(() => openProfileModal()); await settle(page, 300); await look('profile');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { try { openUserSwitcher($('swap-btn')); } catch (_) {} }); await settle(page, 200); await look('user switcher');
  await page.evaluate(() => { try { closeUserSwitcher(); } catch (_) {} });
  check('K5 no broken character on any surface', found.length === 0, [...new Set(found)].slice(0, 5).join(' | '));
}

/* ---------------------------------------------------------------- K8 */
console.log('\nK8  backup round trip');
{
  const before = await page.evaluate(() => JSON.stringify(Object.values(state.chatMeta.bookmarks).map(b => [b.preview, b.note || ''])));
  await fromMenu(page, 'settings-btn'); await page.waitForTimeout(300);
  await page.click('#st-tab-data');             // Settings in pages (2026-11-29): backups are on "Your data"
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('#data-export')]);
  const path = await dl.path();
  await page.keyboard.press('Escape');
  // Wipe this chat's bookmarks in memory, then import the backup.
  await page.evaluate(() => { for (const k of Object.keys(state.chatMeta.bookmarks)) delete state.chatMeta.bookmarks[k]; });
  page.once('dialog', d => d.accept());
  await page.setInputFiles('#data-import-file', path);
  await page.waitForTimeout(1500);
  const after = await page.evaluate(async () => {
    const meta = await dbGet(state.chatId);
    return JSON.stringify(Object.values((meta && meta.bookmarks) || state.chatMeta.bookmarks).map(b => [b.preview, b.note || '']));
  });
  check('K8 bookmarks and notes with torture text come back exactly from a backup', before === after && before.length > 20, before === after ? `${JSON.parse(before).length} bookmarks` : firstDiff(before, after));
}

/* ---------------------------------------------------------------- K6 */
console.log('\nK6  encodings');
{
  const zhLines = [];
  for (let i = 0; i < 80; i++) zhLines.push(`[2026/3/${1 + (i >> 4)} 下午${1 + (i % 12)}:0${i % 10}:00] 阿杰: 这是第${i}条消息，我们去老地方吃饭吧${CJK[i % CJK.length]}`);
  const zh = zhLines.join('\n') + '\n';
  const utf16 = (s, bom) => { const b = Buffer.from(s, 'utf16le'); return bom ? Buffer.concat([Buffer.from([0xFF, 0xFE]), b]) : b; };
  const cases = [['UTF-16 LE with BOM', utf16(zh, true), 80], ['UTF-16 LE without BOM (Chinese chat)', utf16(zh, false), 80]];
  const bad = Buffer.concat([Buffer.from(at('Ann', 'before the bad bytes') + '\n'), Buffer.from(at('Ann', 'bad: '), 'utf8'), Buffer.from([0xC3, 0x28, 0xFF, 0xF0, 0x9F, 0x90]), Buffer.from(' after\n' + at('Bob', 'after the bad bytes 🐷') + '\n')]);
  cases.push(['UTF-8 with invalid bytes', bad, 3]);
  const out = [];
  for (const [label, data, n] of cases) {
    await page.reload(); await page.waitForSelector('#in-zip', { state: 'attached' });
    await dropFiles(page, [{ name: '_chat.txt', data }]);
    const ok = await waitForChat(page, { timeout: 20000 }).then(() => true).catch(() => false);
    const r = ok ? await page.evaluate(() => ({ n: state.messages.filter(m => !m.isSystem).length, first: state.messages[0] && state.messages[0].text, bad: state.messages.some(m => /�/.test(m.text || '')) })) : { n: 0 };
    const good = r.n === n && (label.startsWith('UTF-8') ? r.bad : /这是第0条消息/.test(r.first || ''));
    if (!good) out.push(`${label}: ${JSON.stringify(r).slice(0, 120)}`);
  }
  check('K6 UTF-16 (with/without BOM) and invalid UTF-8 open correctly', out.length === 0, out.join(' | '));
}

/* ---------------------------------------------------------------- K7 */
console.log('\nK7  very long messages');
{
  const longText = 'word '.repeat(20000) + 'NEEDLEATTHEEND 🐷';
  const emojiWall = '🐷👨‍👩‍👧🇸🇬'.repeat(700);
  clock = 0;
  const L = [];
  for (let i = 0; i < 200; i++) L.push(at(i % 2 ? 'Ann' : 'Bob', 'filler message ' + i));
  L.push(at('Ann', longText)); L.push(at('Bob', emojiWall));
  for (let i = 0; i < 50; i++) L.push(at(i % 2 ? 'Ann' : 'Bob', 'after ' + i));
  await page.reload(); await page.waitForSelector('#in-zip', { state: 'attached' });
  const t0 = Date.now();
  await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(L.join('\n') + '\n') }]);
  await waitForChat(page, { timeout: 30000 });
  const loadMs = Date.now() - t0;
  const r = await page.evaluate(async () => {
    const i = state.messages.findIndex(m => m.text.endsWith('NEEDLEATTHEEND 🐷'));
    const t0 = performance.now(); await navigateTo(i); const navMs = performance.now() - t0;
    const row = state.messageEls[i];
    const shown = row ? row.querySelector('.msg-text').textContent.length : 0;
    doSearch('needleattheend', {});
    for (let k = 0; k < 40 && !state.matches.length; k++) await new Promise(r => setTimeout(r, 50));
    const wall = state.messages.findIndex(m => m.text.startsWith('🐷👨‍👩‍👧'));
    return { i, navMs: Math.round(navMs), shown, len: state.messages[i].text.length, found: state.matches.includes(i), wallLen: wall >= 0 ? state.messages[wall].text.length : 0 };
  });
  check('K7 a 100,000-character message and a 2,000-emoji message open, show whole, and are found', r.shown === r.len && r.found && r.wallLen === emojiWall.length && r.navMs < 1500 && loadMs < 10000, JSON.stringify({ ...r, loadMs }));
  const f = await scan();
  check('K7 …with no broken characters', f.length === 0, f.slice(0, 3).join(' | '));
}

check('K9 zero network requests', net.length === 0, net.join(', '));
check('K9 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
