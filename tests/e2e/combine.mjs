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
      q.fps = assignFingerprints(q.messages); q.media = new Map(); q.src = { label: f.name };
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
