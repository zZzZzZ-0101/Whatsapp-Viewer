#!/usr/bin/env node
/* ============================================================
   Corrections suite (real Chromium) — Phase 3, "human-in-the-loop".

   Every guess the viewer makes can be corrected by the user, stored as
   the user's own note (never a change to the export), undone one by one,
   kept across re-opens and backups.

     K1  a line wrongly shown as a call → "a message someone wrote" (sheet UI)
     K2  the same wording everywhere → one rule ("also the N other lines")
     K3  a message → "a WhatsApp notice" (leaves the counts and participants)
     S1  wrong sender                     M1  two names, one person (group → 1-on-1)
     Q1  reply quote points at the wrong message → re-pointed / unlinked
     A1  album split into single photos   D1  day/month order
     G1  group / one-to-one override      B1  business badge override
     W1  a word hidden from the word cloud R1  a memory hidden from Rewind
     P1  a period hidden from analytics (the chat still shows it)
     L1  "My corrections" lists each one; Undo removes exactly that one
     T1  the "Saved · Undo" notice restores the previous state
     R2  re-opening the chat re-applies everything (fingerprints)
     X1  a backup carries the corrections into a fresh browser
     X2  a crafted backup with bad corrections is cleaned, nothing runs
     U1  right-click and touch long-press open the menu; the long press
         does not also open the photo underneath
     C1  "copy line for a report": names, numbers, e-mails replaced
     V1  render-window invariant holds after every correction
     F1  123k messages: applying corrections stays fast
   Regression scenarios from the independent review (2026-10-11):
     RV1 a chat with one sender keeps everyone on "their" side
     RV2 lines reading "constructor" / "__proto__" + a wording rule, and a
         backup with a "__proto__" key, still open
     RV3 Undo after switching chats never touches the other chat
     RV4 a correction while searching keeps the reading position
     RV5 a long press with no click after it doesn't eat the next tap
     RV6 right-click on a link or a text selection keeps the browser menu
     RV7 a removed participant stays removed after later corrections
     RV8 a failed save says so instead of "Saved"

   Usage: node tests/e2e/corrections.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openViewer, dropFiles, waitForChat, settle, makeChecker, loadFixture } from './harness.mjs';

const { results, check } = makeChecker();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

let clock = 0;
const at = (d, who, body) => { const m = clock++; return `[${d}/2/2026, ${String(8 + Math.floor(m / 60) % 12).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00] ${who ? who + ': ' : ''}${body}`; };
const A = 'Alex Tan', M = 'Mei Ling', A2 = 'Alex (new phone)';
const LINES = [
  at(3, '', '‎Messages and calls are end-to-end encrypted. Only people in this chat can read, listen to, or share them.'),
  at(3, A, 'hey!'),
  at(3, M, 'pizza tonight?'),
  at(3, A, 'pizza yes'),
  at(3, M, '‎Missed voice call'),                   // 4  K1: really a message
  at(3, A, 'brb'),                                 // 5  K3: → notice
  at(3, M, 'pizza is the best'),
  at(4, A, 'hey!'),                                // 7  Q1 alternative target
  at(4, M, '> hey!\nhi back'),                     // 8  quote → parser picks 7
  at(4, A, '‎<attached: 00000001-PHOTO-2026-02-04-09-00-01.jpg>'),
  at(4, A, '‎<attached: 00000002-PHOTO-2026-02-04-09-00-02.jpg>'),
  at(4, A, '‎<attached: 00000003-PHOTO-2026-02-04-09-00-03.jpg>'),   // 9–11 album
  at(4, A2, 'it is me on my new phone'),          // 12 M1 alias
  at(5, M, 'call me: +65 9123 4567 or mei@example.org'),           // 13 C1
  at(5, M, '‎Missed voice call'),                   // 14 K2 same wording
  at(5, A, '‎Missed voice call'),                   // 15 K2 same wording
  at(5, M, 'good night'),
  at(5, A, 'see https://example.com/page'),           // RV6 a link
];
const chatFiles = () => [
  { name: '_chat.txt', data: Buffer.from(LINES.join('\n') + '\n') },
  ...[1, 2, 3].map(n => ({ name: `0000000${n}-PHOTO-2026-02-04-09-00-0${n}.jpg`, data: PNG })),
];
const open = async page => { await dropFiles(page, chatFiles()); await waitForChat(page, { timeout: 30000 }); await settle(page, 300); };
const idxOfText = (page, text, from = 0) => page.evaluate(([s, f]) => state.messages.findIndex((m, i) => i >= f && ((m.text || '') === s || (m.raw || '') === s)), [text, from]);
const invariant = page => page.evaluate(() => {
  let bad = 0;
  for (let i = 0; i < state.messageEls.length; i++) {
    const inWin = i >= state.renderStartIdx && i < state.renderEndIdx, el = state.messageEls[i];
    if (!!el !== (inWin && !!el)) bad++;
    if (el && !el.isConnected) bad++;
  }
  return bad;
});
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 15000 });

const { browser, page, net, errors } = await openViewer();
await page.evaluate(() => { window.__clip = []; navigator.clipboard.writeText = async s => { window.__clip.push(s); }; });
await open(page);
const base = await page.evaluate(() => ({ said: state.saidCount, senders: state.senders.slice(), group: isGroupChat() }));
check('setup: 3 names → group by default', base.group && base.senders.length === 3, JSON.stringify(base));

/* ---------------------------------------------------------------- K1 */
console.log('\nK1  a call that was really a message (sheet UI)');
{
  const i = await idxOfText(page, '‎Missed voice call') >= 0 ? await idxOfText(page, '‎Missed voice call') : await page.evaluate(() => state.messages.findIndex(m => m.kind === 'call'));
  const before = await page.evaluate(i => ({ kind: state.messages[i].kind, said: state.saidCount }), i);
  await page.evaluate(i => openCorrSheet(i), i);
  await page.check('#corr-sheet input[name="corr-kind"][value="text"]');
  await page.click('#corr-sheet button[type="submit"]');
  await until(page, i => state.messages[i].kind === 'text', i);
  await settle(page, 300);
  const after = await page.evaluate(i => ({ kind: state.messages[i].kind, said: state.saidCount, row: !!document.querySelector(`#chat-area .msg-row[data-msg-idx="${i}"] .bubble`), chip: !!document.querySelector(`#chat-area .msg-row[data-msg-idx="${i}"] .call-chip`), searchable: isSearchable(state.messages[i]) }), i);
  check('K1 shown as a message bubble, not a call chip', before.kind === 'call' && after.kind === 'text' && after.row && !after.chip, JSON.stringify({ before, after }));
  check('K1 now counted and searchable', after.said === before.said + 1 && after.searchable, `${before.said} → ${after.said}`);
  check('K1 the "Saved · Undo" notice appears', await page.evaluate(() => $('corr-toast').classList.contains('open') && !!$('corr-toast').querySelector('.corr-toast-undo')));
  check('V1 invariant after K1', (await invariant(page)) === 0);
}

