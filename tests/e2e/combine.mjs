#!/usr/bin/env node
/* ============================================================
   Combine-exports suite (real Chromium) — Phase 3.5.

   One invented chat exported twice (tests/gen-two-exports.mjs): the
   friend's iPhone (English, whole history, the user saved as "Li Lai",
   old photos omitted) and the user's own Android phone after reinstalling
   (Chinese, from 18 May, own name "Lai Li", every photo, clock 60 min
   ahead).

     M1  both zips dropped → the chooser offers "combine" → one chat
     M2  every message exactly once (no duplicates, nothing lost), in order
     M3  the 60-minute clock offset is found
     M4  "Lai Li" is paired with "Li Lai": two people
     M5  photos: a real file wherever either export has one
     M6  deleted in the friend's export, kept in yours → the words win
     M7  three identical "ok"s in one minute stay three
     M8  the reply quote points at the right message after merging
     M9  a divider marks where your export starts
     M10 "Which one are you?" — chosen once, remembered
     M11 corrections made in the combined chat survive re-combining, and
         show when the friend's export is opened alone (same identity)
     M12 two different chats are refused, with an explanation
     M13 "Add another export of this chat" from an open chat
     M14 render-window invariant, no network, no page errors
     E1  your export in Chinese 12-hour time (2026/5/18 下午3:23) still lines up
     E2  the same export dropped twice adds nothing
   Regression scenarios from the independent review (2026-10-11):
     RC1 bookmarks follow their message in the combined chat, in the
         friend's export alone, and old index-keyed bookmarks still work
     RC2 two different chats (no overlap, no shared people) are refused,
         fast, even at 60k × 12k
     RC3 an exact match is never stolen by a weak one (no duplicate)
     RC4 the same event worded differently on each phone pairs up
     RC5 a date-order correction of an export is used when combining
     RC6 半夜 / 夜里 / 午夜 times; RC7 formatting on a 65k-character line
     RC8 colliding file names show without their internal prefix
     RC9 an export that can't be read leaves the open chat open
     RC10 your own deletion in your export reads "You deleted…"
     RC11 the name pairing is shown and can be undone
     RC12 "just reading" re-renders through the DOM queue
     F1  123k + 60k messages: the merge itself in < 1.5 s

   Usage: node tests/e2e/combine.mjs      (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openViewer, loadZip, waitForChat, settle, makeChecker, dropFiles } from './harness.mjs';
import { zipDir } from '../zip-writer.mjs';

const { results, check } = makeChecker();
const DIR = 'tests/out/fx-two';
execFileSync('node', ['tests/gen-two-exports.mjs', '--out', DIR, '--messages', '3000', '--offset', '60'], { stdio: 'ignore' });
const truth = JSON.parse(fs.readFileSync(`${DIR}/truth.json`, 'utf8'));
fs.writeFileSync(`${DIR}/A.zip`, zipDir(`${DIR}/A`, { prefix: 'WhatsApp Chat - Li Lai/' }));
fs.writeFileSync(`${DIR}/B.zip`, zipDir(`${DIR}/B`, { prefix: 'WhatsApp Chat - Chung Chen/' }));

const invariant = page => page.evaluate(() => {
  let bad = 0;
  for (let i = 0; i < state.messageEls.length; i++) {
    const el = state.messageEls[i], inWin = i >= state.renderStartIdx && i < state.renderEndIdx;
    if (el && (!inWin || !el.isConnected)) bad++;
  }
  return bad;
});
const combineFromChooser = async (page, first = false) => {
  if (first) await loadZip(page, [`${DIR}/A.zip`, `${DIR}/B.zip`], { waitChat: false });
  else await page.evaluate(() => openChatChooser());          // the 🗂 button: same list until reload
  await page.waitForSelector('#chat-chooser.open .cc-combine', { timeout: 30000 });
  await page.click('#chat-chooser .cc-combine');
  await waitForChat(page, { timeout: 60000 });
  await settle(page, 400);
};

const { browser, page, net, errors } = await openViewer();

/* ---------------------------------------------------------------- M1–M9 */
console.log('\nM1–M9  combining the friend\'s export and yours');
await combineFromChooser(page, true);
const r = await page.evaluate(() => {
  const said = state.messages.filter(m => !m.isSystem);
  const texts = said.filter(m => m.text && /#\d+$/.test(m.text)).map(m => m.text);
  const dupes = texts.length - new Set(texts).size;
  let back = 0;
  for (let i = 1; i < state.messages.length; i++) if (state.messages[i]._ts < state.messages[i - 1]._ts) back++;
  return { said: said.length, dupes, back, report: state.combineReport, senders: state.senders.slice(),
    photos: said.filter(m => m.attachment && hasMedia(m.attachment)).length,
    omitted: said.filter(m => m.attachmentMissing).length,
    seams: state.messages.filter(m => m.meta && m.meta.seam).map(m => m.meta.seam) };
});
check('M1 the chooser\'s "combine" opened one chat', r.said > 0 && r.report && r.report.exports === 2, JSON.stringify(r.report));
check('M2 every message exactly once, in time order', r.said === truth.messages && r.dupes === 0 && r.back === 0, `said ${r.said} vs ${truth.messages}, dupes ${r.dupes}, out of order ${r.back}`);
check('M3 the 60-minute clock offset is found', r.report.offsets[0] === -60 * 60000, String(r.report.offsets));
check('M4 "Lai Li" ↔ "Li Lai": two people', r.senders.length === 2 && r.senders.includes('Li Lai') && !r.senders.includes('Lai Li'), JSON.stringify(r.senders));
check('M5 a real photo wherever either export has one', r.photos >= truth.photosSinceReinstall && r.photos >= truth.photosWithFileInA, `photos ${r.photos}, omitted ${r.omitted}`);
const r2 = await page.evaluate(t => {
  const del = state.messages.find(m => (m.text || '') === t.deleted);
  const oks = state.messages.filter(m => m.text === 'ok');
  const reply = state.messages.find(m => (m.text || '') === t.reply);
  return { del: !!del && !del.isDeleted, okRuns: oks.length,
    quote: reply && reply.quotedIdx != null ? state.messages[reply.quotedIdx].text : null };
}, truth);
check('M6 deleted in one export, kept in the other → the words win', r2.del);
const okInMaster = JSON.parse(execFileSync('node', ['-e', `
  const fs=require('fs');const a=fs.readFileSync('${DIR}/A/_chat.txt','utf8').split('\\n');
  console.log(JSON.stringify(a.filter(l=>/: ok$/.test(l)).length))`]).toString());
check('M7 identical "ok"s are neither merged nor doubled', r2.okRuns === okInMaster, `${r2.okRuns} vs ${okInMaster}`);
check('M8 the reply quote points at the right message', r2.quote === truth.quoted, String(r2.quote));
check('M9 a divider marks where your export starts (and no false "ends here")', r.seams.join() === 'start', JSON.stringify(r.seams));
const seamText = await page.evaluate(() => { const i = state.messages.findIndex(m => m.meta && m.meta.seam === 'start'); goToMessageByIdx(i); return i; });
await settle(page, 500);
const seamShown = await page.evaluate(i => (document.querySelector(`#chat-area .msg-row[data-msg-idx="${i}"]`) || {}).textContent || '', seamText);
check('M9 …and reads in the current language', /From here on, messages from the export/.test(seamShown), seamShown.trim().slice(0, 80));
check('M14 invariant after combining', (await invariant(page)) === 0);

/* ---------------------------------------------------------------- M10 */
console.log('\nM10  "Which one are you?"');
{
  const shown = await page.evaluate(() => !!document.querySelector('#who-note .who-btn'));
  await page.click('#who-note .who-btn[data-who="Li Lai"]');
  await settle(page, 300);
  const after = await page.evaluate(() => ({ me: state.myName, note: !!document.getElementById('who-note'), mine: document.querySelectorAll('#chat-area .msg-row.me').length }));
  check('M10 asked once, answer applied', shown && after.me === 'Li Lai' && !after.note && after.mine > 0, JSON.stringify(after));
}

/* ---------------------------------------------------------------- M11 */
console.log('\nM11  corrections across re-combining and the single export');
{
  // A correction on a message that only the friend's export has (before May).
  const i = await page.evaluate(() => state.messages.findIndex(m => !m.isSystem && m._src === 0 && /#5$/.test(m.text || '')));
  await page.evaluate(i => changeCorrections(c => { c.msgs[fpOf(i)] = { at: 1, kind: { k: 'notice' } }; }), i);
  await combineFromChooser(page);
  const again = await page.evaluate(() => ({ sys: state.messages.find(m => /#5$/.test(m.text || '')).isSystem, note: !!document.getElementById('who-note'), me: state.myName }));
  check('M11 a correction survives re-combining; "which one" not asked again', again.sys && !again.note && again.me === 'Li Lai', JSON.stringify(again));
  await page.evaluate(() => openChatChooser());
  await page.click('#chat-chooser .cc-item:not(.cc-combine) >> nth=0');
  await waitForChat(page, { timeout: 30000 }); await settle(page, 300);
  const alone = await page.evaluate(() => ({ n: state.messages.length, sys: (state.messages.find(m => /#5$/.test(m.text || '')) || {}).isSystem, label: chatSources.current && chatSources.current.label }));
  check('M11 …and shows when the friend\'s export is opened alone', alone.sys === true, JSON.stringify(alone));
}

/* ---------------------------------------------------------------- M13 */
console.log('\nM13  add another export to an open chat');
{
  // The friend's export is open (from M11). Add yours.
  await page.setInputFiles('#pm-add-export-input', `${DIR}/B.zip`);
  await waitForChat(page, { timeout: 60000 });
  await page.waitForFunction(() => state.combineReport && state.combineReport.exports === 2, null, { timeout: 60000 });
  await settle(page, 300);
  const n = await page.evaluate(() => state.messages.filter(m => !m.isSystem).length);
  // (M11 turned one message into a notice, so one fewer is "said".)
  check('M13 "Add another export of this chat" combines with the open one', n === truth.messages - 1, `${n}`);
  // L-48: a backup import of this chat re-opens it — combined, both exports.
  const re = await page.evaluate(async () => {
    const before = { n: state.messages.length, ex: state.combineReport && state.combineReport.exports };
    const ok = await reopenCurrentChat();
    return { ok, before, after: { n: state.messages.length, ex: state.combineReport && state.combineReport.exports } };
  });
  check('M13 re-opening a combined chat (after a backup import) keeps it combined', re.ok && re.after.ex === 2 && re.after.n === re.before.n, JSON.stringify(re));
}

/* ---------------------------------------------------------------- M12 */
console.log('\nM12  two different chats are refused');
{
  const other = ['[01/02/2026, 09:00:00] Ana: completely different chat', '[01/02/2026, 09:01:00] Ben: yes totally unrelated', ...Array.from({ length: 40 }, (_, k) => `[0${1 + (k % 8)}/0${5 + (k % 4)}/2026, 1${k % 10}:0${k % 6}:00] ${k % 2 ? 'Ana' : 'Ben'}: unrelated message number ${k} about gardening`)].join('\n');
  await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(other + '\n') }]);
  await page.waitForFunction(() => state.senders.includes('Ana'), null, { timeout: 30000 });
  await settle(page, 300);
  await page.setInputFiles('#pm-add-export-input', `${DIR}/B.zip`);
  await page.waitForFunction(() => $('corr-toast').classList.contains('open') && $('corr-toast').textContent.includes(t('combine.different')), null, { timeout: 30000 }).catch(() => {});
  const r12 = await page.evaluate(() => ({ toast: $('corr-toast').textContent.includes(t('combine.different')), back: state.senders.includes('Ana') && !state.combineReport, n: state.messages.length }));
  check('M12 different chats: not merged, the open chat comes back, and the reader is told why', r12.toast && r12.back && r12.n > 0, JSON.stringify(r12));
}

/* ---------------------------------------------------------------- E1 E2 */
console.log('\nE1/E2  Chinese 12-hour times; the same export twice');
{
  const Z = 'tests/out/fx-two-zh12';
  execFileSync('node', ['tests/gen-two-exports.mjs', '--out', Z, '--messages', '1500', '--offset', '0', '--bfmt', 'zh12'], { stdio: 'ignore' });
  const tz = JSON.parse(fs.readFileSync(`${Z}/truth.json`, 'utf8'));
  fs.writeFileSync(`${Z}/A.zip`, zipDir(`${Z}/A`, { prefix: 'A/' }));
  fs.writeFileSync(`${Z}/B.zip`, zipDir(`${Z}/B`, { prefix: 'B/' }));
  fs.writeFileSync(`${Z}/B2.zip`, zipDir(`${Z}/B`, { prefix: 'B-again/' }));
  const { browser: b, page: p, errors: errs } = await openViewer();
  await loadZip(p, [`${Z}/A.zip`, `${Z}/B.zip`, `${Z}/B2.zip`], { waitChat: false });
  await p.waitForSelector('#chat-chooser.open .cc-combine', { timeout: 30000 });
  await p.click('#chat-chooser .cc-combine');
  await waitForChat(p, { timeout: 60000 }); await settle(p, 300);
  const e = await p.evaluate(() => {
    const said = state.messages.filter(m => !m.isSystem);
    const texts = said.filter(m => /#\d+$/.test(m.text || '')).map(m => m.text);
    return { said: said.length, dupes: texts.length - new Set(texts).size, rep: state.combineReport, senders: state.senders.length };
  });
  check('E1 下午/晚上/凌晨 times line up (offset 0, every message once)', e.rep.offsets[0] === 0 && e.said === tz.messages && e.dupes === 0, JSON.stringify({ said: e.said, of: tz.messages, offsets: e.rep.offsets }));
  check('E2 the same export dropped twice adds nothing', e.rep.exports === 3 && e.said === tz.messages && e.senders === 2, JSON.stringify(e.rep));
  check('E1/E2 no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  await b.close();
}


/* ---------------------------------------------------------------- RC helpers */
const writeExport = (dir, name, lines, files = {}) => {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(`${dir}/${name}`, lines.join('\n') + '\n');
  for (const [f, data] of Object.entries(files)) fs.writeFileSync(`${dir}/${f}`, data);
  fs.writeFileSync(`${dir}.zip`, zipDir(dir, { prefix: dir.split('/').pop() + '/' }));
  return `${dir}.zip`;
};
const combineZips = async (p, zips) => {
  await loadZip(p, zips, { waitChat: false });
  await p.waitForSelector('#chat-chooser.open .cc-combine', { timeout: 30000 });
  await p.click('#chat-chooser .cc-combine');
};

/* ---------------------------------------------------------------- RC1 */
console.log('\nRC1  bookmarks');
{
  const { browser: b, page: p, errors: errs } = await openViewer();
  await loadZip(p, [`${DIR}/A.zip`, `${DIR}/B.zip`], { waitChat: false });
  await p.waitForSelector('#chat-chooser.open .cc-item');
  await p.click('#chat-chooser .cc-item:not(.cc-combine) >> nth=0');          // the friend's export alone
  await waitForChat(p, { timeout: 30000 }); await settle(p, 300);
  const alone0 = await p.evaluate(() => state.messages.length);
  const T1 = await p.evaluate(() => state.messages.find(m => /#1\d\d$/.test(m.text || '')).text);
  const T3 = await p.evaluate(() => state.messages.find(m => /#3\d\d$/.test(m.text || '')).text);
  await p.evaluate(async t1 => { const i = state.messages.findIndex(m => m.text === t1); await toggleBookmark(i); }, T1);
  // An old-style bookmark keyed by index (as saved before this change).
  await p.evaluate(async t3 => { const i = state.messages.findIndex(m => m.text === t3); const all = await dbGetAll(); const rec = all.find(r => r.chatId === state.chatId); rec.bookmarks = { ...rec.bookmarks, [i]: { added: 1, note: 'old style' } }; await new Promise(r => { const q = indexedDB.open(DB_NAME); q.onsuccess = () => { const tx = q.result.transaction(DB_STORE, 'readwrite'); tx.objectStore(DB_STORE).put(rec); tx.oncomplete = r; }; }); }, T3);
  await p.evaluate(() => openChatChooser());
  await p.click('#chat-chooser .cc-combine');
  await waitForChat(p, { timeout: 60000 }); await settle(p, 300);
  const comb = await p.evaluate(([t, t1, t3]) => {
    const bm = state.chatMeta.bookmarks || {};
    const has = x => Object.keys(bm).some(k => (state.messages[+k] || {}).text === x);
    return { b100: has(t1), b300: has(t3), onlyB: state.messages.findIndex(m => m.text === t.onlyInB) };
  }, [truth, T1, T3]);
  await p.evaluate(async i => { await toggleBookmark(i); }, comb.onlyB);                // a line only in your export
  await p.evaluate(() => openChatChooser());
  await p.click('#chat-chooser .cc-item:not(.cc-combine) >> nth=0');
  await waitForChat(p, { timeout: 30000 }); await settle(p, 300);
  const alone = await p.evaluate(() => { const bm = state.chatMeta.bookmarks || {}; return Object.keys(bm).map(k => (state.messages[+k] || {}).text); });
  await p.evaluate(() => openChatChooser());
  await p.click('#chat-chooser .cc-combine');
  await waitForChat(p, { timeout: 60000 }); await settle(p, 300);
  const comb2 = await p.evaluate(() => { const bm = state.chatMeta.bookmarks || {}; return Object.keys(bm).map(k => (state.messages[+k] || {}).text); });
  check('RC1 bookmarks made alone (new and old style) show on the right messages when combined', comb.b100 && comb.b300, JSON.stringify(comb));
  check('RC1 the friend\'s export alone still shows exactly its own bookmarks', alone.length === 2 && alone.includes(T1) && alone.includes(T3), JSON.stringify(alone));
  check('RC1 a bookmark on a line only your export has is kept, not lost', comb2.includes(truth.onlyInB) && comb2.length === 3, JSON.stringify(comb2));
  check('RC1 no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  void alone0;
  await b.close();
}

/* ---------------------------------------------------------------- RC2 */
console.log('\nRC2  different chats are refused');
{
  const X = writeExport('tests/out/fx-rc/x', '_chat.txt', Array.from({ length: 30 }, (_, k) => `[0${1 + k % 9}/03/2019, 10:${String(k).padStart(2, '0')}:00] ${k % 2 ? 'Ana' : 'Ben'}: old chat line ${k}`));
  const Y = writeExport('tests/out/fx-rc/y', '_chat.txt', Array.from({ length: 30 }, (_, k) => `[0${1 + k % 9}/06/2025, 11:${String(k).padStart(2, '0')}:00] ${k % 2 ? 'Cleo' : 'Dan'}: new chat line ${k}`));
  const { browser: b, page: p } = await openViewer();
  await combineZips(p, [X, Y]);
  await p.waitForSelector('.load-error', { timeout: 30000 }).catch(() => {});
  const refused = await p.evaluate(() => (document.querySelector('.load-error') || {}).textContent === t('combine.different') && !state.combineReport);
  check('RC2 no overlap and no shared people → refused', refused);
  // 60k × 12k with nobody in common: refused quickly (the old check was O(n·m)).
  const BIG = 'tests/out/fx-two-big';
  // Generated here too: on a fresh machine (CI) this block runs first.
  if (!fs.existsSync(`${BIG}/truth.json`)) execFileSync('node', ['tests/gen-two-exports.mjs', '--out', BIG, '--messages', '123000', '--offset', '0'], { stdio: 'ignore' });
  const ms = await p.evaluate(async files => {
    await lexiconReady;
    const parsed = [];
    for (const f of files) {
      const q = await parseChatText(f.text);
      q.fps = await assignFingerprints(q.messages); q.media = new Map(); q.src = { label: f.name };
      q.first = q.messages.length ? wallMs(q.messages[0], q.dateOrder) : Infinity;
      parsed.push(q);
    }
    parsed.sort((a, c) => a.first - c.first);
    const t0 = performance.now();
    const out = combineParsed(parsed);
    return { ms: Math.round(performance.now() - t0), refused: !out };
  }, [{ name: 'a', text: fs.readFileSync(`${BIG}/A/_chat.txt`, 'utf8').split('\n').slice(0, 60000).join('\n') },
      { name: 'b', text: fs.readFileSync(`${BIG}/A/_chat.txt`, 'utf8').split('\n').slice(60000, 72000).map(l => l.replace(/\] (Li Lai|Chung Chen):/, '] Someone Else:').replace(/\/2026,/, '/2016,').replace(/\/2025,/, '/2015,').replace(/\/2024,/, '/2014,').replace('#', '@')).join('\n') }]);
  check('RC2 60k × 12k strangers: refused in < 1.5 s', ms.refused && ms.ms < 1500, JSON.stringify(ms));
  await b.close();
}

/* ---------------------------------------------------------------- RC3 RC4 RC10 */
console.log('\nRC3/RC4/RC10  matching details');
{
  const A2 = writeExport('tests/out/fx-rc/a2', '_chat.txt', [
    '[01/06/2026, 10:00:00] Ann: hello there friend',
    '[01/06/2026, 10:05:10] Ann: the long message about the trip',
    '[01/06/2026, 10:05:20] Ann: ‎<attached: 00000001-PHOTO-2026-06-01-10-05-20.jpg>',
    '[01/06/2026, 10:10:00] Ann: ‎You added Bea',
    '[01/06/2026, 11:00:00] Ann: anchor one for the clock',
    '[01/06/2026, 11:01:00] Bob: anchor two for the clock',
    '[01/06/2026, 11:02:00] Ann: anchor three for the clock',
    '[01/06/2026, 11:03:00] Bob: anchor four for the clock'], { '00000001-PHOTO-2026-06-01-10-05-20.jpg': Buffer.from('x') });
  const B2 = writeExport('tests/out/fx-rc/b2', 'WhatsApp Chat with Ann.txt', [
    '01/06/2026, 10:00 - Ann: hello there friend',
    '01/06/2026, 10:05 - Ann: <Media omitted>',
    '01/06/2026, 10:05 - Ann: the long message about the trip',
    '01/06/2026, 10:10 - Ann added Bea',
    '01/06/2026, 11:00 - Ann: anchor one for the clock',
    '01/06/2026, 11:01 - Bob: anchor two for the clock',
    '01/06/2026, 11:02 - Ann: anchor three for the clock',
    '01/06/2026, 11:03 - Bob: anchor four for the clock',
    '01/06/2026, 11:04 - Bob: You deleted this message']);
  const { browser: b, page: p, errors: errs } = await openViewer();
  await combineZips(p, [A2, B2]);
  await waitForChat(p, { timeout: 30000 }); await settle(p, 300);
  const r = await p.evaluate(() => ({
    trip: state.messages.filter(m => m.text === 'the long message about the trip').length,
    photos: state.messages.filter(m => m.attachment || m.attachmentMissing).length,
    added: state.messages.filter(m => m.isSystem && /added Bea/.test(m.text || '')).length,
    del: (() => { const m = state.messages.find(x => x.kind === 'deleted'); return m ? { by: m.deletedBy, sender: m.sender } : null; })(),
  }));
  check('RC3 an exact match is never stolen by a placeholder (no duplicate)', r.trip === 1 && r.photos === 1, JSON.stringify(r));
  check('RC4 "You added Bea" / "Ann added Bea" in the same minute are one line', r.added === 1, JSON.stringify(r));
  check('RC10 a deletion keeps its person through the name pairing', !r.del || r.del.by === r.del.sender, JSON.stringify(r.del));
  check('RC3/4 no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  await b.close();
}

/* ---------------------------------------------------------------- RC5 */
console.log('\nRC5  date-order correction is used when combining');
{
  // A: month-first dates that LOOK day-first (every day ≤ 12); B: year-first.
  const linesA = [], linesB = [];
  for (let k = 0; k < 24; k++) {
    const mo = 1 + (k % 6), da = 2 + (k % 9), h = 9 + (k % 8);
    linesA.push(`[${String(mo).padStart(2, '0')}/${String(da).padStart(2, '0')}/2026, ${h}:00:00] ${k % 2 ? 'Eve' : 'Fay'}: unique line number ${k} here`);
    linesB.push(`2026/${mo}/${da} ${h}:00 - ${k % 2 ? 'Eve' : 'Fay'}: unique line number ${k} here`);
  }
  const A5 = writeExport('tests/out/fx-rc/a5', '_chat.txt', linesA), B5 = writeExport('tests/out/fx-rc/b5', 'B.txt', linesB);
  const { browser: b, page: p } = await openViewer();
  await loadZip(p, [A5, B5], { waitChat: false });
  await p.waitForSelector('#chat-chooser.open .cc-item');
  await p.click('#chat-chooser .cc-item:not(.cc-combine) >> nth=0');
  await waitForChat(p, { timeout: 30000 }); await settle(p, 300);
  await p.evaluate(() => changeCorrections(c => { c.chat.dateOrder = { v: 'mdy', at: 1 }; }));
  await p.evaluate(() => openChatChooser());
  await p.click('#chat-chooser .cc-combine');
  await waitForChat(p, { timeout: 30000 }); await settle(p, 300);
  const r5 = await p.evaluate(() => ({ rep: state.combineReport, said: state.messages.filter(m => !m.isSystem).length }));
  check('RC5 the export\'s own date-order correction lines the two up', r5.rep && r5.rep.both === 24 && r5.said === 24, JSON.stringify(r5));
  await b.close();
}

/* ---------------------------------------------------------------- RC6 RC7 */
console.log('\nRC6/RC7  times and formatting');
{
  const { browser: b, page: p } = await openViewer();
  const r = await p.evaluate(() => {
    const H = s => timeOfDayMs(s) / 3600000;
    const cases = [['半夜1:00', 1], ['半夜12:30', 0.5], ['午夜12:05', 5 / 60], ['夜里11:00', 23], ['夜里2:00', 2], ['晚上9:30', 21.5], ['凌晨12:30', 0.5],
      ['中午12:30', 12.5], ['中午1:00', 13], ['中午11:50', 11 + 50 / 60], ['12:00 am', 0], ['12:00 pm', 12], ['3:05 p. m.', 15 + 5 / 60], ['9:41 PM', 21 + 41 / 60], ['上午12:10', 10 / 60], ['下午12:10', 12 + 10 / 60]];
    const bad = cases.filter(([s, h]) => Math.abs(H(s) - h) > 1e-9).map(([s, h]) => `${s}→${H(s)} (want ${h})`);
    const line = ' *a'.repeat(22000);
    const t0 = performance.now(); const d = document.createElement('div'); renderRichText(d, line); const ms = performance.now() - t0;
    const bi = (() => { const e = document.createElement('div'); renderRichText(e, '_*both*_'); return e.innerHTML; })();
    return { bad, ms: Math.round(ms), bi };
  });
  check('RC6 night/noon/12-o\'clock times (16 cases)', r.bad.length === 0, r.bad.join(' | '));
  check('RC7 a 65k-character line formats in < 100 ms', r.ms < 100, `${r.ms} ms`);
  check('RC7 _*bold italic*_', r.bi === '<em><strong>both</strong></em>', r.bi);
  await b.close();
}

/* ---------------------------------------------------------------- RC8 RC9 RC11 RC12 */
console.log('\nRC8/RC9/RC11/RC12');
{
  const shared = 'IMG-20260601-WA0001.jpg';
  const A8 = writeExport('tests/out/fx-rc/a8', '_chat.txt', [
    `[01/06/2026, 10:00:00] Gil: ‎<attached: ${shared}>`, '[01/06/2026, 11:00:00] Gil: first clock anchor line', '[01/06/2026, 11:01:00] Hal: second clock anchor line', '[01/06/2026, 11:02:00] Gil: third clock anchor line'],
    { [shared]: Buffer.from('photo from the friend') });
  const B8 = writeExport('tests/out/fx-rc/b8', 'B.txt', [
    '01/06/2026, 11:00 - Gil: first clock anchor line', '01/06/2026, 11:01 - Hal Me: second clock anchor line', '01/06/2026, 11:02 - Gil: third clock anchor line',
    `01/06/2026, 12:00 - Hal Me: ${shared} (file attached)`], { [shared]: Buffer.from('a different photo of mine') });
  const { browser: b, page: p, errors: errs } = await openViewer();
  await combineZips(p, [A8, B8]);
  await waitForChat(p, { timeout: 30000 }); await settle(p, 300);
  const r8 = await p.evaluate(() => {
    const ms = state.messages.filter(m => m.attachment);
    return { names: ms.map(m => displayFileName(m.attachment)), raw: ms.map(m => m.attachment), toast: $('corr-toast').textContent };
  });
  check('RC8 colliding names stay two files, shown without the internal prefix', r8.raw.length === 2 && new Set(r8.raw).size === 2 && r8.names.every(n => n === shared), JSON.stringify(r8.raw));
  check('RC11 the name pairing is shown', /Hal Me/.test(r8.toast) && /Hal/.test(r8.toast), r8.toast);
  // RC11: undo the pairing from "My corrections".
  await p.evaluate(() => openCorrModal());
  await p.click('#corr-modal .corr-unpair');
  await p.waitForFunction(() => state.senders.includes('Hal Me'), null, { timeout: 30000 });
  check('RC11 "not the same person" keeps the two names apart', await p.evaluate(() => state.senders.length === 3));
  await p.evaluate(() => closeCorrModal());
  // RC12: "just reading" through the queue.
  await p.evaluate(() => { const n = document.getElementById('who-note'); if (!n) { state.chatMeta.meConfirmed = false; showWhoNote(); } });
  const before = await p.evaluate(() => { window.__q = 0; const orig = enqueueDomOp; enqueueDomOp = (fn, o) => { window.__q++; return orig(fn, o); }; return 1; });
  await p.click('#who-note .who-none');
  await settle(p, 300);
  const r12 = await p.evaluate(() => ({ q: window.__q, mine: document.querySelectorAll('#chat-area .msg-row.me').length, me: state.myName }));
  check('RC12 "just reading": everyone on the left, through the DOM queue', before && r12.q >= 1 && r12.mine === 0 && r12.me === 'Me', JSON.stringify(r12));
  // RC9: an unreadable export leaves the open chat open.
  fs.writeFileSync('tests/out/fx-rc/broken.zip', Buffer.concat([fs.readFileSync(B8).subarray(0, 60), Buffer.from('garbage')]));
  await p.setInputFiles('#pm-add-export-input', 'tests/out/fx-rc/broken.zip');
  await p.waitForTimeout(1500);
  const r9 = await p.evaluate(() => ({ n: state.messages.length, toast: $('corr-toast').classList.contains('open') }));
  check('RC9 an export that can\'t be read leaves the open chat open', r9.n > 0, JSON.stringify(r9));
  check('RC8–12 no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  await b.close();
}

check('M14 zero network requests', net.length === 0, net.join(', '));
check('M14 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();

/* ---------------------------------------------------------------- F1 */
console.log('\nF1  123k + 60k messages');
{
  const BIG = 'tests/out/fx-two-big';
  if (!fs.existsSync(`${BIG}/truth.json`)) execFileSync('node', ['tests/gen-two-exports.mjs', '--out', BIG, '--messages', '123000', '--offset', '0'], { stdio: 'ignore' });
  const { browser: b, page: p, errors: errs } = await openViewer();
  const files = [];
  for (const s of ['A', 'B']) for (const n of fs.readdirSync(`${BIG}/${s}`)) if (n.endsWith('.txt')) files.push({ name: n, data: fs.readFileSync(`${BIG}/${s}/${n}`) });
  // Text only: media is not what this measures.
  const res = await p.evaluate(async files => {
    await lexiconReady;
    const parsed = [];
    for (const f of files) {
      const text = new TextDecoder().decode(Uint8Array.from(atob(f.b64), c => c.charCodeAt(0)));
      const q = await parseChatText(text);
      q.fps = await assignFingerprints(q.messages); q.media = new Map(); q.src = { label: f.name };
      q.first = q.messages.length ? wallMs(q.messages[0], q.dateOrder) : Infinity;
      parsed.push(q);
    }
    parsed.sort((a, c) => a.first - c.first);
    const sizes = parsed.map(q => q.messages.length);
    const t0 = performance.now();
    const out = combineParsed(parsed);
    return { ms: Math.round(performance.now() - t0), sizes, total: out.messages.filter(m => !m.isSystem).length, both: out.report.both };
  }, files.map(f => ({ name: f.name, b64: f.data.toString('base64') })));
  const t2 = JSON.parse(fs.readFileSync(`${BIG}/truth.json`, 'utf8'));
  check('F1 merge of 123k + ~23k lines in < 1.5 s, every message once', res.ms < 1500 && res.total === t2.messages, JSON.stringify(res));
  check('F1 no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  await b.close();
}

const failed = results.filter(x => !x.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
