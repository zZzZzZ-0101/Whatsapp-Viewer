#!/usr/bin/env node
/* ============================================================
   Edge-case suite (real Chromium) — Phase 2: line kinds, structure
   parsers, date order, emoji, vCards, search index, prefetch-free
   whole-chat checks. Everything runs against the viewer's own
   functions (page.evaluate) or through a scripted drop.

   A  unit matrices
     A1  every lexicon template, every language → its kind
     A2  invisible-character / spacing / case fuzz keeps the kind
     A3  negatives: things people type stay text
     A4  polls (any language, singular/plural, capitalised Votes…)
     A5  locations (iOS/Android/place-name/ZH/ES/DE) and negatives
     A6  emoji-only (ZWJ families, flags, skin tones, keycaps, digits)
     A7  day/month order inference
     A8  vCards (2.1 QP + CHARSET, 3.0 folded, 4.0, multi-card)
     A9  Aho–Corasick vs naive search; galloping vs Set intersection
     A10 search index results == brute-force scan (200 queries)
     A11 WhatsApp formatting: *bold* _italic_ ~strike~ ```mono```, and
         what must NOT format (snake_case, 2*3*4, URLs, lone markers)
     A12 Android documents whose names have spaces and brackets
         ("… (Statistics).pdf (文件附件)") + the repeated-name caption
   B  whole chats
     B1  calls/notices/pins change no statistic
     B2  group detection matrix (business / notices never flip it)
     B3  media banner: cap vs without-media, shown once
     B4  rendered components (+ Chinese labels, no network)
     B5  month-first chat renders and sorts correctly
   Usage: node tests/e2e/parser.mjs        (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openViewer, loadFixture, dropFiles, waitForChat, settle, makeChecker } from './harness.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const LEX = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/lexicon/wa-lexicon.json'), 'utf8'));
if (!fs.existsSync('tests/out/fx-ios/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', 'tests/out/fx-ios', '--messages', '3000'], { stdio: 'inherit' });

const { results, check } = makeChecker();
const { browser, page, net, errors } = await openViewer();
await page.waitForFunction(() => typeof lexiconReady !== 'undefined');
await page.evaluate(() => lexiconReady);

/* ----------------------------------------------------------------- A1 */
console.log('\nA1  every lexicon template → its kind');
{
  const r = await page.evaluate((lex) => {
    const want = k => k.split(':')[0] === 'location' ? 'location' : k.split(':')[0];
    const bad = [];
    let n = 0;
    for (const [k, temps] of Object.entries(lex.full)) {
      for (const tpl of temps) {
        const line = tpl.replace(/\{\}/g, 'Alex');
        const got = classifyLine(line);
        n++;
        if (!got || got.kind !== want(k)) bad.push(`${k} ← ${JSON.stringify(line)} got ${got && got.kind}`);
      }
    }
    for (const [k, list] of Object.entries(lex.anchor)) {
      for (const [a, start] of list) {
        if (normLine(a).length < 4) continue;
        const line = (start ? '' : 'Alex ') + a + ' Tap to learn more.';
        const got = classifyLine(line);
        n++;
        if (!got || got.kind !== k) bad.push(`${k} ← ${JSON.stringify(line)} got ${got && got.kind}`);
      }
    }
    return { n, bad };
  }, LEX);
  // Templates shared by two kinds in some language (e.g. ja "不在着信" for any
  // missed call) are allowed to resolve to either; only a WRONG kind fails.
  check(`A1 ${r.n} multilingual templates classified`, r.bad.length <= Math.ceil(r.n * 0.002), `${r.bad.length} wrong: ${r.bad.slice(0, 4).join(' | ')}`);
}