/* ---------------------------------------------------------------- K2 */
console.log('\nK2  one rule for every line with the same wording');
{
  const i = await page.evaluate(() => state.messages.findIndex((m, k) => k > 10 && m.kind === 'call'));
  await page.evaluate(i => openCorrSheet(i), i);
  const label = await page.textContent('#corr-sheet .corr-all span').catch(() => '');
  await page.check('#corr-sheet input[name="corr-kind"][value="notice"]');
  await page.check('#corr-sheet input[name="corr-all"]');
  await page.click('#corr-sheet button[type="submit"]');
  await until(page, () => state.messages.filter(m => /Missed voice call/.test(m.text || '') && m.isSystem).length === 2);
  const r = await page.evaluate(() => ({ rules: Object.keys(state.chatMeta.corrections.rules).length, lines: state.messages.filter(m => /Missed voice call/.test(m.text || '')).map(m => m.kind) }));
  check('K2 "also the N other lines" offered with the right count', /\b2\b/.test(label), label);
  check('K2 one rule turns the other lines into notices; the K1 line keeps its own correction', r.rules === 1 && r.lines.join() === 'text,system,system', JSON.stringify(r));
}

/* ---------------------------------------------------------------- K3 S1 */
console.log('\nK3/S1  notice and sender');
{
  const brb = await idxOfText(page, 'brb');
  const said0 = await page.evaluate(() => state.saidCount);
  await page.evaluate(i => openCorrSheet(i), brb);
  await page.check('#corr-sheet input[name="corr-kind"][value="notice"]');
  await page.click('#corr-sheet button[type="submit"]');
  await until(page, i => state.messages[i].isSystem, brb);
  const k3 = await page.evaluate(i => ({ said: state.saidCount, pill: !!document.querySelector(`#chat-area .msg-row.system[data-msg-idx="${i}"]`) }), brb);
  check('K3 "brb" becomes a centred notice and leaves the count', k3.pill && k3.said === said0 - 1, JSON.stringify(k3));
  const good = await idxOfText(page, 'good night');
  await page.evaluate(i => openCorrSheet(i), good);
  await page.selectOption('#corr-sheet select[name="corr-who"]', 'Alex Tan');
  await page.click('#corr-sheet button[type="submit"]');
  await until(page, i => state.messages[i].sender === 'Alex Tan', good);
  check('S1 sender corrected', true);
}

/* ---------------------------------------------------------------- K4 */
console.log('\nK4  a line with nobody attached needs a sender');
{
  const i = await page.evaluate(() => state.messages.findIndex(m => m.isSystem && !m.sender && !m.actor && !m._wasSender));
  await page.evaluate(i => openCorrSheet(i), i);
  await page.check('#corr-sheet input[name="corr-kind"][value="text"]');
  await page.click('#corr-sheet button[type="submit"]');
  const stillOpen = await page.evaluate(() => $('corr-sheet').classList.contains('open') && $('corr-who-sec').classList.contains('need'));
  await page.selectOption('#corr-sheet select[name="corr-who"]', 'Mei Ling');
  await page.click('#corr-sheet button[type="submit"]');
  await until(page, i => !state.messages[i].isSystem && state.messages[i].sender === 'Mei Ling', i);
  check('K4 asks "who sent it?" instead of saving a no-op; then becomes Mei\'s message', stillOpen);
  // Put it back (undo via the sheet) so the rest of the suite sees the original notice.
  await page.evaluate(i => openCorrSheet(i), i);
  await page.click('#corr-sheet .corr-undo-msg');
  await until(page, i => state.messages[i].isSystem, i);
}

