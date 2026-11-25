#!/usr/bin/env node
/* ============================================================
   test:newer — the same chat, another export (L-26, 2026-11-23)

   A newer export of a chat usually starts later (WhatsApp trims old
   messages, someone joined), so it got a key of its own and none of what
   the reader saved. Now the viewer finds the chat it continues and ASKS.

     N1  a chat with nothing saved anywhere: nothing is asked
     N2  a different chat with the same two names (no shared messages): not offered
     N3  the newer export: before answering, nothing is carried over; the
         question names what was saved; "Use it" brings back names, the
         bookmark and its note (on the right message), the correction, the
         keepsake title, and a bookmark made before answering; the library
         shows one card, not two
     N4  opened again: no question, still linked
     N5  the older export again: its own record, the newer export's bookmark
         kept aside (not dropped)
     N6  "Not the same chat" in My corrections: the export's own data again,
         never asked about that chat again
     N7  a group someone joined (participants differ), in Chinese: offered;
         "It's a different chat" carries nothing and is never asked again
     N8  a chat saved before samples existed: found through its bookmarks
     N9  backups: broken link fields are dropped by sanitizeChatMeta
     N10 zero network requests, no page errors

   Usage: node tests/e2e/newer.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { openViewer, loadFixture, dropFolder, settle, makeChecker } from './harness.mjs';

const { results, check } = makeChecker();

/* ---------- synthetic exports ---------- */
const OUT = 'tests/out';
function writeChat(dir, lines) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '_chat.txt'), lines.join('\n') + '\n');
}
const pad = n => String(n).padStart(2, '0');
// iPhone format; day d counted from 1 Jan of the year, 10 lines a day.
function line(year, i, who, text) {
  const d = new Date(Date.UTC(year, 0, 1 + Math.floor(i / 10)));
  return `[${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${year}, 10:${pad(i % 10 * 5)}:${pad(i % 7)}] ${who}: ${text}`;
}
const A = [], B = [], U = [], G1 = [], G2 = [], E1 = [], E2 = [];
for (let i = 0; i < 300; i++) A.push(line(2026, i, i % 2 ? 'Ann Lee' : 'Bo Chen', `river note ${i} — the stones were warm`));
B.push(...A.slice(90));                                       // older messages trimmed …
for (let i = 300; i < 500; i++) B.push(line(2026, i, i % 2 ? 'Ann Lee' : 'Bo Chen', `spring note ${i}`));   // … newer ones added
for (let i = 0; i < 120; i++) U.push(line(2025, i, i % 2 ? 'Ann Lee' : 'Bo Chen', `another chat entirely ${i}`));
const GP = ['Ann Lee', 'Bo Chen', 'Cy Lam'];
for (let i = 0; i < 150; i++) G1.push(line(2024, i, GP[i % 3], `group line ${i} about the picnic`));
G2.push(...G1.slice(40));
for (let i = 150; i < 220; i++) G2.push(line(2024, i, i % 4 ? GP[i % 3] : 'Di Wu', `group line ${i} after Di joined`));
for (let i = 0; i < 100; i++) E1.push(line(2023, i, i % 2 ? 'Eve Ng' : 'Bo Chen', `old-version line ${i}`));
E2.push(...E1.slice(30));
for (let i = 100; i < 140; i++) E2.push(line(2023, i, i % 2 ? 'Eve Ng' : 'Bo Chen', `old-version line ${i}`));
const DIR = { A: `${OUT}/fx-newer-a`, B: `${OUT}/fx-newer-b`, U: `${OUT}/fx-newer-u`, G1: `${OUT}/fx-newer-g1`, G2: `${OUT}/fx-newer-g2`, E1: `${OUT}/fx-newer-e1`, E2: `${OUT}/fx-newer-e2` };
writeChat(DIR.A, A); writeChat(DIR.B, B); writeChat(DIR.U, U); writeChat(DIR.G1, G1); writeChat(DIR.G2, G2); writeChat(DIR.E1, E1); writeChat(DIR.E2, E2);

const { browser, page, net, errors } = await openViewer();

/* Open a chat by dropping its folder; wait until THIS chat is the one shown. */
async function open(dir, firstText) {
  await dropFolder(page, dir);
  await page.waitForFunction(t => state.messages.length && (state.messages[0].text || '').includes(t), firstText, { timeout: 60000 });
  await settle(page, 400);
}
/* The question, if it comes (it is asked after the chat is shown). */
async function noteText(wait = 2500) {
  try { await page.waitForSelector('#link-note', { timeout: wait }); } catch (_) { return null; }
  return page.evaluate(() => $('link-note').textContent);
}
const idxOf = text => page.evaluate(t => state.messages.findIndex(m => (m.text || '').includes(t)), text);