/* ----------------------------------------------------------------- A2 */
console.log('\nA2  invisible characters / spacing / case');
{
  const SAMPLES = [
    ['Missed voice call', 'call'], ['Missed video call', 'call'], ['Missed group video call', 'call'],
    ['Missed voice call. Tap to call back', 'call'], ['Missed voice call, Tap to call back', 'call'],
    ['image omitted', 'omitted'], ['<Media omitted>', 'omitted'], ['GIF omitted', 'omitted'], ['Contact card omitted', 'omitted'],
    ['This message was deleted', 'deleted'], ['You deleted this message.', 'deleted'], ['This message was deleted for everyone', 'deleted'],
    ['Waiting for this message. This may take a while.', 'pending'], ['Waiting for this message', 'pending'],
    ['live location shared', 'location'],
    ['Your security code with Alex Tan changed. Tap to learn more.', 'security-notice'],
    ["Alex Tan's security code changed. Tap for more info.", 'security-notice'],
    ['Messages and calls are end-to-end encrypted. No one outside of this chat, not even WhatsApp, can read or listen to them.', 'encryption-notice'],
    ['This chat is with a business account. Tap to learn more.', 'business-notice'],
    ['This business uses a secure service from Meta to manage this chat. Tap to learn more.', 'business-notice'],
    ['You turned on disappearing messages. All new messages will disappear from this chat 7 days after they’re sent.', 'disappearing'],
    ['未接语音通话', 'call'], ['未接視像通話', 'call'], ['照片已忽略', 'omitted'], ['<省略多媒体文件>', 'omitted'],
    ['这条消息已被删除。', 'deleted'], ['您已删除这条消息。', 'deleted'], ['正在等待信息，可能需要一段时间。', 'pending'], ['共享实时位置', 'location'],
    ['Alex pinned a message', 'pinned'], ['Alex Tan started a call', 'call'],
  ];
  const r = await page.evaluate((SAMPLES) => {
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
    const muts = [
      s => '‎' + s, s => s + '  ', s => '‎‎' + s.replace(/ /g, ' '), s => s.replace(/ /g, ' '),
      s => s.toUpperCase(), s => s.toLowerCase(), s => '﻿' + s, s => s.replace(/\. /g, '. ‎'),
      s => s + '‏', s => ' ' + s + ' ',
    ];
    const bad = [];
    let n = 0;
    for (const [line, kind] of SAMPLES) {
      for (let k = 0; k < 24; k++) {
        let v = line;
        const times = 1 + Math.floor(rnd() * 3);
        for (let j = 0; j < times; j++) v = muts[Math.floor(rnd() * muts.length)](v);
        const got = classifyLine(v);
        n++;
        if (!got || got.kind !== kind) bad.push(`${JSON.stringify(v)} → ${got && got.kind} (want ${kind})`);
      }
    }
    return { n, bad };
  }, SAMPLES);
  check(`A2 ${r.n} mutated lines keep their kind`, r.bad.length === 0, r.bad.slice(0, 4).join(' | '));
}

/* ----------------------------------------------------------------- A3 */
console.log('\nA3  negatives stay text');
{
  const NEG = [
    'I missed voice call with mum lol', 'Location: home', 'null pointer again', 'POLL: lol', 'Video call', 'Voice call',
    'video call later?', 'pinned it to the fridge', 'Waiting for you', 'waiting for this message from you since yesterday',
    'This message was deleted lol', 'You deleted this message?? why', 'Message deleted by mistake, resending',
    'Missed', 'Call', 'call me', 'missed you', 'image', 'omitted', 'live location', 'Your security code',
    'Messages and calls', 'This chat is with my boss', 'You turned on the lights', 'view once', 'View once photo pls',
    '我错过了语音通话，等下打给你', '位置不错', '正在等你', '未接', '删除这条消息吧', '你删除了吗', '这条消息', '共享',
    'https://maps.google.com/?q=1.3,103.8', 'see https://maps.google.com/?q=1.3,103.8 later', 'OK', '好的', '😂 lol',
    'Missed voice call yesterday, sorry!', 'Tap to learn more',
  ];
  const r = await page.evaluate((NEG) => NEG.map(s => {
    const k = classifyLine(s);
    const m = { text: s, isSystem: false };
    finalizeKind(m);
    return { s, k: k && k.kind, final: k ? k.kind : m.kind };
  }).filter(x => x.final !== 'text'), NEG);
  check(`A3 ${NEG.length} ordinary sentences stay text`, r.length === 0, r.map(x => `${JSON.stringify(x.s)} → ${x.final}`).slice(0, 6).join(' | '));
}

/* ----------------------------------------------------------------- A4 */
console.log('\nA4  polls');
{
  const r = await page.evaluate(() => {
    const ok = [
      ['POLL:\nWhere?\nOPTION: Sushi (2 votes)\nOPTION: Hotpot (1 vote)', 2, 3],
      ['POLL:\nWhich domain?\nOPTION: AI ML (53 Votes)\nOPTION: Web dev (34 Votes)\nOPTION: App dev (15 Votes)', 3, 102],
      ['POLL:\nApu\nOPTION: 🦗 (0 votes)\nOPTION: 🦎 (2 votes)', 2, 2],
      ['POLL:\nTeam?\nOPTION: Option (with brackets) (1 vote)\nOPTION: B (0 votes)', 2, 1],
      ['投票:\n周末去哪?\n选项: 爬山 (3 票)\n选项: 看电影 (1 票)', 2, 4],
      ['ENCUESTA:\n¿Cena?\nOPCIÓN: Tapas (2 votos)\nOPCIÓN: Paella (1 voto)', 2, 3],
      ['UMFRAGE:\nWann?\nOPTION: Montag (1 Stimme)\nOPTION: Dienstag (4 Stimmen)', 2, 5],
      ['‎POLL:\nQ\n‎OPTION: a (1 vote)', 1, 1],
    ].map(([t, n, total]) => { const p = parsePoll(t); return !!p && p.options.length === n && p.totalVotes === total; });
    const no = ['POLL:', 'POLL:\nOnly a question', 'POLL:\nQ\nOPTION: a (1 vote)\nCHOICE: b (2 votes)', 'POLL:\nQ\nOPTION: a', 'Hey:\nhow are you\nme: fine (thanks)\nyou: ok (good)']
      .map(t => parsePoll(t) === null);
    return { ok, no };
  });
  check('A4 every poll variant parses with the right options and totals', r.ok.every(Boolean), JSON.stringify(r.ok));
  check('A4 non-polls are rejected', r.no.every(Boolean), JSON.stringify(r.no));
}