/* ---------------------------------------------------------------- M1 G1 B1 D1 */
console.log('\nM1/G1/B1/D1  people and the chat');
{
  await page.evaluate(() => openCorrModal());
  await page.selectOption('#corr-modal select[name="corr-merge-from"]', A2);
  await page.selectOption('#corr-modal select[name="corr-merge-to"]', A);
  await page.click('#corr-modal .corr-merge .pm-btn');
  await until(page, () => state.senders.length === 2);
  const m1 = await page.evaluate(() => ({ senders: state.senders, group: isGroupChat(), who: state.messages.find(m => m.text === 'it is me on my new phone').sender }));
  check('M1 merged: 2 people, no longer a group, the line is Alex\'s', m1.senders.length === 2 && !m1.group && m1.who === 'Alex Tan', JSON.stringify(m1));
  // Merge back the other way: no cycle, the newer choice wins.
  await page.evaluate(() => { const c = state.chatMeta.corrections; c.aliases['Alex Tan'] = { to: 'Alex (new phone)', at: Date.now() }; return commitCorrections(); });
  const cyc = await page.evaluate(() => ({ senders: state.senders.slice(), resolved: resolveAlias('Alex Tan') }));
  check('M2 a merge loop (A→B and B→A) still resolves to one person', cyc.senders.length === 2 && ['Alex Tan', 'Alex (new phone)'].includes(cyc.resolved), JSON.stringify(cyc));
  await page.evaluate(() => { delete state.chatMeta.corrections.aliases['Alex Tan']; return commitCorrections(); });
  await page.selectOption('#corr-modal select[name="corr-merge-from"]', 'Alex Tan');
  await page.selectOption('#corr-modal select[name="corr-merge-to"]', A2).catch(() => {});
  const optsTo = await page.$$eval('#corr-modal select[name="corr-merge-to"] option', os => os.map(o => o.value));
  check('M2 merged names leave the merge lists', !optsTo.includes(A2), optsTo.join(','));
  await page.selectOption('#corr-modal select[name="corr-group"]', 'group');
  await until(page, () => isGroupChat() === true);
  check('G1 marked as a group', true);
  await page.selectOption('#corr-modal select[name="corr-group"]', 'auto');
  await until(page, () => isGroupChat() === false);
  await page.selectOption('#corr-modal select[name="corr-business"]', 'yes');
  await until(page, () => getComputedStyle($('biz-badge')).display !== 'none');
  check('B1 business badge on when the user says so', true);
  const d0 = await page.evaluate(() => formatDate('3/2/2026'));
  await page.selectOption('#corr-modal select[name="corr-dates"]', 'mdy');
  await until(page, d => formatDate('3/2/2026') !== d, d0);
  const d1 = await page.evaluate(() => ({ f: formatDate('3/2/2026'), order: state.dateFieldOrder, inferred: state.inferredDateOrder, min: $('date-picker').min }));
  check('D1 month-first: 3/2/2026 now reads as March', d1.order === 'mdy' && /Mar|3月/.test(d1.f) && d0 !== d1.f, `${d0} → ${d1.f}`);
  check('D1 the date picker range follows the new order', d1.min === '2026-03-02', d1.min);
  await page.selectOption('#corr-modal select[name="corr-dates"]', 'auto');
  await until(page, () => state.dateFieldOrder === state.inferredDateOrder);
  await page.evaluate(() => closeCorrModal());
  check('V1 invariant after chat-level corrections', (await invariant(page)) === 0);
}

/* ---------------------------------------------------------------- Q1 A1 */
console.log('\nQ1/A1  reply quote and album');
{
  const reply = await page.evaluate(() => state.messages.findIndex(m => m.quotedText === 'hey!'));
  const q0 = await page.evaluate(i => state.messages[i].quotedIdx, reply);
  const first = await idxOfText(page, 'hey!');
  await page.evaluate(i => openCorrSheet(i), reply);
  const fpFirst = await page.evaluate(i => fpOf(i), first);
  await page.check(`#corr-sheet input[name="corr-quote"][value="${fpFirst}"]`);
  await page.click('#corr-sheet button[type="submit"]');
  await until(page, ([i, f]) => state.messages[i].quotedIdx === f, [reply, first]);
  check('Q1 quote re-pointed to the earlier "hey!"', q0 !== first, `${q0} → ${first}`);
  await page.evaluate(i => openCorrSheet(i), reply);
  await page.check('#corr-sheet input[name="corr-quote"][value=""]');
  await page.click('#corr-sheet button[type="submit"]');
  await until(page, i => state.messages[i].quotedIdx == null, reply);
  check('Q1 quote unlinked ("no message in this chat")', true);

  const b0 = await page.evaluate(() => state.bundles.length);
  const albumIdx = await page.evaluate(() => state.bundles[0] && state.bundles[0].firstIdx);
  await page.evaluate(i => openCorrSheet(i), albumIdx);
  await page.check('#corr-sheet input[name="corr-split"]');
  await page.click('#corr-sheet button[type="submit"]');
  await until(page, () => state.bundles.length === 0);
  const rows = await page.evaluate(() => document.querySelectorAll('#chat-area .album-row').length);
  check('A1 album split into single photos', b0 === 1 && rows === 0, `bundles ${b0} → 0, album rows ${rows}`);
  check('V1 invariant after Q1/A1', (await invariant(page)) === 0);
}