// ---------- N1 ----------
console.log('\nN1  nothing saved anywhere: nothing is asked');
await loadFixture(page, DIR.A);
await page.waitForFunction(() => (state.messages[0].text || '').includes('river note 0'));
check('N1 the first chat ever opened asks nothing', await noteText(1500) === null);

// The reader saves things in export A.
const iRiver = await idxOf('river note 150 ');
const iHidden = await idxOf('river note 200 ');
await page.evaluate(async ([a, b]) => {
  await toggleBookmark(a);
  state.chatMeta.bookmarks[a].note = 'the warm stones';
  state.chatMeta.displayNames['Ann Lee'] = 'Annie';
  state.chatMeta.displayNames['Bo Chen'] = 'Bobby';
  state.chatMeta.keepsake = { title: 'Our river' };
  await dbPut(state.chatMeta);
  await setRewindHidden(b, true);
}, [iRiver, iHidden]);
const idA = await page.evaluate(() => state.chatId);

// ---------- N2 ----------
console.log('\nN2  the same two names, a different chat: not offered');
await open(DIR.U, 'another chat entirely 0');
check('N2 a chat with the same names but no shared messages is not offered', await noteText(1500) === null);

// ---------- N3 ----------
console.log('\nN3  the newer export');
await open(DIR.B, 'river note 90 ');
const before = await page.evaluate(() => ({ annie: state.chatMeta && state.chatMeta.displayNames && state.chatMeta.displayNames['Ann Lee'], bm: Object.keys(state.chatMeta.bookmarks || {}).length, linked: state.chatLinkedFrom }));
check('N3 before answering, nothing from the earlier export is used', !before.annie && before.bm === 0 && !before.linked, JSON.stringify(before));
const q = await noteText();
check('N3 it asks, and says what was saved there', !!q && /same chat/.test(q) && /1 bookmark/.test(q) && /1 correction/.test(q) && /names and photos/.test(q) && /keepsake/.test(q) && /Annie|Bobby/.test(q), q);
// A bookmark made before answering goes along.
const iNew = await idxOf('spring note 410');
await page.evaluate(i => toggleBookmark(i), iNew);
await page.click('#link-note .pm-btn.primary');
await page.waitForFunction(() => state.chatLinkedFrom && state.messages.length && document.querySelector('#chat-area .msg-row'), null, { timeout: 60000 });
await settle(page, 600);
const after = await page.evaluate(([idA]) => {
  const bm = state.chatMeta.bookmarks || {};
  const at = t => state.messages.findIndex(m => (m.text || '').includes(t));
  const r = at('river note 150 '), h = at('river note 200 '), n = at('spring note 410');
  const c = state.chatMeta.corrections;
  return {
    chatId: state.chatId === idA, annie: state.chatMeta.displayNames['Ann Lee'], keepsake: state.chatMeta.keepsake && state.chatMeta.keepsake.title,
    river: !!bm[r] && bm[r].note, spring: !!bm[n], hidden: !!(c && c.msgs[fpOf(h)] && c.msgs[fpOf(h)].rewind === 'hidden'),
    header: $('contact-name').textContent, toast: $('corr-toast').classList.contains('open') ? $('corr-toast').textContent : '',
  };
}, [idA]);
check('N3 "Use it": the saved chat is used (one record)', after.chatId, JSON.stringify(after));
check('N3 the name, the keepsake title and the Rewind correction come back', after.annie === 'Annie' && after.keepsake === 'Our river' && after.hidden && /Annie|Bobby/.test(after.header), JSON.stringify(after));
check('N3 the bookmark and its note are on the same message', after.river === 'the warm stones', JSON.stringify(after));
check('N3 the bookmark made before answering is kept', after.spring, JSON.stringify(after));
check('N3 a quiet notice says it, with where to undo it', /My corrections/.test(after.toast), after.toast);
// The library lives on the start page (gone while a chat is open): reload.
await page.reload();
await page.waitForFunction(() => document.querySelectorAll('#recent-chats .rc-card').length > 0, null, { timeout: 30000 });
const cards = await page.evaluate(() => [...document.querySelectorAll('#recent-chats .rc-card')].map(c => c.dataset.chatId));
check('N3 the library shows the chat once (the newer export is not a second card)', cards.includes(idA) && cards.length === 2, JSON.stringify(cards.map(c => c.slice(-12))));

// ---------- N4 ----------
console.log('\nN4  opened again');
await open(DIR.U, 'another chat entirely 0');
await open(DIR.B, 'river note 90 ');
const again = await page.evaluate(() => ({ linked: !!state.chatLinkedFrom, annie: state.chatMeta.displayNames['Ann Lee'] }));
check('N4 opened again: still linked, nothing asked', again.linked && again.annie === 'Annie' && await noteText(1500) === null, JSON.stringify(again));