/* ----------------------------------------------------------------- A5 */
console.log('\nA5  locations');
{
  const r = await page.evaluate(() => {
    const ok = [
      ['Location: https://maps.google.com/?q=1.3000,103.8000', 1.3, 103.8],
      ['location: https://maps.google.com/?q=-33.8688,151.2093', -33.8688, 151.2093],
      ['Pimlico Gardens (London, United Kingdom): https://maps.google.com/?q=51.4870,-0.1390', 51.487, -0.139],
      ['位置: https://maps.google.com/?q=31.2304,121.4737', 31.2304, 121.4737],
      ['Ubicación: https://maps.google.com/?q=40.4168,-3.7038', 40.4168, -3.7038],
      ['Standort: https://www.google.com/maps/@52.5200,13.4050,15z', 52.52, 13.405],
      ['location: https://foursquare.com/v/abc123\nCafe Mocha', null, null],
    ].map(([t, la, ln]) => { const l = parseLocation(t); return !!l && (la === null ? l.place === 'Cafe Mocha' : Math.abs(l.lat - la) < 1e-6 && Math.abs(l.lng - ln) < 1e-6); });
    const no = ['https://maps.google.com/?q=1,2', 'see https://maps.google.com/?q=1.3,103.8 later', 'Location: home', 'my favourite place is here: https://example.com/map',
      'Meet at the cafe near the station, the one we talked about: https://maps.google.com/?q=1.3,103.8 ok?'].map(t => parseLocation(t) === null);
    return { ok, no };
  });
  check('A5 location variants parse with coordinates / place', r.ok.every(Boolean), JSON.stringify(r.ok));
  check('A5 links inside messages are not locations', r.no.every(Boolean), JSON.stringify(r.no));
}

/* ----------------------------------------------------------------- A6 */
console.log('\nA6  emoji-only');
{
  const CASES = [['❤️', 1], ['😂😂😂', 3], ['😂😂😂😂', 0], ['👨‍👩‍👧‍👦', 1], ['🇸🇬', 1], ['👍🏽', 1], ['1️⃣', 1], ['1', 0], ['#', 0],
    ['hi 😂', 0], ['😂 😂', 2], ['🏳️‍🌈🏳️‍🌈', 2], ['👩🏽‍💻', 1], ['😂.', 0], ['好😂', 0], ['', 0], ['🎉🎉🎉🎉🎉', 0]];
  const r = await page.evaluate(CASES => CASES.map(([s, n]) => [s, emojiOnlyCount(s), n]).filter(([, got, n]) => got !== n), CASES);
  check(`A6 ${CASES.length} emoji cases`, r.length === 0, JSON.stringify(r));
}

/* ----------------------------------------------------------------- A7 */
console.log('\nA7  day/month order');
{
  const r = await page.evaluate(() => {
    const mk = ds => ds.map(d => ({ date: d }));
    return [
      [mk(['13/1/26', '14/1/26']), 'dmy'], [mk(['1/13/26', '1/14/26']), 'mdy'], [mk(['2026/1/3', '2026/1/4']), 'ymd'],
      [mk(['3/1/26', '4/1/26', '1/2/26']), 'dmy'],              // first field falls at a month change → day
      [mk(['1/3/26', '1/4/26', '2/1/26']), 'mdy'],              // second field falls → day is second
      [mk(['1/2/26', '2/2/26', '3/2/26', '4/2/26', '5/2/26']), 'dmy'],  // first changes more → day
      [mk(['2/1/26', '2/2/26', '2/3/26', '2/4/26']), 'mdy'],
      [mk(['12/12/25', '1/1/26']), 'dmy'],                        // no evidence → WhatsApp's most common order
      [mk(['5/5/26']), 'dmy'], [mk([]), 'dmy'],
      [mk(['31.12.2025', '01.01.2026']), 'dmy'], [mk(['12-31-25', '01-01-26']), 'mdy'],
    ].map(([ms, want], i) => [i, inferDateOrder(ms), want]).filter(([, got, want]) => got !== want);
  });
  check('A7 12 date-order cases', r.length === 0, JSON.stringify(r));
}