/* ---------------------------------------------------------------- W1 R1 P1 */
console.log('\nW1/R1/P1  word cloud, Rewind, hidden period');
{
  await page.evaluate(() => openAnalytics('numbers'));     // the word cloud is on Memories → Numbers
  await page.waitForSelector('.wc-word', { timeout: 30000 });
  await settle(page, 300);
  const words0 = await page.evaluate(() => [...document.querySelectorAll('.wc-word')].map(e => e.textContent));
  const word = await page.$('.wc-word');
  await word.scrollIntoViewIfNeeded();
  const box = await word.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await page.waitForSelector('#msg-menu.open');
  const items = await page.$$eval('#msg-menu .ctx-item', els => els.map(e => e.textContent));
  await page.click('#msg-menu .ctx-item >> nth=1');
  await until(page, w => ![...document.querySelectorAll('.wc-word')].some(e => e.textContent === w), words0[0]);
  check('W1 right-click a word → hidden from the word cloud', items.length === 2 && words0.length > 0, `hid “${words0[0]}”`);

  await page.click('[data-mem-page="today"]');               // Rewind is on Memories → Today
  await page.waitForSelector('.an-rewind-card', { timeout: 30000 });
  const pick0 = await page.evaluate(() => state.rewindCache.map(p => p.idx));
  await page.locator('.an-rewind-card').first().scrollIntoViewIfNeeded();
  await page.hover('.an-rewind-card >> nth=0');
  await page.click('.an-rewind-card >> nth=0 >> .an-rewind-hide');
  await until(page, i => !state.rewindCache.some(p => p.idx === i), pick0[0]);
  const pick1 = await page.evaluate(() => state.rewindCache.map(p => p.idx));
  check('R1 hidden memory replaced; the others stay', !pick1.includes(pick0[0]) && pick0.slice(1).every(i => pick1.includes(i)), `${pick0} → ${pick1}`);
  await page.evaluate(() => closeAnalytics());

  const said = await page.evaluate(() => state.saidCount);
  const day5 = await page.evaluate(() => state.messages.filter(m => m.date === '5/2/2026' && !m.isSystem && !isEventKind(m)).length);
  await page.evaluate(() => openCorrModal());
  await page.fill('#corr-modal input[name="corr-period-from"]', '2026-02-05');
  await page.fill('#corr-modal input[name="corr-period-to"]', '2026-02-05');
  await page.click('#corr-modal .corr-period .pm-btn');
  await until(page, () => state.chatMeta.corrections.periods.length === 1);
  await page.evaluate(() => closeCorrModal());
  const an = await page.evaluate(() => renderAnalytics());
  const pool = await page.evaluate(() => { state.rewindCache = null; return pickRewindMessages(50).map(p => p.msg.date); });
  const chatStill = await page.evaluate(() => state.messages.filter(m => m.date === '5/2/2026').length);
  check('P1 hidden day leaves analytics total and Rewind, not the chat', new RegExp('>\\s*' + (said - day5) + '\\s*<').test(an) && !new RegExp('>\\s*' + said + '\\s*<').test(an) && !pool.includes('5/2/2026') && chatStill > 0, `said ${said}, day ${day5}, rewind dates ${[...new Set(pool)]}`);
}

/* ---------------------------------------------------------------- L1 T1 */
console.log('\nL1/T1  the list and Undo');
{
  await page.evaluate(() => openCorrModal());
  const n0 = await page.$$eval('#corr-modal .corr-item', els => els.length);
  const c0 = await page.evaluate(() => JSON.stringify(state.chatMeta.corrections));
  // Undo the "brb → notice" entry only.
  const brbRow = await page.$$eval('#corr-modal .corr-item', els => els.findIndex(e => e.textContent.includes('brb')));
  await page.click(`#corr-modal .corr-item >> nth=${brbRow} >> .pm-btn >> text=${await page.evaluate(() => t('corr.undo'))}`);
  await until(page, () => !state.messages.find(m => (m.text || '') === 'brb').isSystem);
  const n1 = await page.$$eval('#corr-modal .corr-item', els => els.length);
  check('L1 list shows every correction; Undo removes exactly one', n0 >= 8 && n1 === n0 - 1, `${n0} → ${n1}`);
  await page.click('#corr-toast .corr-toast-undo');
  await until(page, c => JSON.stringify(sanitizeCorrections(JSON.parse(c), () => {})) === JSON.stringify(state.chatMeta.corrections) && state.messages.find(m => (m.text || '') === 'brb').isSystem, c0);
  await settle(page, 300);
  check('T1 the notice\'s Undo brings it back', true);
  await page.evaluate(() => closeCorrModal());
}