// ---------- N5 ----------
console.log('\nN5  the older export again');
await open(DIR.A, 'river note 0 ');
const older = await page.evaluate(async () => {
  const rec = await dbGet(state.chatId);
  return { own: !state.chatLinkedFrom, onScreen: Object.keys(state.chatMeta.bookmarks || {}).length, stored: Object.keys(rec.bookmarks || {}).length, annie: state.chatMeta.displayNames['Ann Lee'] };
});
check('N5 the older export opens its own record, nothing asked', older.own && older.annie === 'Annie' && await noteText(1500) === null, JSON.stringify(older));
check('N5 the bookmark on a message it lacks is kept aside, not dropped', older.onScreen === 1 && older.stored === 2, JSON.stringify(older));

// ---------- N6 ----------
console.log('\nN6  "Not the same chat"');
await open(DIR.B, 'river note 90 ');
await page.evaluate(() => openCorrModal());
await page.waitForSelector('#corr-modal.open');
const unlinkBtn = await page.evaluateHandle(() => [...document.querySelectorAll('#corr-modal .corr-read .pm-btn')].find(b => /Not the same chat/.test(b.textContent)) || null);
check('N6 My corrections shows the link with "Not the same chat"', !!(await unlinkBtn.jsonValue() !== null) && await page.evaluate(() => /another export of the same chat/.test($('corr-modal').textContent)));
await unlinkBtn.asElement().click();
await page.waitForFunction(() => !state.chatLinkedFrom && state.messages.length && document.querySelector('#chat-area .msg-row'), null, { timeout: 60000 });
await settle(page, 600);
const unlinked = await page.evaluate(() => ({ annie: state.chatMeta.displayNames && state.chatMeta.displayNames['Ann Lee'], refused: state.chatMeta.notSameAs }));
check('N6 the export has its own data again', !unlinked.annie && Array.isArray(unlinked.refused) && unlinked.refused.length === 1, JSON.stringify(unlinked));
check('N6 and is not asked about that chat again', await noteText(1500) === null);

// ---------- N7 ----------
console.log('\nN7  a group someone joined, in Chinese');
await open(DIR.G1, 'group line 0 ');
await page.evaluate(async () => { state.chatMeta.displayNames['Cy Lam'] = 'Cy (school)'; await dbPut(state.chatMeta); });
await page.evaluate(() => setLanguage('zh'));
await open(DIR.G2, 'group line 40 ');
const zq = await noteText();
check('N7 a group with a new member is offered, in Chinese', !!zq && /同一个/.test(zq) && /名字和头像/.test(zq), zq);
await page.evaluate(() => [...document.querySelectorAll('#link-note .pm-btn')].find(b => /另一个聊天/.test(b.textContent)).click());
await settle(page, 500);
const diff = await page.evaluate(() => ({ cy: state.chatMeta.displayNames['Cy Lam'], refused: (state.chatMeta.notSameAs || []).length, linked: state.chatLinkedFrom }));
check('N7 "It\'s a different chat" carries nothing over', !diff.cy && diff.refused === 1 && !diff.linked, JSON.stringify(diff));
await open(DIR.G1, 'group line 0 ');
await open(DIR.G2, 'group line 40 ');
check('N7 and is never asked again', await noteText(1500) === null);
await page.evaluate(() => setLanguage('en'));

// ---------- N8 ----------
console.log('\nN8  a chat saved before samples existed');
await open(DIR.E1, 'old-version line 0');
const e = await page.evaluate(async () => {
  for (const n of [40, 50, 60]) await toggleBookmark(state.messages.findIndex(m => m.text === 'old-version line ' + n));
  delete state.chatMeta.sample;
  await dbPut(state.chatMeta);
  return (await dbGet(state.chatId)).sample;
});
await open(DIR.E2, 'old-version line 30');
const eq = await noteText();
check('N8 found through its bookmarks (no sample stored)', e === undefined && !!eq && /3 bookmarks/.test(eq), eq);

// ---------- N9 ----------
console.log('\nN9  backups');
const san = await page.evaluate(() => {
  const rep = {};
  const r = sanitizeChatMeta({ chatId: 'x', linkedTo: 5, notSameAs: 'y', sample: ['%%'] }, rep);
  const self = sanitizeChatMeta({ chatId: 'x', linkedTo: 'x' });
  const ok = sanitizeChatMeta({ chatId: 'x', linkedTo: 'y', notSameAs: ['z'], sample: ['abc123'] });
  return { gone: !('linkedTo' in r) && !('notSameAs' in r) && !('sample' in r), dropped: rep.dropped, self: 'linkedTo' in self, ok: ok.linkedTo === 'y' && ok.notSameAs.length === 1 && ok.sample.length === 1 };
});
check('N9 broken link fields from a backup are dropped, good ones kept', san.gone && san.dropped === 3 && !san.self && san.ok, JSON.stringify(san));

// ---------- N10 ----------
console.log('\nN10 privacy and errors');
check('N10 zero network requests', net.length === 0, net.slice(0, 3).join(', '));
check('N10 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