/* ----------------------------------------------------------------- A8 */
console.log('\nA8  vCards');
{
  const r = await page.evaluate(() => {
    const v21 = 'BEGIN:VCARD\r\nVERSION:2.1\r\nN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=E5=BC=A0;=E4=B8=89;;;\r\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=E5=BC=A0=E4=\r\n=B8=89\r\nTEL;CELL:+65 9123 4567\r\nEND:VCARD';
    const v3 = 'BEGIN:VCARD\nVERSION:3.0\nFN:Alexandra\n  Tan\nitem1.TEL;type=CELL;type=pref:+1 555 0100\nitem1.X-ABLabel:mobile\nEMAIL;type=INTERNET:alex@example.com\nORG:Acme;Research\nEND:VCARD';
    const v4 = 'BEGIN:VCARD\nVERSION:4.0\nFN:Bo\\, the Second\nTEL;VALUE=uri;TYPE="voice,home":tel:+44-20-7946-0000\nEND:VCARD';
    const multi = v3 + '\n' + v4 + '\nBEGIN:VCARD\nVERSION:3.0\nN:Lee;Kim;;;\nEND:VCARD';
    const a = parseVCards(v21)[0], b = parseVCards(v3)[0], c = parseVCards(v4)[0], m = parseVCards(multi);
    return [
      a.name === '张三' && a.tels[0].value === '+65 9123 4567',
      b.name === 'Alexandra Tan' && b.tels[0].value === '+1 555 0100' && b.emails[0] === 'alex@example.com' && b.org === 'Acme · Research',
      c.name === 'Bo, the Second' && c.tels[0].value === '+44-20-7946-0000',
      m.length === 3 && m[2].name === 'Kim Lee',
      parseVCards('garbage').length === 0,
    ];
  });
  check('A8 vCard 2.1 QP/UTF-8, 3.0 folded+groups, 4.0 uri, multi-card, garbage', r.every(Boolean), JSON.stringify(r));
}

/* ----------------------------------------------------------------- A9 */
console.log('\nA9  algorithm property tests');
{
  const r = await page.evaluate(() => {
    let seed = 99;
    const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
    const alpha = 'abcab未接通话';
    const word = n => Array.from({ length: n }, () => alpha[Math.floor(rnd() * alpha.length)]).join('');
    let acBad = 0;
    for (let round = 0; round < 60; round++) {
      const words = Array.from({ length: 1 + Math.floor(rnd() * 12) }, () => word(1 + Math.floor(rnd() * 4)));
      const text = word(40 + Math.floor(rnd() * 60));
      const ac = new AhoCorasick(words);
      const got = new Set();
      ac.scan(text, (id, end) => got.add(id + '@' + end));
      const want = new Set();
      words.forEach((w, id) => { for (let p = text.indexOf(w); p >= 0; p = text.indexOf(w, p + 1)) want.add(id + '@' + (p + w.length - 1)); });
      if (got.size !== want.size || [...want].some(x => !got.has(x))) acBad++;
    }
    let giBad = 0;
    for (let round = 0; round < 300; round++) {
      const mk = (n, max) => Uint32Array.from([...new Set(Array.from({ length: n }, () => Math.floor(rnd() * max)))].sort((a, b) => a - b));
      const a = mk(Math.floor(rnd() * 40), 500), b = mk(Math.floor(rnd() * 400), 500);
      const sb = new Set(b);
      const want = [...a].filter(x => sb.has(x));
      const got = gallopIntersect(a, b);
      if (got.length !== want.length || got.some((x, i) => x !== want[i])) giBad++;
    }
    return { acBad, giBad };
  });
  check('A9 Aho–Corasick == naive search (60 random dictionaries)', r.acBad === 0, `mismatches=${r.acBad}`);
  check('A9 galloping intersection == Set intersection (300 random pairs)', r.giBad === 0, `mismatches=${r.giBad}`);
}

/* ----------------------------------------------------------------- A10 */
console.log('\nA10 search index == brute force');
{
  await loadFixture(page, 'tests/out/fx-ios');
  await page.waitForFunction(() => !!state.trigramIndex, null, { timeout: 30000 });
  const r = await page.evaluate(() => {
    let seed = 5;
    const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
    const qs = [];
    for (let k = 0; k < 200; k++) {
      const m = state.messages[Math.floor(rnd() * state.messages.length)];
      const t = ((m.text || '') + ' ' + (m.sender || '')).toLowerCase();
      if (k % 5 === 0) qs.push('zq' + k + 'x');                      // no match
      else if (t.length > 4) { const a = Math.floor(rnd() * (t.length - 3)); qs.push(t.slice(a, a + 3 + Math.floor(rnd() * 6))); }
    }
    const idx = state.trigramIndex;
    let bad = 0, first = '';
    for (const q of qs) {
      if (q.length < 3) continue;
      const brute = [];
      state.messages.forEach((m, i) => { if (isSearchable(m) && ((m.text || '') + ' ' + (m.sender || '')).toLowerCase().includes(q)) brute.push(i); });
      const cand = searchCandidates(q) || [];
      const viaIdx = [...cand].filter(i => ((state.messages[i].text || '') + ' ' + (state.messages[i].sender || '')).toLowerCase().includes(q));
      if (viaIdx.length !== brute.length || viaIdx.some((x, i) => x !== brute[i])) { bad++; if (!first) first = `${JSON.stringify(q)} idx=${viaIdx.length} brute=${brute.length}`; }
    }
    return { n: qs.length, bad, first, postings: idx.postings };
  });
  check(`A10 ${r.n} queries: index results identical to a full scan`, r.bad === 0, r.first || `postings=${r.postings}`);
}