/* ---------------------------------------------------------------- R2 */
console.log('\nR2  re-open the chat');
{
  const snap = await page.evaluate(() => state.messages.map(m => `${m.kind}|${m.sender}|${m.isSystem}|${m.quotedIdx}`).join('\n'));
  const meta = await page.evaluate(() => ({ senders: state.senders.length, bundles: state.bundles.length, biz: !!state.business }));
  await open(page);
  const snap2 = await page.evaluate(() => state.messages.map(m => `${m.kind}|${m.sender}|${m.isSystem}|${m.quotedIdx}`).join('\n'));
  const meta2 = await page.evaluate(() => ({ senders: state.senders.length, bundles: state.bundles.length, biz: !!state.business }));
  const a = snap.split('\n'), b2 = snap2.split('\n'), diff = a.map((l, k) => l === b2[k] ? null : `${k}: ${l} ≠ ${b2[k]}`).filter(Boolean);
  check('R2 every correction re-applied after re-opening', snap === snap2 && JSON.stringify(meta) === JSON.stringify(meta2), diff.slice(0, 3).join(' | ') || JSON.stringify({ meta, meta2 }));
}

/* ---------------------------------------------------------------- U1 */
console.log('\nU1  menu by mouse and by touch');
{
  const i = await idxOfText(page, 'pizza tonight?');
  await page.evaluate(i => goToMessageByIdx(i), i);
  await settle(page, 400);
  const row = await page.$(`#chat-area .msg-row[data-msg-idx="${i}"] .bubble`);
  const b = await row.boundingBox();
  await page.mouse.click(b.x + 10, b.y + 10, { button: 'right' });
  await page.waitForSelector('#msg-menu.open');
  const n = await page.$$eval('#msg-menu .ctx-item', els => els.length);
  await page.keyboard.press('Escape');
  const closed = await page.evaluate(() => !$('msg-menu').classList.contains('open'));
  check('U1 right-click opens the menu (8 items with Select messages & Copy for AI); Esc closes it', n === 8 && closed, `items=${n}`);
  // Touch long-press on a photo: menu opens, the photo does NOT.
  const photo = await page.evaluate(() => state.messages.findIndex(m => m.attachment));
  await page.evaluate(i => goToMessageByIdx(i), photo);
  await settle(page, 400);
  const lp = await page.evaluate(async i => {
    const el = document.querySelector(`#chat-area .msg-row[data-msg-idx="${i}"] img, #chat-area .msg-row[data-msg-idx="${i}"] .media-wrap`) || document.querySelector(`#chat-area .msg-row[data-msg-idx="${i}"]`);
    const r = el.getBoundingClientRect(), x = r.left + 5, y = r.top + 5;
    const ev = (type) => new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true });
    el.dispatchEvent(ev('pointerdown'));
    await new Promise(res => setTimeout(res, 650));
    const menu = $('msg-menu').classList.contains('open');
    el.dispatchEvent(ev('pointerup'));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    await new Promise(res => setTimeout(res, 200));
    return { menu, lightbox: $('lightbox').classList.contains('open') || getComputedStyle($('lightbox')).display !== 'none' };
  }, photo);
  await page.keyboard.press('Escape');
  check('U1 long-press opens the menu and not the photo', lp.menu && !lp.lightbox, JSON.stringify(lp));
}

/* ---------------------------------------------------------------- C1 */
console.log('\nC1  copy a line for a report');
{
  const i = await page.evaluate(() => state.messages.findIndex(m => /\+65/.test(m.text || '')));
  await page.evaluate(i => { const r = document.querySelector(`#chat-area .msg-row[data-msg-idx="${i}"]`); openMsgMenu(i, 100, 100); }, i);
  await page.click(`#msg-menu .ctx-item >> text=${await page.evaluate(() => t('corr.menu.report'))}`);
  await until(page, () => window.__clip.length > 0);
  const clip = await page.evaluate(() => window.__clip.pop());
  check('C1 anonymised: no names, number and e-mail replaced', !/Mei|Alex|9123|mei@example/.test(clip) && /Person [AB]/.test(clip) && /\+00 0000 0000/.test(clip) && /name@example\.com/.test(clip), clip.split('\n')[0]);
}

/* ---------------------------------------------------------------- X1 X2 */
console.log('\nX1/X2  backups');
{
  const backup = await page.evaluate(async () => JSON.stringify({ type: 'whatsapp-viewer-backup', version: 1, settings: loadSettings(), chats: await dbGetAll() }));
  const evil = JSON.parse(backup);
  for (const c of evil.chats) c.corrections = { ...c.corrections, msgs: { ...c.corrections.msgs, 'bad key!': { kind: { k: 'call' } }, zz9: { kind: { k: '<img src=x onerror=alert(1)>' }, sender: 'x'.repeat(500) } }, aliases: { ...c.corrections.aliases, '<b>': { to: 7 } }, periods: [{ from: 'never', to: 'x' }, ...c.corrections.periods], chat: { ...c.corrections.chat, group: { v: 'yes' } } };
  fs.mkdirSync('tests/out', { recursive: true });
  fs.writeFileSync('tests/out/corr-backup.json', backup);
  fs.writeFileSync('tests/out/corr-backup-evil.json', JSON.stringify(evil));
  const fresh = async file => {
    const { browser: b, page: p, errors: errs } = await openViewer();
    const dialogs = [];
    p.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
    await p.setInputFiles('#data-import-file', file);
    await p.waitForFunction(() => true);
    await new Promise(r => setTimeout(r, 800));
    dialogs.push(await p.evaluate(() => $('corr-toast').textContent));   // the result is a quiet notice (no alert box)
    await open(p);
    const r = await p.evaluate(() => ({ senders: state.senders.length, bundles: state.bundles.length, brb: state.messages.find(m => (m.text || '') === 'brb').isSystem, rules: Object.keys(state.chatMeta.corrections.rules).length, periods: state.chatMeta.corrections.periods.length, msgs: Object.keys(state.chatMeta.corrections.msgs), group: isGroupChat() }));
    await b.close();
    return { r, dialogs, errs };
  };
  const ok = await fresh('tests/out/corr-backup.json');
  check('X1 a fresh browser + backup → same corrected chat', ok.r.senders === 2 && ok.r.bundles === 0 && ok.r.brb && ok.r.rules === 1, JSON.stringify(ok.r));
  const bad = await fresh('tests/out/corr-backup-evil.json');
  check('X2 crafted corrections are dropped (and reported), the good ones kept', !bad.r.msgs.includes('bad key!') && !bad.r.msgs.includes('zz9') && bad.r.periods === 1 && bad.r.senders === 2 && bad.dialogs.some(d => /skip|跳过|忽略/i.test(d)) && bad.errs.length === 0, JSON.stringify({ r: bad.r, dialogs: bad.dialogs }));
}


/* ---------------------------------------------------------------- RV4..RV6 (same page) */
console.log('\nRV  review findings');
{
  // RV4: searching, then correcting a message far from the first match.
  await page.fill('#search-input', 'pizza');
  await page.evaluate(() => doSearch('pizza'));
  await settle(page, 300);
  const gn = await idxOfText(page, 'good night');
  await page.evaluate(i => goToMessageByIdx(i), gn);
  await settle(page, 500);
  const before = await page.evaluate(() => topVisibleIdx());
  await page.evaluate(i => openCorrSheet(i), gn);
  await page.selectOption('#corr-sheet select[name="corr-who"]', 'Mei Ling');
  await page.click('#corr-sheet button[type="submit"]');
  await until(page, i => state.messages[i].sender === 'Mei Ling', gn);
  await settle(page, 500);
  const after = await page.evaluate(() => ({ top: topVisibleIdx(), matches: state.matches.length }));
  check('RV4 a correction while searching keeps the reading position', Math.abs(after.top - before) <= 2 && after.matches > 0, `top ${before} → ${after.top}`);
  await page.fill('#search-input', ''); await page.evaluate(() => doSearch('')); await settle(page);

  // RV5: long press, release without a click, then tap a menu item.
  const i5 = await idxOfText(page, 'pizza tonight?');
  await page.evaluate(i => goToMessageByIdx(i), i5); await settle(page, 400);
  await page.evaluate(async i => {
    const el = document.querySelector(`#chat-area .msg-row[data-msg-idx="${i}"] .bubble`);
    const r = el.getBoundingClientRect();
    const ev = type => new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', clientX: r.left + 5, clientY: r.top + 5, isPrimary: true });
    el.dispatchEvent(ev('pointerdown'));
    await new Promise(res => setTimeout(res, 650));
    el.dispatchEvent(ev('pointerup'));            // no click follows (finger moved off)
  }, i5);
  await page.waitForSelector('#msg-menu.open');
  await page.waitForTimeout(600);
  await page.evaluate(() => { window.__clip = []; });
  await page.click(`#msg-menu .ctx-item >> text=${await page.evaluate(() => t('corr.menu.copy'))}`);
  await page.waitForTimeout(300);
  check('RV5 the next tap after a long press still works', await page.evaluate(() => window.__clip.length === 1 && window.__clip[0] === 'pizza tonight?'));

  // RV6: right-click a link / a selection → the browser's own menu.
  const i6 = await page.evaluate(() => state.messages.findIndex(m => /example\.com\/page/.test(m.text || '')));
  await page.evaluate(i => goToMessageByIdx(i), i6); await settle(page, 400);
  const r6 = await page.evaluate(i => {
    const a = document.querySelector(`#chat-area .msg-row[data-msg-idx="${i}"] a`);
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 });
    a.dispatchEvent(ev);
    const link = { prevented: ev.defaultPrevented, menu: $('msg-menu').classList.contains('open') };
    closeMsgMenu();
    const txt = document.querySelector(`#chat-area .msg-row[data-msg-idx="${i}"] .msg-text`);
    const range = document.createRange(); range.selectNodeContents(txt.firstChild);
    getSelection().removeAllRanges(); getSelection().addRange(range);
    const ev2 = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 });
    txt.dispatchEvent(ev2);
    const sel = { prevented: ev2.defaultPrevented, menu: $('msg-menu').classList.contains('open') };
    getSelection().removeAllRanges(); closeMsgMenu();
    return { link, sel };
  }, i6);
  check('RV6 right-click on a link or selected text keeps the browser menu', !r6.link.prevented && !r6.link.menu && !r6.sel.prevented && !r6.sel.menu, JSON.stringify(r6));
}