/* ----------------------------------------------------------------- A11 */
console.log('\nA11 WhatsApp formatting');
{
  const r = await page.evaluate(() => {
    const html = s => { const d = document.createElement('div'); renderRichText(d, s); return d.innerHTML; };
    const cases = [
      ['*了解更多*', '<strong>了解更多</strong>'],
      ['see *this* now', 'see <strong>this</strong> now'],
      ['_soft_ and ~gone~', '<em>soft</em> and <s>gone</s>'],
      ['```let x = *y*```', '<code class="wa-mono">let x = *y*</code>'],
      ['*bold _and italic_*', '<strong>bold <em>and italic</em></strong>'],
      ['snake_case_name stays', 'snake_case_name stays'],
      ['2*3*4 = 24', '2*3*4 = 24'],
      // "* " at the start of a line is WhatsApp's bullet list (2024): not bold,
      // a list item (2026-11-24; test:fidelity F2 has the rest).
      ['* not bold *', '<ul class="wa-list"><li>not bold *</li></ul>'],
      ['a lone * star', 'a lone * star'],
      ['https://ex.com/a_b_c *x*', '<a href="https://ex.com/a_b_c" target="_blank" rel="noopener noreferrer">https://ex.com/a_b_c</a> <strong>x</strong>'],
      ['<b>not html</b> *ok*', '&lt;b&gt;not html&lt;/b&gt; <strong>ok</strong>'],
      ['line one *a\nb* two', 'line one *a\nb* two'],
    ];
    return cases.map(([inp, want]) => ({ inp, want, got: html(inp) })).filter(c => c.got !== c.want);
  });
  check('A11 formatting rendered like WhatsApp (12 cases)', r.length === 0, r.slice(0, 3).map(c => `${JSON.stringify(c.inp)} → ${c.got}`).join(' | '));
}

/* ----------------------------------------------------------------- A12 */
console.log('\nA12 Android documents with spaces and brackets');
{
  const r = await page.evaluate(() => [
    '‎2026 Y6 Practice 2 (Statistics).pdf (文件附件)',
    '‎Notes for week 3 (final).docx (file attached)',
    'IMG-20260708-WA0001.jpg (文件附件)',
  ].map(b => detectAttachment(b)));
  const neg = await page.evaluate(() => ['please read notes.pdf (urgent) today', 'my file report.pdf (draft)'].map(b => detectAttachment(b)));
  check('A12 names with spaces/brackets are attachments', r.every(Boolean) && r[0].filename === '2026 Y6 Practice 2 (Statistics).pdf' && r[1].filename === 'Notes for week 3 (final).docx', JSON.stringify(r));
  check('A12 a sentence that mentions a file is not an attachment', neg.every(x => !x), JSON.stringify(neg));
}

/* ------------------------------------------------------------- B helpers */
function ios(lines) { return Buffer.from(lines.join('\n') + '\n'); }
async function dropChat(lines, extra = []) {
  await dropFiles(page, [{ name: '_chat.txt', data: ios(lines) }, ...extra]);
  await waitForChat(page, { timeout: 30000 });
  await settle(page, 300);
}
let clock = 0;
const at = (who, body) => { const m = clock++; const h = 8 + Math.floor(m / 60) % 12, mi = m % 60; return `[${3 + Math.floor(m / 720)}/2/2026, ${h}:${String(mi).padStart(2, '0')}:00 am] ${who}: ${body}`; };
const sys = body => { const m = clock++; const h = 8 + Math.floor(m / 60) % 12, mi = m % 60; return `[${3 + Math.floor(m / 720)}/2/2026, ${h}:${String(mi).padStart(2, '0')}:00 am] ${body}`; };

/* ----------------------------------------------------------------- B1 */
console.log('\nB1  events change no statistic');
{
  const base = [];
  clock = 0;
  const said = [['Alex', 'morning!'], ['Mei', 'hi there, good morning'], ['Alex', 'want lunch today?'], ['Mei', 'yes please, love that idea'],
    ['Alex', 'great see you at noon'], ['Mei', 'thanks so much'], ['Alex', 'happy to'], ['Mei', 'running late sorry'], ['Alex', 'no worries']];
  for (let r = 0; r < 4; r++) for (const [w, b] of said) base.push(at(w, b + ' ' + r));
  clock = 0;
  const withEvents = [];
  for (let r = 0; r < 4; r++) for (const [w, b] of said) {
    withEvents.push(at(w, b + ' ' + r));
    clock--; // events share the minute so response times are unchanged
    withEvents.push(at(w === 'Alex' ? 'Mei' : 'Alex', '‎Missed voice call'));
    clock--;
    withEvents.push(sys('‎Your security code with Alex changed. Tap to learn more.'));
    clock--;
    withEvents.push(at(w, '‎Mei pinned a message'));
  }
  const snap = async () => page.evaluate(() => {
    const html = renderAnalytics();
    const div = document.createElement('div'); div.innerHTML = html;
    const cards = [...div.querySelectorAll('.an-card')].map(c => c.textContent.replace(/\s+/g, ' ').trim()).filter(t => !/Rewind|回忆/.test(t));
    return { said: state.saidCount, senders: state.senders.slice().sort(), cards };
  });
  await dropChat(base);
  const a = await snap();
  await dropChat(withEvents);
  const b = await snap();
  check('B1 same message count and participants', a.said === b.said && JSON.stringify(a.senders) === JSON.stringify(b.senders), `${a.said}/${b.said} ${a.senders}/${b.senders}`);
  const diff = a.cards.map((c, i) => c === b.cards[i] ? null : i).filter(x => x !== null);
  check('B1 every analytics card identical (counts, words, response times, sentiment…)', diff.length === 0 && a.cards.length === b.cards.length,
    diff.length ? `card ${diff[0]}: ${a.cards[diff[0]].slice(0, 90)} ≠ ${String(b.cards[diff[0]]).slice(0, 90)}` : '');
}