/* ---------------------------------------------------------------- RV1 RV3 RV8 */
{
  const { browser: b, page: p, errors: errs } = await openViewer();
  await p.evaluate(() => { window.__clip = []; navigator.clipboard.writeText = async s => { window.__clip.push(s); }; });
  // RV1: one sender only.
  clock = 0;
  const solo = [at(3, M, 'are you there?'), at(3, M, 'call me when you can'), at(4, M, 'miss you')];
  await dropFiles(p, [{ name: '_chat.txt', data: Buffer.from(solo.join('\n') + '\n') }]);
  await waitForChat(p, { timeout: 30000 }); await settle(p, 300);
  const r1 = await p.evaluate(() => ({ me: state.myName, mine: document.querySelectorAll('#chat-area .msg-row.me').length, theirs: document.querySelectorAll('#chat-area .msg-row.them').length }));
  check('RV1 a one-sender chat stays on "their" side', r1.me === 'Me' && r1.mine === 0 && r1.theirs === 3, JSON.stringify(r1));
  // RV8: a failed save is reported.
  await p.evaluate(() => { window.__dbPut = dbPut; dbPut = async () => { throw new Error('quota'); }; });
  await p.evaluate(() => changeCorrections(c => { c.words.miss = Date.now(); }));
  const t8 = await p.evaluate(() => $('corr-toast').textContent);
  await p.evaluate(() => { dbPut = window.__dbPut; });
  check('RV8 a failed save says so', t8.includes(await p.evaluate(() => t('corr.saveFailed'))), t8);
  // RV3: a correction in chat X, then chat Y opens, then X's Undo.
  await open(p);
  await p.evaluate(() => changeCorrections(c => { c.words.apple = Date.now(); }));   // X's state before the change
  await p.evaluate(() => changeCorrections(c => { c.words.pizza = Date.now(); }));
  const undoBtn = await p.evaluate(() => !!document.querySelector('#corr-toast.open .corr-toast-undo'));
  await p.evaluate(() => { window.__undo = document.querySelector('#corr-toast .corr-toast-undo'); });
  await dropFiles(p, [{ name: '_chat.txt', data: Buffer.from(solo.join('\n') + '\n') }]);
  await waitForChat(p, { timeout: 30000 }); await settle(p, 300);
  const toastOpen = await p.evaluate(() => $('corr-toast').classList.contains('open'));
  await p.evaluate(() => window.__undo && window.__undo.click());
  await p.waitForTimeout(500);
  const r3 = await p.evaluate(async () => {
    const all = await dbGetAll();
    const solo = all.find(c => (c.senders || []).length === 1);
    const main = all.find(c => (c.senders || []).length > 1);
    return { soloWords: Object.keys((solo.corrections || {}).words || {}), mainWords: Object.keys((main.corrections || {}).words || {}), live: Object.keys((state.chatMeta.corrections || {}).words || {}) };
  });
  check('RV3 the old chat\'s Undo can\'t touch the newly opened chat', undoBtn && !toastOpen && r3.mainWords.includes('pizza') && !r3.soloWords.length && !r3.live.length, JSON.stringify({ toastOpen, ...r3 }));
  check('RV no page errors (RV1/RV3/RV8)', errs.length === 0, errs.slice(0, 2).join(' | '));
  await b.close();
}

/* ---------------------------------------------------------------- RV2 */
{
  const { browser: b, page: p, errors: errs } = await openViewer();
  clock = 0;
  const odd = [at(3, A, 'constructor'), at(3, M, '__proto__'), at(3, A, 'Constructor'), at(3, M, '‎Missed voice call'), at(3, A, 'toString')];
  const files = [{ name: '_chat.txt', data: Buffer.from(odd.join('\n') + '\n') }];
  await dropFiles(p, files); await waitForChat(p, { timeout: 30000 }); await settle(p, 300);
  const ruled = await p.evaluate(() => changeCorrections(c => { const m = state.messages.find(x => x.kind === 'call'); c.rules[bodyKey(m)] = { kind: { k: 'text' }, sample: 'x', at: 1 }; }).then(() => true, e => String(e)));
  await dropFiles(p, files);
  const opened = ruled === true && await waitForChat(p, { timeout: 30000 }).then(() => true, () => false);
  await settle(p, 300);
  const r2 = await p.evaluate(() => state.messages.map(m => m.kind).join(','));
  check('RV2 lines "constructor"/"__proto__" + a wording rule: the chat still opens', opened && r2 === 'text,text,text,text,text', r2);
  // A crafted backup with "__proto__" keys.
  const all = await p.evaluate(() => dbGetAll());
  // Own "__proto__" keys can only be written as JSON text (JSON.parse keeps them as own keys).
  const inject = (json, map, entries) => json.replace(new RegExp(`"${map}":\\{(\\}?)`), (m0, empty) => `"${map}":{${entries}${empty ? '}' : ','}`);
  let text = JSON.stringify({ type: 'whatsapp-viewer-backup', version: 1, chats: all });
  text = inject(text, 'rules', '"__proto__":{"kind":{"k":"notice"}},"constructor":{"kind":{"k":"notice"}}');
  text = inject(text, 'aliases', '"__proto__":{"to":"Mei Ling"}');
  JSON.parse(text);
  fs.writeFileSync('tests/out/corr-backup-proto.json', text);
  const { browser: b2, page: p2, errors: errs2 } = await openViewer();
  p2.on('dialog', d => d.accept());
  await p2.setInputFiles('#data-import-file', 'tests/out/corr-backup-proto.json');
  await p2.waitForTimeout(800);
  await dropFiles(p2, files);
  const opened2 = await waitForChat(p2, { timeout: 30000 }).then(() => true, () => false);
  await settle(p2, 300);
  const r2b = await p2.evaluate(() => ({ kinds: state.messages.map(m => m.kind).join(','), senders: state.senders.length, proto: Object.getPrototypeOf(state.chatMeta.corrections.rules) }));
  check('RV2 a backup with "__proto__"/"constructor" keys: the chat opens, the keys are inert', opened2 && r2b.senders === 2 && r2b.kinds.split(',').length === 5, JSON.stringify(r2b));
  check('RV2 no page errors', errs.length === 0 && errs2.length === 0, errs.concat(errs2).slice(0, 2).join(' | '));
  await b.close(); await b2.close();
}

/* ---------------------------------------------------------------- RV7 */
{
  const { browser: b, page: p, errors: errs } = await openViewer();
  await open(p);
  const r7 = await p.evaluate(async A2 => {
    const i = state.messages.findIndex(m => m.sender === A2);
    const c = corrStore(true);
    c.msgs[fpOf(i)] = { at: 1, kind: { k: 'deleted' } };
    await commitCorrections();                       // the message now has _orig
    await removeSenderAsParticipant(A2);
    await changeCorrections(cc => { cc.words.zzz = 1; });   // any later correction
    const m = state.messages[i];
    return { isSystem: m.isSystem, sender: m.sender, senders: state.senders.slice() };
  }, A2);
  check('RV7 a removed participant stays removed after later corrections', r7.isSystem && !r7.sender && !r7.senders.includes(A2), JSON.stringify(r7));
  check('RV7 no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  await b.close();
}

check('zero network requests', net.length === 0, net.join(', '));
check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();

/* ---------------------------------------------------------------- F1 */
console.log('\nF1  123k messages');
{
  const dir = 'tests/out/fx-bench-123000';
  if (!fs.existsSync(dir + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', dir, '--messages', '123000', '--media', '12000'], { stdio: 'inherit' });
  const { browser: b, page: p, errors: errs } = await openViewer();
  await loadFixture(p, dir, { timeout: 600000 });
  const r = await p.evaluate(async () => {
    const c = corrStore(true);
    // ~500 per-message corrections + a wording rule + a chat override.
    let n = 0;
    for (let i = 10; i < state.messages.length && n < 500; i += 241) {
      if (state.messages[i].isSystem || state.messages[i].attachment) continue;
      c.msgs[fpOf(i)] = { at: Date.now(), kind: { k: 'notice' } }; n++;
    }
    c.rules[bodyKey(state.messages.find(m => !m.isSystem && m.text))] = { kind: { k: 'notice' }, sample: '', at: Date.now() };
    c.chat.business = { v: true, at: Date.now() };
    const t0 = performance.now();
    await commitCorrections();
    const ms = Math.round(performance.now() - t0);
    let bad = 0;
    for (let i = 0; i < state.messageEls.length; i++) { const w = i >= state.renderStartIdx && i < state.renderEndIdx; if (!!state.messageEls[i] && !w) bad++; }
    return { ms, n, touched: state.corrTouched.length, bad, heap: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null };
  });
  check('F1 ~500 corrections + a rule applied to 123k messages in < 1.5 s', r.ms < 1500 && r.n > 400 && r.touched > r.n && r.bad === 0, JSON.stringify(r));
  check('F1 no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  await b.close();
}

const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