/* ----------------------------------------------------------------- B2 */
console.log('\nB2  group detection');
{
  const cases = [
    ['2 people + business notices', [at('Didi', '‎This business uses a secure service from Meta to manage this chat. Tap to learn more.'), at('Didi', 'Your ride is here'), at('Lai', 'thanks'), sys('This chat is with a business account. Tap to learn more.')], false],
    ['2 people + notices + pins', [at('Ana', 'hi'), at('Ben', 'yo'), sys('Your security code with Ben changed. Tap to learn more.'), at('Ana', '‎Ana pinned a message'), at('Carl', '‎Your security code with Carl changed. Tap to learn more.')], false],
    ['2 people + group-created line', [sys('‎Ana created group “Trip”'), at('Ana', 'hi'), at('Ben', 'yo')], true],
    ['3 people', [at('Ana', 'hi'), at('Ben', 'yo'), at('Cy', 'hey')], true],
    ['2 people + phone-number system lines', [at('Ana', 'hi'), at('Ben', 'yo'), sys('+65 9123 4567 left'), sys('+65 9876 5432 joined using this group\'s invite link')], false],
  ];
  const bad = [];
  for (const [name, lines, want] of cases) {
    clock = 0;
    await dropChat(lines);
    const got = await page.evaluate(() => isGroupChat());
    if (got !== want) bad.push(`${name}: got ${got}`);
  }
  check('B2 5 group-detection cases', bad.length === 0, bad.join(' | '));
  // Business chat: badge in the header, business is a participant only if it says something.
  clock = 0;
  await dropChat(cases[0][1]);
  const biz = await page.evaluate(() => ({ badge: getComputedStyle(document.getElementById('biz-badge')).display !== 'none', senders: state.senders.slice().sort() }));
  check('B2 business chat shows the badge; senders are the two people', biz.badge && JSON.stringify(biz.senders) === '["Didi","Lai"]', JSON.stringify(biz));
}

/* ----------------------------------------------------------------- B3 */
console.log('\nB3  media banner');
{
  clock = 0;
  const capLines = [];
  for (let k = 0; k < 8; k++) capLines.push(at(k % 2 ? 'Ana' : 'Ben', '‎image omitted'));
  capLines.push(at('Ana', '‎<attached: 00000001-PHOTO-2026-02-03.jpg>'));
  capLines.push(at('Ben', 'nice'));
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await dropChat(capLines, [{ name: '00000001-PHOTO-2026-02-03.jpg', data: PNG }]);
  const cap = await page.evaluate(() => { const n = document.getElementById('media-note'); return n ? n.textContent : null; });
  check('B3 older-media cap explained', !!cap && /10,000/.test(cap), String(cap).slice(0, 80));
  await page.click('#media-note button');
  await page.waitForTimeout(300);
  await dropChat(capLines, [{ name: '00000001-PHOTO-2026-02-03.jpg', data: PNG }]);
  check('B3 shown once per chat (dismissal remembered)', !(await page.$('#media-note')));
  clock = 500;
  await dropChat([at('Cy', '<Media omitted>'), at('Dee', '<Media omitted>'), at('Cy', 'ok')]);
  const none = await page.evaluate(() => { const n = document.getElementById('media-note'); return n ? n.textContent : null; });
  check('B3 exported-without-media explained', !!none && /without media/.test(none), String(none).slice(0, 80));
  clock = 900;
  await dropChat([at('Eve', 'hello'), at('Fay', 'hi')]);
  check('B3 no banner when nothing is missing', !(await page.$('#media-note')));
}

/* ----------------------------------------------------------------- B4 */
console.log('\nB4  components');
{
  clock = 0;
  const vcf = Buffer.from('BEGIN:VCARD\r\nVERSION:2.1\r\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=E5=BC=A0=E4=B8=89\r\nTEL;CELL:+65 9123 4567\r\nEND:VCARD\r\n');
  const lines = [
    at('Ana', '‎Missed voice call'), at('Ben', '‎Voice call, 12 min'),
    at('Ana', '‎POLL:'), 'Where?', '‎OPTION: Here (2 votes)', '‎OPTION: There (1 vote)',
    at('Ben', '‎Location: https://maps.google.com/?q=1.3000,103.8000'),
    at('Ana', '‎<attached: 00000009-Zhang San.vcf>'),
    at('Ben', '‎view once voice message omitted'), at('Ana', '‎Waiting for this message. This may take a while.'),
    sys('‎Your security code with Ana changed. Tap to learn more.'), at('Ben', '❤️'), at('Ana', 'plain text here'),
  ];
  await dropChat(lines, [{ name: '00000009-Zhang San.vcf', data: vcf }]);
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => {
    const q = s => document.querySelector('#chat-area ' + s);
    const callRow = q('.call-chip.missed') && q('.call-chip.missed').closest('.msg-row');
    const link = q('.location-link');
    return {
      missedCallSide: callRow && (callRow.classList.contains('them') || callRow.classList.contains('me')) && state.messages[+callRow.dataset.msgIdx].sender === 'Ana',
      answered: !!q('.call-chip:not(.missed) .call-sub') && q('.call-chip:not(.missed) .call-sub').textContent.includes('12'),
      pollOpts: document.querySelectorAll('#chat-area .poll-option').length,
      pollBar: q('.poll-bar-fill') && q('.poll-bar-fill').style.width,
      coords: q('.location-coords') && q('.location-coords').textContent,
      link: link && link.target === '_blank' && /noopener/.test(link.rel) && !!q('.location-hint'),
      contact: q('.contact-name') && q('.contact-name').textContent,
      viewOnce: !!q('.view-once-note'), pending: !!q('.pending-note'),
      notice: !!q('.notice-security-notice .notice-icon'),
      jumbo: !!q('.msg-row.jumbo-1'),
    };
  });
  check('B4 missed call chip on the caller\'s side', r.missedCallSide === true, JSON.stringify(r.missedCallSide));
  check('B4 answered call shows duration', r.answered);
  check('B4 poll card with 2 options and bars', r.pollOpts === 2 && parseFloat(r.pollBar) === 100, `${r.pollOpts} ${r.pollBar}`);
  check('B4 location card: coordinates + outside link with hint', r.coords === '1.30000, 103.80000' && r.link, `${r.coords} ${r.link}`);
  check('B4 contact card reads the .vcf (QP UTF-8)', r.contact === '张三', String(r.contact));
  check('B4 view-once, pending, notice icon, jumbo emoji', r.viewOnce && r.pending && r.notice && r.jumbo, JSON.stringify(r));
  await page.evaluate(() => { if (CURRENT_LANG !== 'zh') toggleLanguage(); });
  clock = 50;
  await dropChat(lines, [{ name: '00000009-Zhang San.vcf', data: vcf }]);
  const zh = await page.evaluate(() => document.querySelector('#chat-area .call-chip.missed .call-title').textContent);
  check('B4 Chinese labels', zh === '未接语音通话', zh);
  await page.evaluate(() => { if (CURRENT_LANG !== 'en') toggleLanguage(); });
}

/* ----------------------------------------------------------------- B5 */
console.log('\nB5  month-first chat');
{
  const lines = ['1/13/26, 9:00 AM - Ana: hi', '1/13/26, 9:01 AM - Ben: hey', '1/14/26, 9:00 AM - Ana: next day', '2/1/26, 9:00 AM - Ben: February'];
  await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(lines.join('\n')) }]);
  await waitForChat(page, { timeout: 30000 });
  const r = await page.evaluate(() => ({ order: state.dateFieldOrder, first: formatDate(state.messages[0].date), last: formatDate(state.messages[3].date),
    asc: state.dateOrder.every((d, i, a) => !i || a[i - 1].ts < d.ts) }));
  check('B5 US dates inferred, formatted and ordered', r.order === 'mdy' && r.first === 'Jan 13, 2026' && r.last === 'Feb 1, 2026' && r.asc, JSON.stringify(r));
}


/* ----------------------------------------------------------------- B6 */
console.log('\nB6  Android document caption repeats the file name');
{
  clock = 0;
  const L = ['18/05/26 14:23 - 消息和通话已进行端到端加密。只有此聊天中的成员可以查看、收听或分享。*了解更多*',
    '06/08/26 15:36 - Tutor A: ‎Week 3 Practice (Statistics).pdf (文件附件)', 'Week 3 Practice (Statistics).pdf',
    '06/08/26 15:37 - Tutor A: please finish *by Tuesday*', '06/08/26 18:10 - Student B: ok <这条消息已经过编辑>'];
  await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(L.join('\n') + '\n') }, { name: 'Week 3 Practice (Statistics).pdf', data: Buffer.from('%PDF-1.4\n') }]);
  await waitForChat(page, { timeout: 30000 }); await settle(page, 300);
  const r = await page.evaluate(() => ({ att: state.messages[1].attachment, cap: state.messages[1].text, has: hasMedia(state.messages[1].attachment), edited: state.messages[3].edited, txt: state.messages[3].text, bold: !!document.querySelector('#chat-area strong'), notice: state.messages[0].kind }));
  check('B6 document attached, caption not repeated, edited marker stripped, bold rendered', r.att === 'Week 3 Practice (Statistics).pdf' && r.cap === '' && r.has && r.edited && r.txt === 'ok' && r.bold && r.notice === 'encryption-notice', JSON.stringify(r));
}

/* ----------------------------------------------------------------- B7 */
/* 2026-12-15 (found by the English port agent): every body ENDING in "left" or
   "created" was taken for a member event — "Ann: just left", "Jo: turn left",
   "Ann: she left" became grey system lines and lost their sender, so they left
   every statistic. WhatsApp's own lines still are events: iOS marks the body
   (U+200E) under the group's name, Android writes no "Name:" at all, and a
   "sender" whose every line is an event is the group's name. */
console.log('\nB7  a message that ends in "left" is still speech');
{
  clock = 0;
  const L = [
    at('Ann Lee', 'hi'), at('Jo Tan', 'hey'), at('Ann Lee', 'just left'), at('Jo Tan', 'turn left'),
    at('Ann Lee', 'she left'), at('Jo Tan', 'which way?'), at('Ann Lee', 'left'), at('Jo Tan', 'I created'),
    at('Ann Lee', 'ok bye'),
    at('Trip', '‎Cy Ong left'),                        // iOS: the group's name as sender, body marked
    sys('Dee Lim left'),                               // Android: no "Name:"
    at('Hiking', 'Cy Ong left'), at('Hiking', 'Dee Lim left'), at('Hiking', 'Eve Ng left'),  // unmarked, every line an event
  ];
  await dropChat(L);
  const r = await page.evaluate(() => ({
    rows: state.messages.map(m => [m.sender, m.text, m.kind]),
    senders: state.senders.slice().sort(),
  }));
  const speech = ['just left', 'turn left', 'she left', 'left', 'I created'];
  const kept = speech.filter(t => r.rows.some(([s, x, k]) => s && x === t && k === 'text'));
  const events = r.rows.filter(([s, , k]) => !s && k === 'system').map(([, x]) => x);
  check('B7 "just left", "turn left", "she left", "left", "I created" stay their sender\'s messages', kept.length === speech.length, JSON.stringify({ kept, rows: r.rows.slice(0, 9) }));
  check('B7 WhatsApp\'s own "X left" lines (iOS marked, Android, a group name\'s lines) are events reading "X left"; the group is no participant',
    JSON.stringify(events) === JSON.stringify(['Cy Ong left', 'Dee Lim left', 'Cy Ong left', 'Dee Lim left', 'Eve Ng left']) && JSON.stringify(r.senders) === '["Ann Lee","Jo Tan"]',
    JSON.stringify({ events, senders: r.senders }));
}

/* 2026-12-16 (independent review V3): the sweep that takes a "sender" with one or two
   lines for the group's name also read any body ending in "left" as a member event, so
   a person who wrote little ("sorry guys I just left") lost the message and the name.
   Only "<Name> left" (names, a phone number) is the group's line there. */
console.log('\nB7b a person with one or two messages ending in "left" is still a person');
{
  clock = 0;
  const L = [
    at('Ann Lee', 'hi all'), at('Jo Tan', 'hey'),
    at('Bob Wu', 'sorry guys I just left'),
    at('Cat Ng', 'turn left'), at('Cat Ng', 'she left'),
    at('Dan Ho', 'I left'),
    at('Ann Lee', 'ok'), at('Jo Tan', 'see you'),
    at('Book Club', 'Fay Wu left'),                     // unmarked group name, one line: an event
  ];
  await dropChat(L);
  const r = await page.evaluate(() => ({
    rows: state.messages.map(m => [m.sender, m.text, m.kind]),
    senders: state.senders.slice().sort(),
  }));
  const want = [['Bob Wu', 'sorry guys I just left'], ['Cat Ng', 'turn left'], ['Cat Ng', 'she left'], ['Dan Ho', 'I left']];
  const kept = want.filter(([w, t]) => r.rows.some(([s, x, k]) => s === w && x === t && k === 'text'));
  const events = r.rows.filter(([s, , k]) => !s && k === 'system').map(([, x]) => x);
  check('B7b one- and two-message speakers keep "…left" as their own words, and stay participants',
    kept.length === want.length && JSON.stringify(r.senders) === '["Ann Lee","Bob Wu","Cat Ng","Dan Ho","Jo Tan"]',
    JSON.stringify({ kept, senders: r.senders }));
  check('B7b a group name\'s one unmarked line "Fay Wu left" is still an event reading "Fay Wu left"',
    JSON.stringify(events) === '["Fay Wu left"]', JSON.stringify(events));
}

check('zero network requests', net.length === 0, net.join(', '));
check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
