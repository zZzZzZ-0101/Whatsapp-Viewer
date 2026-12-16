#!/usr/bin/env node
/* ============================================================
   Memories at the edges (real Chromium) — 2026-12-04.

   Lai: "run edge cases as much as possible". Every chat below is opened
   and every Memories page is walked (Today, Story, Our words, Days,
   Collections, People, Numbers, Keepsake), the Year in review of every
   year is stepped through card by card, and the word engine's lists are
   read — on a computer and on a 360 px phone. For each: no page error, no
   "undefined" / "NaN" / "[object", nothing wider than the screen, a
   headline that is never empty when there is something to show, and the
   numbers the chat was built to produce.

     X1  one message                     X11 everything in a hidden period
     X2  one day, 40 messages            X12 calls: odd lengths, missed, video
     X3  only one person ever writes     X13 one 100,000-character message
     X4  photos only, no words           X14 the word engine on hard text:
     X5  emoji only                          laughs in 12 spellings, repeats,
     X6  Chinese without spaces + 日本語      stretched words, skin tones,
     X7  Singlish, mixed in one line          flags, families, keycaps,
     X8  25 years, one message a month        @mentions, links, Thai, Arabic
     X9  29 February on a non-leap year  X15 the words card while it reads
     X10 a group of 40                   X16 ✕ leaves a word out everywhere
                                         X17 Year in review: keys, taps, Esc,
                                             360 px, Chinese, Back to a card
                                         X18 30 mornings on a 2-week chat:
                                             never empty, never the same
                                             lens twice running, stable all
                                             day; setting off = no headline
                                         X19 the 2026-12-04 review: ✕ on a
                                             repeat / stretched word / little
                                             word / merged message, without
                                             reading again; a long laugh is
                                             found by a tap; © ™ are not emoji;
                                             the cloud = the engine's words;
                                             the year keeps focus at its ends;
                                             a removed bookmark doesn't return
                                         X20 hard text (2026-12-04, round 2):
                                             a forwarded text counts once;
                                             tmr / tmrw / tomorrow, thx / tks /
                                             tq, 謝謝 / 谢谢, cafe / café, cats,
                                             definately are one word each (and
                                             never cat / cut, new / news, bad /
                                             bed, though / through); laughs by
                                             pattern (xixi, xswl, 233333, 哈哈,
                                             笑死, 草…); keyboard smash; 5pm,
                                             $20, google.com not words, #tbt
                                             one; "see you …" one family; a
                                             tap searches every spelling;
                                             "not the same word" and back
                                         X21 Chinese and English with extra
                                             care (Lai: "I only care about
                                             Chinese and English"): words the
                                             segmenter cuts apart (没事, 么么哒,
                                             唔该晒), the chat's own new words
                                             (阿胖), 555 / 呜呜 are crying not
                                             laughs, full-width ｏｋ, 666,
                                             Chinese slang spellings (冇问题,
                                             dbq), Manglish (walau / wah lau,
                                             tapau / dabao), mixed lines read
                                             "我们 makan 先" and found by a tap
                                         X22 the word model (now MemCore, 45-mem-core.js):
                                             a coined name (阿胖) and a pet
                                             name (胖胖) are words, never
                                             grammar; set expressions (事情
                                             太多了, 我也是) are phrases; a
                                             sentence frame filled from 256
                                             combinations gives no phrase and
                                             no learnt word; 加班了 is 加班;
                                             TT / QAQ / 555 / 呜呜 are crying
                                         X23 motion (44-motion.js) and the year
                                             in the app's own colours: at rest
                                             in an automated browser; with it
                                             on, a ghost that leaves, counts
                                             that end on their number, the
                                             quiz kept, a 1080 × 1350 picture,
                                             the theme circle; the year wears
                                             the theme (its background, text
                                             ≥ 4.5 : 1 light and dark), a
                                             doodle per card drawn in
                                         X24 what the 2026-12-15 walk-through
                                             found on the pages: a count of one
                                             said in the singular (1 message,
                                             1 photo, on 1 day, used once), no
                                             "about 0.0" for a silent chapter,
                                             中文 逐月看 and 晚上8点, a bare link
                                             never a month's moment, a photo
                                             first message as "📷 Photo", no word
                                             beside its own phrase on People, a
                                             festival's name whole in its day,
                                             a row's months said once
                                         X25 the details a careful reader
                                             notices (2026-12-16): durations in
                                             中文, never "0 min", 10× not 10.0×,
                                             a partial last year compared per
                                             day, within 5 % is even, the hour
                                             said one way, bars on one line
   Usage: node tests/e2e/memedges.mjs     (exit 1 on any failure)
   ============================================================ */
import { openViewer, dropFiles, waitForChat, settle, makeChecker } from './harness.mjs';

const { results, check } = makeChecker();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const pad = n => String(n).padStart(2, '0');
const L = (t, who, body) => `[${t.getDate()}/${t.getMonth() + 1}/${t.getFullYear()}, ${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}] ${who}: ${body}`;
const at = (y, mo, d, h = 12, mi = 0, s = 0) => new Date(y, mo - 1, d, h, mi, s);
const files = (lines, media = []) => [{ name: '_chat.txt', data: Buffer.from(lines.join('\n') + '\n') }, ...media.map(n => ({ name: n, data: PNG }))];
const BAD = /undefined|NaN|\[object|Invalid Date/;

async function openChat(lines, { media = [], clock = new Date(2026, 9, 11, 10), viewport } = {}) {
  const v = await openViewer(viewport ? { viewport } : undefined);
  await v.page.clock.setSystemTime(clock);
  await dropFiles(v.page, files(lines, media));
  await waitForChat(v.page, { timeout: 60000 });
  await settle(v.page, 300);
  return v;
}
async function memOpen(page, p) {
  await page.evaluate(p => openAnalytics(p), p);
  await page.waitForFunction(p => document.getElementById('an-body').dataset.page === p && !document.getElementById('mem-progress'), p, { timeout: 60000 });
  await settle(page, 150);
}
/* Every page, every year card, every words tab. Returns what went wrong. */
async function walk(page, label) {
  const bad = [];
  const pages = await page.evaluate(() => { openAnalytics('today'); return null; }).then(() => page.waitForFunction(() => document.getElementById('an-body').dataset.page === 'today', null, { timeout: 60000 }))
    .then(() => page.evaluate(() => [...document.querySelectorAll('#mem-nav [data-mem-page]')].map(b => b.dataset.memPage)));
  for (const p of pages.length ? pages : ['today']) {
    await memOpen(page, p);
    if (p === 'numbers') await page.evaluate(async () => { await wordStats(); });
    const r = await page.evaluate(() => {
      const b = document.getElementById('an-body');
      return { txt: b.innerText, wide: b.scrollWidth - b.clientWidth, doc: document.documentElement.scrollWidth - window.innerWidth };
    });
    if (BAD.test(r.txt)) bad.push(`${p}: "${r.txt.match(BAD)[0]}"`);
    if (r.wide > 1 || r.doc > 1) bad.push(`${p}: ${Math.max(r.wide, r.doc)} px too wide`);
    if (p === 'numbers') {
      for (const tab of ['words', 'phrases', 'sent', 'emoji', 'expr']) {
        const has = await page.evaluate(tab => { const b = document.querySelector(`[data-st-tab="${tab}"]`); if (b) b.click(); return !!b; }, tab);
        if (!has) continue;
        const t = await page.evaluate(() => { const b = document.getElementById('st-say'); return { txt: b.innerText, wide: b.scrollWidth - b.clientWidth }; });
        if (BAD.test(t.txt)) bad.push(`numbers/${tab}: "${t.txt.match(BAD)[0]}"`);
        if (t.wide > 1) bad.push(`numbers/${tab}: ${t.wide} px too wide`);
      }
      await page.evaluate(() => { const b = document.querySelector('[data-st-tab="words"]'); if (b) b.click(); });
    }
  }
  // Today's headline: when there is one, it is never empty.
  await memOpen(page, 'today');
  const d = await page.evaluate(() => { const c = document.querySelector('.mem-daily'); return c ? { eyebrow: (c.querySelector('.mem-daily-eye') || c).innerText.trim(), body: c.innerText.trim().length } : null; });
  if (d && (!d.eyebrow || d.body < 8)) bad.push('today: an empty headline');
  // Year in review: every year, every card.
  const years = await page.evaluate(() => memReviewYears());
  for (const y of years) {
    const r = await page.evaluate(y => {
      yrOpen(y);
      if (!_yr.el) return { none: true };
      const out = [];
      for (let i = 0; i < _yr.cards.length; i++) {
        yrShow(i);
        const c = document.getElementById('yr-card');
        out.push({ txt: c.innerText, wide: c.scrollWidth - c.clientWidth, view: _yr.el.scrollWidth - _yr.el.clientWidth });
      }
      yrClose(true);
      return { cards: out };
    }, y);
    if (r.none) { bad.push(`year ${y}: offered but did not open`); continue; }
    r.cards.forEach((c, i) => {
      if (!c.txt.trim()) bad.push(`year ${y} card ${i + 1}: empty`);
      if (BAD.test(c.txt)) bad.push(`year ${y} card ${i + 1}: "${c.txt.match(BAD)[0]}"`);
      if (c.wide > 1 || c.view > 1) bad.push(`year ${y} card ${i + 1}: too wide`);
    });
  }
  await page.evaluate(() => closeAnalytics());
  return bad;
}
async function scenario(name, lines, opts = {}, extra) {
  for (const viewport of [undefined, { width: 360, height: 760 }]) {
    const v = await openChat(lines, { ...opts, viewport });
    const where = viewport ? '360 px' : 'computer';
    let bad = [];
    try { bad = await walk(v.page, name); if (extra && !viewport) await extra(v.page); }
    catch (e) { bad.push('threw: ' + String(e.message || e).split('\n')[0]); }
    check(`${name} — every page, every year card (${where})`, bad.length === 0, bad.slice(0, 4).join(' | '));
    check(`${name} — no page error, no request (${where})`, v.errors.length === 0 && v.net.length === 0, v.errors.slice(0, 2).join(' | ') + v.net.slice(0, 2).join(' '));
    await v.browser.close();
  }
}
const engine = page => page.evaluate(async () => { const r = await wordStats(); return r; });

/* ---------------------------------------------------------------- X1–X3 */
console.log('\nX1–X3  the smallest chats');
await scenario('X1 one message', [L(at(2026, 3, 1), 'Ana', 'hello')]);
await scenario('X2 one day', Array.from({ length: 40 }, (_, k) => L(at(2025, 6, 7, 9, k), k % 2 ? 'Ana' : 'Ben', `line ${k} about the picnic`)));
await scenario('X3 one person writes', Array.from({ length: 200 }, (_, k) => L(at(2024, 1, 1 + Math.floor(k / 3), 8 + (k % 3)), 'Ana', ['are you there?', 'hello??', 'call me back', 'miss you'][k % 4])), {}, async page => {
  const r = await page.evaluate(async () => { await wordStats(); return { by: wordStatsReady().by.length, top: wordStatsReady().all.sent[0] }; });
  check('X3 one voice: no per-person tabs, the most sent message is found', r.by === 0 && r.top && r.top[1] === 50, JSON.stringify(r));
});

/* ---------------------------------------------------------------- X4–X7 */
console.log('\nX4–X7  photos, emoji, scripts');
{
  const media = [], lines = [];
  for (let k = 0; k < 60; k++) { const n = `000000${pad(k)}-PHOTO-2025-0${1 + (k % 9)}-10-10-00-00.jpg`; media.push(n); lines.push(L(at(2025, 1 + (k % 9), 10, 10, k), k % 2 ? 'Ana' : 'Ben', `‎<attached: ${n}>`)); }
  await scenario('X4 photos only', lines, { media }, async page => {
    const r = await page.evaluate(async () => { const x = await wordStats(); return x.all.words.length + x.all.phrases.length + x.all.sent.length; });
    check('X4 no words where there are only photos', r === 0, String(r));
  });
}
await scenario('X5 emoji only', Array.from({ length: 120 }, (_, k) => L(at(2025, 2, 1 + (k % 27), 9 + (k % 9)), k % 2 ? 'Ana' : 'Ben', ['😂😂😂', '❤️', '👍🏽', '🇸🇬🇸🇬', '👨‍👩‍👧', '🙏🏻❤️'][k % 6])), {}, async page => {
  const r = await engine(page);
  const em = Object.fromEntries(r.all.emoji);
  check('X5 emoji counted as the pictures they are', em['😂'] === 60 && em['❤️'] === 40 && em['👍🏽'] === 20 && em['🇸🇬'] === 40 && em['👨‍👩‍👧'] === 20 && em['🙏🏻'] === 20, JSON.stringify(r.all.emoji));
  check('X5 emoji-only messages are not "words" or "sent most"', r.all.words.length === 0 && r.all.sent.length === 0, JSON.stringify([r.all.words, r.all.sent]));
});
await scenario('X6 Chinese + Japanese', Array.from({ length: 90 }, (_, k) => L(at(2024, 5, 1 + (k % 28), 20, k % 59), k % 2 ? '小明' : '美玲', ['我们去老地方吃饭吧', '今天好累啊', '明天见啦', 'カレーを食べたい', '哈哈哈哈', '好好好'][k % 6])), {}, async page => {
  const r = await engine(page);
  const ph = r.all.phrases.map(x => x[0]), w = r.all.words.map(x => x[0]);
  // Five words and 吧 are longer than a phrase (2–4 words): the whole line is
  // a message sent again and again, written as sent.
  const sn = r.all.sent.map(x => x[0]);
  check('X6 a Chinese line is found and written without spaces', [...ph, ...sn].some(p => /^我们去老地方/.test(p)), JSON.stringify([ph, sn]));
  check('X6 single characters and particles are not words', !w.some(x => [...x].length < 2) && !w.includes('啊'), JSON.stringify(w));
  check('X6 哈哈哈哈 is a laugh, 好好好 a repeat', r.all.laughs.n === 15 && r.all.repeats.some(x => x[0] === '好好好' && x[1] === 15), JSON.stringify([r.all.laughs, r.all.repeats]));
});
await scenario('X7 Singlish mixed', Array.from({ length: 140 }, (_, k) => L(at(2025, 3, 1 + (k % 28), 12, k % 59), k % 2 ? 'Wei' : 'Siti', ['ok lah', 'later leh', 'can or not', 'jialat sia', 'wah so shiok', 'eat already?', 'paiseh ah', '我们 makan 先'][k % 8])), {}, async page => {
  const r = await engine(page);
  const pt = Object.fromEntries(r.all.particles);
  check('X7 lah / leh / sia are little words, not lost', pt.lah === 18 && pt.leh === 18 && pt.sia === 18, JSON.stringify(r.all.particles));
  check('X7 Singlish words are words', ['jialat', 'shiok', 'paiseh', 'makan'].every(x => r.all.words.some(w => w[0] === x)), JSON.stringify(r.all.words.slice(0, 12)));
});

/* ---------------------------------------------------------------- X8–X10 */
console.log('\nX8–X10  long, leap, large');
{
  const lines = [];
  for (let y = 2001; y <= 2026; y++) for (let m = 1; m <= 12; m++) if (y < 2026 || m <= 9) lines.push(L(at(y, m, 15, 20), m % 2 ? 'Ana' : 'Ben', `month ${m} of ${y}`));
  await scenario('X8 25 years', lines, {}, async page => {
    const r = await page.evaluate(() => ({ years: memReviewYears().length, first: memReviewYears().slice(-1)[0] }));
    check('X8 a review for every one of the 26 years', r.years === 26 && r.first === 2001, JSON.stringify(r));
  });
}
await scenario('X9 29 February', [L(at(2024, 2, 29, 9), 'Ana', 'a leap day!'), L(at(2024, 2, 29, 9, 5), 'Ben', 'only every four years'), L(at(2024, 3, 1, 9), 'Ana', 'march now')], { clock: new Date(2025, 1, 28, 9) }, async page => {
  await memOpen(page, 'today');
  const r = await page.evaluate(() => document.getElementById('an-body').innerText);
  check('X9 the leap day comes back on 28 February the year after', /leap day/.test(r), r.slice(0, 160));
});
{
  const people = Array.from({ length: 40 }, (_, k) => `Member ${k + 1}`), lines = [];
  for (let k = 0; k < 2400; k++) lines.push(L(at(2025, 1 + (k % 12), 1 + (k % 28), 8 + (k % 12), k % 60), people[(k * 7) % 40], ['meeting at 8', 'who is coming?', 'thanks all', 'see you there 👍'][k % 4]));
  await scenario('X10 a group of 40', lines, {}, async page => {
    const r = await engine(page);
    check('X10 three people shown by name, not forty', r.by.length === 3, String(r.by.length));
  });
}

/* ---------------------------------------------------------------- X11–X13 */
console.log('\nX11–X13  hidden, calls, a huge message');
{
  const lines = Array.from({ length: 80 }, (_, k) => L(at(2025, 4, 1 + (k % 20), 10, k % 59), k % 2 ? 'Ana' : 'Ben', 'something private'));
  const v = await openChat(lines);
  await v.page.evaluate(() => changeCorrections(c => { c.periods.push({ from: '2025-01-01', to: '2025-12-31', at: Date.now() }); }));
  await settle(v.page, 400);
  const bad = await walk(v.page, 'X11');
  const r = await engine(v.page);
  check('X11 everything hidden: every page still opens', bad.length === 0, bad.slice(0, 4).join(' | '));
  check('X11 nothing hidden is counted', r.all.words.length === 0 && r.all.sent.length === 0, JSON.stringify(r.all.sent));
  check('X11 no page error', v.errors.length === 0, v.errors.join(' | '));
  await v.browser.close();
}
await scenario('X12 calls', [
  L(at(2025, 5, 1, 9), 'Ana', '‎Voice call, ‎1:02:03'), L(at(2025, 5, 1, 10), 'Ben', '‎Video call, ‎45 sec'),
  L(at(2025, 5, 2, 9), 'Ana', '‎Missed voice call'), L(at(2025, 5, 2, 9, 30), 'Ben', '‎Voice call, ‎No answer'),
  L(at(2025, 5, 3, 9), 'Ana', 'call me later'), L(at(2025, 5, 3, 9, 1), 'Ben', 'ok'),
], {}, async page => {
  await memOpen(page, 'numbers');
  const txt = await page.evaluate(() => document.getElementById('an-body').innerText);
  check('X12 two answered calls, an hour and more together', /\b2\b[\s\S]{0,40}call/i.test(txt) && /1 h|1h|1:03|63 min/i.test(txt), (txt.match(/.{0,30}call.{0,40}/i) || [''])[0]);
});
await scenario('X13 one huge message', [L(at(2025, 7, 1, 9), 'Ana', 'start'), L(at(2025, 7, 1, 9, 1), 'Ben', ('long story '.repeat(9000)) + 'end'), L(at(2025, 7, 1, 9, 2), 'Ana', 'wow')], {}, async page => {
  const r = await engine(page);
  // Read in full (its last word is read), and counted as the one message it is: a pasted text doesn't fill the list.
  const raw = await page.evaluate(() => ({ end: _mem.wsRaw.ids.has('end'), story: _mem.wsRaw.df[0][_mem.wsRaw.ids.get('story')] }));
  check('X13 a 100k-character message is read in full, and counts once', raw.end && raw.story === 1 && !r.all.words.some(w => w[0] === 'story'), JSON.stringify([raw, r.all.words.slice(0, 3)]));
});

/* ---------------------------------------------------------------- X14 */
console.log('\nX14  the word engine on hard text');
{
  const S = [];
  let t = at(2024, 1, 1, 9);
  const say = (who, body) => { t = new Date(t.getTime() + 7 * 60000); S.push(L(t, who, body)); };
  const R = (n, f) => { for (let i = 0; i < n; i++) f(i); };
  R(40, i => say('Mei Ling', ['hahaha ok lah', 'HAHAHAHA', 'hahahahaha so funny', '哈哈哈哈哈', 'lol', 'ok', 'Ok.', 'okkk'][i % 8]));
  R(32, i => say('Alex Tan', ['on my way', 'On my way!', 'good night 😴', 'see you tomorrow', 'sooo tired', 'soooooo hungry', 'noooo way', 'so tired'][i % 8]));
  R(36, i => say('Siti', ['bla bla bla', 'no no no', 'bye bye', '好好好', 'hehehe', 'blablabla', 'xixi', 'hhhh', '嘻嘻嘻 ไปกินข้าวกันไหม'][i % 9]));
  R(24, i => say('Mei Ling', ['👍🏽👍🏽', '🇸🇬 national day!', '👨‍👩‍👧 family dinner', '❤️❤', '😂😂😂😂', '1️⃣ first', '🙏🏻❤️ thank you', 'thank you so much'][i % 8]));
  R(24, i => say('Alex Tan', ['https://example.com/a?b=1 check this', '@Mei Ling see this', '@⁨Siti⁩ look', 'mail me at a@b.com', 'مرحبا صديقي', 'שלום חבר', '哈哈哈哈', 'lmao'][i % 8]));
  await scenario('X14 hard text', S, {}, async page => {
    const r = await engine(page);
    const A = r.all, get = (list, k) => (list.find(x => x[0] === k) || [0, 0])[1];
    check('X14 every laugh, in every spelling, is a laugh', A.laughs.n === 25 + 12 + 16 + 6, `${A.laughs.n} ${JSON.stringify(A.laughs.top)}`);
    check('X14 laughs never become words', !A.words.some(w => /^(ha)+|lol|lmao|hehe|xixi|hhh|哈|嘻/.test(w[0])), JSON.stringify(A.words.slice(0, 10)));
    check('X14 "bla bla bla", "no no no", "bye bye", "blablabla", "好好好" are repeats', get(A.repeats, 'bla bla bla') === 4 && get(A.repeats, 'no no no') === 4 && get(A.repeats, 'bye bye') === 4 && get(A.repeats, 'blablabla') === 4 && get(A.repeats, '好好好') === 4, JSON.stringify(A.repeats));
    check('X14 stretched spellings are listed, and count as the plain word', get(A.stretched, 'sooo') === 4 && get(A.sent, 'so tired') === 8 && get(A.sent, 'ok') === 15 && !A.words.some(w => w[0] === 'soo'), JSON.stringify([A.stretched, A.sent.slice(0, 6)]));
    check('X14 "on my way" (any case, any punctuation), always the whole message: under Sent most only', get(A.sent, 'on my way') === 8 && !get(A.phrases, 'on my way'), JSON.stringify([A.sent.slice(0, 6), A.phrases.slice(0, 6)]));
    check('X14 skin tone, flag, family and keycap are one picture each', get(A.emoji, '👍🏽') === 6 && get(A.emoji, '🇸🇬') === 3 && get(A.emoji, '👨‍👩‍👧') === 3 && get(A.emoji, '1️⃣') === 3 && !A.emoji.some(e => e[0] === '🏽' || e[0] === '‍'), JSON.stringify(A.emoji));
    check('X14 emoji sent together are counted as combinations', get(A.combos, '👍🏽👍🏽') === 3 && get(A.combos, '😂😂😂') === 3 && get(A.combos, '🙏🏻❤️') === 3, JSON.stringify(A.combos));
    check('X14 links, e-mail addresses and @mentions are not words', !A.words.some(w => /example|https|com|ling|siti|mail/.test(w[0]) && w[0] !== 'mail'), JSON.stringify(A.words));
    check('X14 other languages are read by the general rules: Arabic, Hebrew and Thai words are words', ['مرحبا', 'שלום', 'กิน'].every(x => A.words.some(w => w[0] === x)), JSON.stringify(A.words));
    check('X14 each person has their own lists', r.by.length === 3 && r.by.every(p => p.b.sent.length || p.b.laughs.n), r.by.map(p => p.name).join(', '));
    // X15 the card while it reads, then filled in place.
    await page.evaluate(() => { _mem.ws = null; _mem.wsGen = -1; });
    await page.evaluate(() => openAnalytics('numbers'));
    await page.waitForFunction(() => document.getElementById('an-body').dataset.page === 'numbers', null, { timeout: 30000 });
    const filled = await page.waitForFunction(() => document.querySelector('#st-say [data-st-tab]'), null, { timeout: 30000 }).then(() => true, () => false);
    check('X15 the words card fills itself in when the reading is done', filled);
    // X16 ✕ leaves a word out of every list.
    await page.evaluate(() => { document.querySelector('[data-st-tab="sent"]').click(); });
    await page.click('#st-say [data-mem-hide-word="on my way"]');
    await page.waitForFunction(() => wordStatsReady() === null || !wordStatsReady().all.sent.some(x => x[0] === 'on my way'), null, { timeout: 15000 });
    const after = await engine(page);
    check('X16 ✕ leaves "on my way" out (a correction, the export untouched)', !after.all.sent.some(x => x[0] === 'on my way') && !after.all.phrases.some(x => x[0] === 'on my way') && await page.evaluate(() => state.messages.some(m => m.text === 'on my way')), JSON.stringify(after.all.sent.slice(0, 4)));
  });
}

/* ---------------------------------------------------------------- X17 */
console.log('\nX17  Year in review by hand');
{
  const lines = [];
  for (let d = 0; d < 400; d++) { const t = new Date(2024, 0, 1 + d, 9); for (let k = 0; k < 1 + (d % 4); k++) lines.push(L(new Date(t.getTime() + k * 600000), k % 2 ? 'Ana' : 'Ben', ['morning!', 'lunch?', 'on my way', 'good night'][k])); }
  for (const viewport of [undefined, { width: 360, height: 740 }]) {
    const v = await openChat(lines, { viewport, clock: new Date(2025, 11, 20, 9) });
    const page = v.page, where = viewport ? '360 px' : 'computer';
    await memOpen(page, 'today');
    const strip = await page.$('.mem-yr-strip [data-mem-year="2025"]');
    check(`X17 December offers "Your 2025" on Today (${where})`, !!strip);
    await page.click('.mem-yr-strip [data-mem-year="2025"]');
    await page.waitForSelector('.yr-view');
    const n = await page.evaluate(() => _yr.cards.length);
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    check(`X17 → steps through the cards (${where})`, (await page.evaluate(() => _yr.i)) === 2);
    await page.keyboard.press('End');
    check(`X17 End goes to the last card, › is then disabled (${where})`, await page.evaluate(n => _yr.i === n - 1 && document.querySelector('[data-yr-step="1"]').disabled, n));
    await page.keyboard.press('Home');
    const box = await page.$eval('#yr-card', el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    // On the card's own space (its top padding), never on a bubble: a bubble
    // is a door to the chat, not a page turn.
    await page.mouse.click(box.x + box.w * 0.8, box.y + 10);
    await page.mouse.click(box.x + box.w * 0.8, box.y + 10);
    await page.mouse.click(box.x + box.w * 0.1, box.y + 10);
    check(`X17 a tap on the right goes on, on the left goes back (${where})`, (await page.evaluate(() => _yr.i)) === 1);
    const segs = await page.evaluate(() => document.querySelectorAll('.yr-seg').length);
    check(`X17 one segment per card (${where})`, segs === n, `${segs} / ${n}`);
    const wide = await page.evaluate(() => document.querySelector('.yr-view').scrollWidth - document.querySelector('.yr-view').clientWidth);
    check(`X17 nothing wider than the screen (${where})`, wide <= 1, String(wide));
    // "Open this day" → the chat → "Back to Memories" → the same card.
    const at0 = await page.evaluate(() => { for (let i = 0; i < _yr.cards.length; i++) { yrShow(i); if (document.querySelector('#yr-card [data-mem-day]')) return i; } return -1; });
    if (at0 >= 0) {
      await page.click('#yr-card [data-mem-day]');
      await page.waitForFunction(() => !document.getElementById('analytics').classList.contains('open'), null, { timeout: 15000 });
      await settle(page, 400);
      await page.click('#chat-back-pill');
      await page.waitForSelector('.yr-view', { timeout: 15000 });
      check(`X17 Back to Memories returns to the same card (${where})`, (await page.evaluate(() => _yr.i)) === at0, String(await page.evaluate(() => _yr.i)));
    }
    await page.keyboard.press('Escape');
    check(`X17 Esc closes the year, Memories stays open (${where})`, await page.evaluate(() => !_yr.el && document.getElementById('analytics').classList.contains('open')));
    await page.evaluate(() => { closeAnalytics(); setLanguage('zh'); });
    await page.evaluate(() => { openAnalytics('story'); });
    await page.waitForFunction(() => document.querySelector('[data-mem-year="2024"]'), null, { timeout: 30000 });
    await page.click('[data-mem-year="2024"]');
    const zh = await page.evaluate(() => document.querySelector('.yr-view').innerText);
    check(`X17 in Chinese (${where})`, /你们的 2024|条消息/.test(zh) && !BAD.test(zh), zh.slice(0, 80));
    check(`X17 no page error (${where})`, v.errors.length === 0, v.errors.join(' | '));
    await v.browser.close();
  }
}

/* ---------------------------------------------------------------- X18 */
console.log('\nX18  mornings: a two-week chat, then two years');
{
  // Every morning at 9, then the same day at 21: what Today's memory is.
  const mornings = async (page, from, n) => {
    const out = [];
    for (let d = 0; d < n; d++) {
      await page.clock.setSystemTime(new Date(from.getFullYear(), from.getMonth(), from.getDate() + d, 9));
      const a = await page.evaluate(() => { const p = memDailyPick(memModel()); return p ? p.lens + '|' + p.key : null; });
      await page.clock.setSystemTime(new Date(from.getFullYear(), from.getMonth(), from.getDate() + d, 21));
      const b = await page.evaluate(() => { const p = memDailyPick(memModel()); return p ? p.lens + '|' + p.key : null; });
      out.push({ a, b });
    }
    return out;
  };
  const lines = [];
  for (let d = 0; d < 14; d++) for (let k = 0; k < 6; k++) lines.push(L(at(2026, 3, 1 + d, 9 + k), k % 2 ? 'Ana' : 'Ben', ['morning', 'how was it', 'lunch at the hawker?', 'yes!', 'see you', 'night'][k]));
  const v = await openChat(lines, { clock: new Date(2026, 3, 1, 9) });
  const m = await mornings(v.page, new Date(2026, 3, 1), 30);
  const picks = m.map(x => x.a), P = new Set(picks.filter(Boolean)).size;
  const firstP = picks.slice(0, P);
  check('X18 two weeks: a headline every morning for 30 days', picks.every(Boolean), String(picks.filter(x => !x).length));
  check('X18 two weeks: the same memory all day (morning = evening)', m.every(x => x.a === x.b));
  check('X18 two weeks: nothing repeats until every moment has been shown', P >= 14 && new Set(firstP).size === firstP.length, `${P} moments, first ${firstP.length} mornings: ${new Set(firstP).size} different`);
  await v.page.evaluate(() => { settings.storyChanges = false; });
  await memOpen(v.page, 'today');
  check('X18 with "Memories show something different each day" off: no headline', await v.page.evaluate(() => !document.querySelector('.mem-daily')));
  check('X18 no page error (two weeks)', v.errors.length === 0, v.errors.join(' | '));
  await v.browser.close();
  // Two years with photos: several kinds of memory to choose from every day.
  const L2 = [], media = [];
  for (let d = 0; d < 730; d++) {
    const t = new Date(2024, 0, 1 + d, 9);
    const n = d % 97 === 0 ? 60 : 2 + (d % 5);
    for (let k = 0; k < n; k++) L2.push(L(new Date(t.getTime() + k * 300000), k % 2 ? 'Ana' : 'Ben', ['morning!', 'lunch?', 'on my way', 'the old bridge again', 'good night', 'haha ok'][k % 6]));
    if (d % 30 === 3) { const f = `0000${String(d).padStart(4, '0')}-PHOTO-${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}-12-00-00.jpg`; media.push(f); L2.push(L(new Date(t.getTime() + 3 * 3600000), 'Ana', `‎<attached: ${f}>`)); }
  }
  const w = await openChat(L2, { media, clock: new Date(2026, 1, 1, 9) });
  const m2 = await mornings(w.page, new Date(2026, 1, 1), 30);
  const lens = m2.map(x => x.a && x.a.split('|')[0]);
  const twice = lens.filter((l, i) => i && l === lens[i - 1]).length;
  check('X18 two years: never the same kind of memory two days running', twice === 0 && lens.every(Boolean), lens.join(' '));
  check('X18 two years: 30 different moments in 30 mornings', new Set(m2.map(x => x.a)).size === 30, String(new Set(m2.map(x => x.a)).size));
  check('X18 two years: at least four kinds of memory in a month', new Set(lens).size >= 4, [...new Set(lens)].join(', '));
  check('X18 no page error (two years)', w.errors.length === 0, w.errors.join(' | '));
  await w.browser.close();
}

/* ---------------------------------------------------------------- X19 */
console.log('\nX19  what the 2026-12-04 review found');
{
  const LX = ['bye bye see you', 'soooo tired lah', 'blablabla again', 'hahahahahahahahaha so funny', 'so tired', 'sooo tired', 'see you tomorrow at the park', 'Copyright © 2025 ™ really'];
  const lines = [];
  for (let d = 0; d < 60; d++) LX.forEach((x, j) => lines.push(L(at(2025, 1, 1 + d, 9, j), j % 2 ? 'Ana' : 'Ben', x)));
  const v = await openChat(lines);
  const page = v.page;
  const r0 = await page.evaluate(async () => { const r = await wordStats(); window.__raw = _mem.wsRaw; return r.all; });
  check('X19 before: the repeat, the stretched word, the little word and the merged message are listed',
    r0.repeats.some(x => x[0] === 'bye bye') && r0.repeats.some(x => x[0] === 'blablabla') && r0.stretched.some(x => x[0] === 'soooo') && r0.particles.some(x => x[0] === 'lah') && r0.sent.some(x => x[0] === 'so tired' && x[1] === 120), JSON.stringify({ rep: r0.repeats, st: r0.stretched, sent: r0.sent.slice(0, 3) }));
  check('X19 © and ™ written as text are not emoji', !r0.emoji.some(x => /[\u00A9\u2122]/.test(x[0])), JSON.stringify(r0.emoji));
  check('X19 a laugh is listed as written (no "…" key)', r0.laughs.top.length > 0 && r0.laughs.top.every(x => !x[0].endsWith('…')), JSON.stringify(r0.laughs.top));
  await page.evaluate(k => doSearch(k), r0.laughs.top[0][0]);
  await settle(page, 800);
  check('X19 a tap on the longest laugh finds it in the chat', (await page.evaluate(() => state.matches.length)) > 0);
  await page.evaluate(async () => { for (const w of ['bye bye', 'blablabla', 'soooo', 'lah', 'so tired']) await changeCorrections(c => { c.words[w] = Date.now(); }); });
  const r1 = await page.evaluate(() => { const r = wordStatsReady(); return r && { all: r.all, same: _mem.wsRaw === window.__raw }; });
  check('X19 ✕ takes the line away at once, without reading the chat again', !!r1 && r1.same);
  check('X19 ✕ works on a repeat, a stretched word, a little word and a message merged from "sooo tired"', !!r1 &&
    !r1.all.repeats.some(x => x[0] === 'bye bye' || x[0] === 'blablabla') && !r1.all.stretched.some(x => x[0] === 'soooo') && !r1.all.particles.some(x => x[0] === 'lah') && !r1.all.sent.some(x => x[0] === 'so tired'), r1 && JSON.stringify(r1.all.sent.slice(0, 4)));
  // The word cloud on Numbers is the engine's list (not an older count).
  await memOpen(page, 'numbers');
  await page.waitForFunction(() => document.querySelector('#an-cloud .wc-word'), null, { timeout: 30000 });
  const cloud = await page.evaluate(() => ({ shown: [...document.querySelectorAll('#an-cloud .wc-word')].map(e => e.textContent), engine: wordStatsReady().all.words.map(x => x[0]) }));
  check('X19 the word cloud shows the engine\'s words', cloud.shown.length > 0 && cloud.shown.join() === cloud.engine.slice(0, cloud.shown.length).join(), JSON.stringify(cloud.shown.slice(0, 5)));
  // Year in review: at the last card the disabled › doesn't take focus to <body>.
  await page.evaluate(() => yrOpen(2025));
  await page.waitForSelector('.yr-view');
  for (let k = 0; k < 20; k++) { const b = await page.$('[data-yr-step="1"]:not([disabled])'); if (!b) break; await b.click(); }
  const end = await page.evaluate(() => ({ i: _yr.i, n: _yr.cards.length, inYear: !!document.activeElement && document.querySelector('.yr-view').contains(document.activeElement) }));
  check('X19 at the last card focus stays in the year', end.i === end.n - 1 && end.inYear, JSON.stringify(end));
  await page.keyboard.press('ArrowLeft');
  check('X19 then ← still goes back', (await page.evaluate(() => _yr.i)) === end.n - 2);
  await page.keyboard.press('End');
  await page.keyboard.press('Escape');
  check('X19 and Esc closes only the year', await page.evaluate(() => !_yr.el && document.getElementById('analytics').classList.contains('open')));
  // Today's memory: a bookmark removed today no longer comes back as "kept".
  const kept = await page.evaluate(() => {
    const model = memModel(), now = new Date();
    const idx = state.messages.findIndex(m => m.text === 'see you tomorrow at the park');
    state.chatMeta.bookmarks = state.chatMeta.bookmarks || {};
    state.chatMeta.bookmarks[idx] = { added: Date.now() - 8 * 86400000 };
    const a = memDailyCandidates(model, now).kept.some(c => c.idx === idx);
    delete state.chatMeta.bookmarks[idx];
    const b = memDailyCandidates(model, now).kept.some(c => c.idx === idx);
    return { a, b };
  });
  check('X19 a kept message comes back a week later, and not once its bookmark is removed', kept.a && !kept.b, JSON.stringify(kept));
  check('X19 no page error', v.errors.length === 0, v.errors.join(' | '));
  await v.browser.close();
}

/* ---------------------------------------------------------------- X20 */
console.log('\nX20  hard text: spellings, laughs, families, not-words');
{
  const C = [
    ['see you tmr', 20], ['ok tmrw then', 15], ['tomorrow is fine', 10],
    ['the cat is asleep', 8], ['cats are weird', 8], ['cut the cake', 8],
    ['Café after work?', 5], ['cafe later', 5], ['謝謝你', 10], ['谢谢你', 10],
    [('covid vaccine booster appointment clinic '.repeat(60)).trim(), 1],
    ['meet at 5pm', 15], ['call at 10am', 15], ['$20 each', 10],
    ['xixi', 6], ['233333', 6], ['hhhh', 6], ['LOLOL', 6], ['xswl', 6], ['哈哈哈哈哈', 6], ['嘻嘻', 6], ['笑死', 6], ['草', 6], ['ahahahah', 6], ['lmfaooo', 6], ['hehe', 6],
    ['asdfghjkl', 10], ['see you later', 10], ['see you soon', 10], ['see you tonight', 10],
    ['i love you', 15], ['love you', 10], ['love u', 10], ['luv u', 5], ['ily', 5],
    ['晚安', 10], ['早安', 10], ['我爱你', 10], ['我愛你', 5],
    ['check google.com', 10], ['#tbt lol', 10],
    ['pleaseeee', 5], ['please', 5], ['good morning', 10], ['Good morning!!', 5], ['gm', 10], ['gd mrng', 4],
    ['thanks', 8], ['thx', 8], ['tks', 6], ['tq', 4], ['thank you', 8], ['ty', 6],
    ['definitely', 6], ['definately', 6], ['defo', 4],
    ['the news today', 6], ['a new phone', 6], ['bad weather', 6], ['bed early', 6], ['even though it rains', 10], ['walk through the park', 10], ['your turn', 5], ['us too', 5],
  ];
  const lines = [];
  let k = 0;
  for (const [tx, n] of C) for (let i = 0; i < n; i++, k++) lines.push(L(new Date(2024, 0, 1 + (k % 600), 8 + (k % 12), k % 60), k % 2 ? 'Ana' : 'Ben', tx));
  const v = await openChat(lines);
  const page = v.page;
  const r = (await engine(page)).all;
  const row = (list, w) => list.find(x => x[0] === w);
  const vars = x => (x && x[2] && x[2].vars ? x[2].vars.map(v => v[0]) : []);
  const has = (list, w, n, vs = []) => { const x = row(list, w); return !!x && (n === undefined || x[1] === n) && vs.every(s => vars(x).includes(s)); };
  check('X20 a forwarded text (60 × five words) counts once: none of its words is listed', !r.words.some(x => /covid|vaccine|booster|clinic/.test(x[0])), JSON.stringify(r.words.slice(0, 6)));
  check('X20 tmr, tmrw, tomorrow are one word (45), shown with its spellings', has(r.words, 'tomorrow', 45, ['tmr', 'tmrw']), JSON.stringify(row(r.words, 'tomorrow')));
  check('X20 thx, tks, tq are "thanks" (26); ty is "thank you"', has(r.words, 'thanks', 26, ['thx', 'tks', 'tq']) && has(r.sent, 'thank you', 14, ['ty']), JSON.stringify([row(r.words, 'thanks'), row(r.sent, 'thank you')]));
  // 我爱你 is 我 + 爱你 since 2026-12-15: a chat this small used to skip the word engine (the
  // browser's cut kept 我爱你 whole); with the dictionary it is cut like every chat, and a pronoun
  // is a word of its own (我知道 → 我 + 知道, Lai 2026-12-15). The folding is what is checked.
  check('X20 謝謝 and 谢谢 are one word (20); 愛你 / 爱你 one (15)', has(r.words, '谢谢', 20, ['謝謝']) && has(r.words, '爱你', 15, ['愛你']), JSON.stringify(r.words.filter(x => /[谢謝爱愛]/.test(x[0]))));
  check('X20 cafe / café, cats / cat, definately / defo are one word each', has(r.words, 'café', 10, ['cafe']) && has(r.words, 'cat', 16, ['cats']) && has(r.words, 'definitely', 16, ['definately', 'defo']), JSON.stringify([row(r.words, 'café'), row(r.words, 'cat'), row(r.words, 'definitely')]));
  const apartPairs = await page.evaluate(() => { const R = _mem.wsRaw, k = w => R.up[R.ids.get(w)]; return [['cat', 'cut'], ['new', 'news'], ['bad', 'bed'], ['though', 'through'], ['you', 'your'], ['us', 'you']].map(([a, b]) => [a, b, R.ids.has(a) && R.ids.has(b) && k(a) !== k(b)]); });
  check('X20 never one word: cat / cut, new / news, bad / bed, though / through, you / your, us / you', apartPairs.every(x => x[2]), JSON.stringify(apartPairs));
  check('X20 every laugh is a laugh (English and Chinese): 12 spellings × 6 + "#tbt lol" × 10 = 82', r.laughs.n === 82, `${r.laughs.n} ${JSON.stringify(r.laughs.top)}`);
  check('X20 no laugh is a word, a repeat or a stretched word', !r.words.some(x => /^(?:xixi|xswl|笑死|草|哈|嘻|hehe|hhh|lolol|233)/.test(x[0])) && !r.repeats.some(x => /哈|嘻|xi|he/.test(x[0])) && !r.stretched.some(x => /^hh/.test(x[0])), JSON.stringify([r.words.slice(0, 8), r.repeats, r.stretched]));
  check('X20 asdfghjkl is a keyboard smash (10), not a word', r.smash.n === 10 && !r.words.some(x => x[0] === 'asdfghjkl'), JSON.stringify(r.smash));
  check('X20 5pm, 10am, $20, google.com are not words; #tbt is one', !r.words.some(x => /^(?:5pm|10am|20|google|com)$/.test(x[0])) && has(r.words, '#tbt', 10), JSON.stringify(r.words.slice(0, 30).map(x => x[0])));
  const fam = row(r.phrases, 'see you');
  check('X20 "see you …" is one family: tmr 20 · later · soon · tonight 10', !!fam && fam[2].fam && ['tmr', 'later', 'soon', 'tonight'].every(t => fam[2].fam.some(f => f[0] === t)) && fam[1] === 50, JSON.stringify(fam));
  check('X20 good morning / Good morning!! / gm / gd mrng: one message under Sent most (29), not again under Phrases', has(r.sent, 'good morning', 29, ['gm', 'gd mrng']) && !row(r.phrases, 'good morning'), JSON.stringify([row(r.sent, 'good morning'), r.phrases.map(x => x[0])]));
  check('X20 love you / love u / luv u is one phrase (45)', has(r.phrases, 'love you', 45, ['love u', 'luv u']), JSON.stringify(row(r.phrases, 'love you')));
  check('X20 "cats are weird" keeps the chat\'s own spelling', !!row(r.phrases, 'cats are weird'), JSON.stringify(r.phrases.map(x => x[0])));
  // The card: a tap on "tomorrow" searches every spelling.
  await memOpen(page, 'numbers');
  await page.waitForSelector('#st-say .st-rank', { timeout: 30000 });
  const q = await page.getAttribute('#st-say .st-rank li:has([data-ws-apart-open="tomorrow"]) .mem-phrase', 'data-mem-search');
  check('X20 the card shows the spellings, and its search asks for all of them', /tomorrow/.test(q) && /tmrw/.test(q) && / OR /.test(q), q);
  await page.click('#st-say .st-rank li:has([data-ws-apart-open="tomorrow"]) .mem-phrase');
  await settle(page, 800);
  check('X20 that search finds the messages of every spelling (≥ 45)', (await page.evaluate(() => state.matches.length)) >= 45, String(await page.evaluate(() => state.matches.length)));
  // "Not the same word": ≠ on the tomorrow line, then "tmr" — counted on its own, and back.
  await memOpen(page, 'numbers');
  await page.waitForSelector('#st-say [data-ws-apart-open="tomorrow"]', { timeout: 30000 });
  await page.click('#st-say [data-ws-apart-open="tomorrow"]');
  await page.click('#st-say .st-apart [data-ws-apart="tmr"]');
  await page.waitForFunction(() => { const r = wordStatsReady(); return r && r.all.words.some(x => x[0] === 'tmr'); }, null, { timeout: 30000 });
  const split = await page.evaluate(() => { const w = wordStatsReady().all.words; return { tm: w.find(x => x[0] === 'tomorrow'), tmr: w.find(x => x[0] === 'tmr'), corr: Object.keys(corrStore(false).apart) }; });
  check('X20 "not the same word": tmr is counted on its own (20), tomorrow 25, kept as a correction', split.tm && split.tm[1] === 25 && split.tmr && split.tmr[1] === 20 && split.corr.includes('tmr'), JSON.stringify(split));
  await page.evaluate(() => changeCorrections(c => { delete c.apart.tmr; }));
  await page.evaluate(() => wordStats());
  const back = await page.evaluate(() => wordStatsReady().all.words.find(x => x[0] === 'tomorrow'));
  check('X20 and undone, tmr is "tomorrow" again (45)', back && back[1] === 45, JSON.stringify(back));
  // ✕ on the family hides it.
  await page.evaluate(() => changeCorrections(c => { c.words['see you'] = Date.now(); }));
  check('X20 ✕ on "see you …" takes the family away', !(await page.evaluate(() => wordStatsReady().all.phrases.some(x => x[0] === 'see you'))));
  check('X20 no page error', v.errors.length === 0, v.errors.join(' | '));
  await v.browser.close();
}

/* ---------------------------------------------------------------- X21 */
console.log('\nX21  Chinese and English, with extra care');
{
  const C = [
    ['没事没事', 8], ['没事啦', 6], ['么么哒', 8], ['唔该晒', 6], ['冇问题', 5], ['没问题', 5], ['dbq', 4], ['对不起', 4],
    ['阿胖到了吗', 6], ['阿胖在哪', 6], ['问阿胖', 6],
    ['555', 6], ['呜呜呜呜', 6], ['huhu', 4], ['哈哈哈哈', 6], ['ｈａｈａ', 4], ['噗', 4], ['嘿嘿', 6],
    ['ｏｋ好的', 6], ['我今天很busy啦', 8], ['好busy', 6], ['我们 makan 先', 10], ['我们makan先', 2],
    ['666', 4], ['66666', 4], ['yyds', 6],
    ['walau eh', 6], ['wah lau so late', 6], ['tapau for me', 5], ['dabao pls', 5], ['gtg', 6], ['got to go', 4],
    ['謝謝你', 5], ['谢谢你', 5], ['明天3点见', 6], ['给我50块', 6],
  ];
  const lines = [];
  let k = 0;
  for (const [tx, n] of C) for (let i = 0; i < n; i++, k++) lines.push(L(new Date(2024, 0, 1 + (k % 300), 8 + (k % 12), k % 60), k % 2 ? 'Ana' : 'Ben', tx));
  const v = await openChat(lines);
  const page = v.page;
  const r = (await engine(page)).all;
  const row = (list, w) => list.find(x => x[0] === w);
  const vars = x => (x && x[2] && x[2].vars ? x[2].vars.map(v => v[0]) : []);
  const has = (list, w, n, vs = []) => { const x = row(list, w); return !!x && (n === undefined || x[1] === n) && vs.every(s => vars(x).includes(s)); };
  check('X21 没事 (cut 没 | 事 by the dictionary) is one word, in 14 messages; "没事 没事" a repeat', has(r.words, '没事', 14) && !!row(r.repeats, '没事 没事'), JSON.stringify([row(r.words, '没事'), r.repeats]));
  check('X21 么么哒 and 唔该晒 are words, not lost as single characters', has(r.words, '么么哒', 8) && has(r.words, '唔该晒', 6), JSON.stringify(r.words.map(x => x[0])));
  check('X21 the chat\'s own word 阿胖 (no dictionary has it) is a word (18), not a phrase', has(r.words, '阿胖', 18) && !row(r.phrases, '阿胖'), JSON.stringify([row(r.words, '阿胖'), r.phrases.map(x => x[0])]));
  check('X21 冇问题 is 没问题 (10); dbq is 对不起 (8); 謝謝 is 谢谢 (10)', has(r.words, '没问题', 10, ['冇问题']) && has(r.words, '对不起', 8, ['dbq']) && has(r.words, '谢谢', 10, ['謝謝']), JSON.stringify([row(r.words, '没问题'), row(r.words, '对不起'), row(r.words, '谢谢')]));
  check('X21 laughs: 哈哈 6, ｈａｈａ 4, 噗 4, 嘿嘿 6 = 20; 555, 呜呜 and huhu are crying, not laughs', r.laughs.n === 20 && !r.laughs.top.some(x => /555|呜|huhu/.test(x[0])), `${r.laughs.n} ${JSON.stringify(r.laughs.top)}`);
  // 2026-12-14 (Lai, Q4): only grammar words leave What you say most, so ok is listed now
  check('X21 full-width ｏｋ is ok (6, listed: not grammar); "busy" is found inside Chinese (14)', !r.words.some(x => /ｏｋ/.test(x[0])) && has(r.words, 'ok', 6) && has(r.words, 'busy', 14), JSON.stringify(r.words.slice(0, 12)));
  check('X21 666 and 66666 are one word, 666 (8), and never "stretched"', has(r.words, '666', 8) && !r.stretched.some(x => /6/.test(x[0])), JSON.stringify([row(r.words, '666'), r.stretched]));
  check('X21 yyds is a word; 3点 and 50块 are not', has(r.words, 'yyds', 6) && !r.words.some(x => /^(?:3|50|点|块)$/.test(x[0])), JSON.stringify(r.words.map(x => x[0])));
  check('X21 Manglish: walau / wah lau one word (12), tapau / dabao one (10); gtg is "got to go" (10)', has(r.words, 'walau', 12, ['wah lau']) && has(r.words, 'tapau', 10, ['dabao']) && has(r.sent, 'got to go', 10, ['gtg']), JSON.stringify([row(r.words, 'walau'), row(r.words, 'tapau'), row(r.sent, 'got to go')]));
  const mixed = row(r.sent, '我们 makan 先');
  check('X21 a line in both languages reads "我们 makan 先" (12: with and without the spaces), "我今天很 busy" too', !!mixed && mixed[1] === 12 && !!row(r.phrases, '我今天很 busy'), JSON.stringify([r.sent.map(x => [x[0], x[1]]), r.phrases.map(x => [x[0], x[1]])]));
  check('X21 its search asks for the words, wherever the spaces were', mixed && mixed[2].q === '我们 makan 先', JSON.stringify(mixed && mixed[2]));
  await memOpen(page, 'numbers');
  await page.waitForSelector('#st-say .st-rank', { timeout: 30000 });
  await page.evaluate(() => document.querySelector('[data-st-tab="sent"]').click());
  await page.click('#st-say .st-rank .mem-phrase[data-mem-search="我们 makan 先"]');
  await settle(page, 800);
  const found = await page.evaluate(() => state.matches.length);
  check('X21 a tap on it finds all 12 messages', found === 12, String(found));
  check('X21 no page error', v.errors.length === 0, v.errors.join(' | '));
  await v.browser.close();
}

/* ---------------------------------------------------------------- X22 */
console.log('\nX22  the word model: words, phrases and grammar learnt from the chat');
{
  // A seeded random sentence frame: who × how × does × what, 4⁴ = 256 ways,
  // each said ~6 times — the shape of grammar, never a phrase. Around it,
  // the set things two people say, and the names they call each other.
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const SUBJ = ['我', '你', '她', '阿胖'], ADV = ['也', '就', '还', '都'], VERB = ['想', '去', '买', '吃'], NOUN = ['火锅', '奶茶', '电影', '寿司'];
  const texts = [];
  for (let i = 0; i < 1500; i++) texts.push(pick(SUBJ) + pick(ADV) + pick(VERB) + pick(NOUN));
  const SET = [['事情太多了', 40], ['我也是', 40], ['晚安胖胖', 40], ['胖胖在吗', 20], ['阿胖到了吗', 20], ['加班了', 30], ['今天又加班', 20],
    ['TT', 10], ['QAQ', 8], ['呜呜呜', 10], ['555', 6]];
  // Half of each set expression inside a longer message (a whole message is
  // listed under "sent again and again", not Phrases).
  const LEAD = ['唉，', '好吧，', '真的，', '嗯嗯，', '哎呀，'];
  for (const [tx, n] of SET) for (let i = 0; i < n; i++) texts.push(i % 2 && n >= 40 ? pick(LEAD) + tx : tx);
  for (let i = texts.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [texts[i], texts[j]] = [texts[j], texts[i]]; }
  const lines = texts.map((tx, k) => L(new Date(2023, 0, 1 + Math.floor(k * 700 / texts.length), 8 + (k % 13), k % 60), k % 2 ? 'Ana' : 'Ben', tx));
  const v = await openChat(lines);
  const page = v.page;
  const r = (await engine(page)).all;
  const raw = await page.evaluate(() => { const x = _mem.wsRaw; return { learnt: x.learnt.map(y => y[0]), little: [...x.learntLittle.keys()].filter(i => x.learntLittle[i]).map(i => x.words[i]) }; });
  const W = r.words.map(x => x[0]), P = r.phrases.map(x => x[0]);
  check('X22 阿胖 (no dictionary has it) is learnt and is a word', raw.learnt.includes('阿胖') && W.includes('阿胖'), JSON.stringify([raw.learnt.slice(0, 12), W.slice(0, 12)]));
  check('X22 胖胖 and 阿胖 are never grammar ("little words")', !raw.little.includes('胖胖') && !raw.little.includes('阿胖'), JSON.stringify(raw.little));
  check('X22 set expressions are phrases: 事情太多了 (40), 我也是 (40), 晚安胖胖 (40)',
    ['事情太多了', '我也是', '晚安胖胖'].every(k => r.phrases.some(x => x[0] === k && x[1] === 40)), JSON.stringify(r.phrases.map(x => [x[0], x[1]])));
  const frame = new RegExp(`^(${SUBJ.join('|')})(${ADV.join('|')})?(${VERB.join('|')})(${NOUN.join('|')})?`);
  check('X22 the sentence frame (阿胖还买奶茶…) gives no phrase', !P.some(p => frame.test(p) && p !== '我也是'), JSON.stringify(P));
  check('X22 …and no learnt word (你也说-like pieces are words in a row)', !raw.learnt.some(w => /^(我|你|她)(也|就|还|都)/.test(w) || /^(也|就|还|都)(想|去|买|吃)/.test(w)), JSON.stringify(raw.learnt));
  check('X22 加班了 is 加班 (50), not a phrase', !P.includes('加班了') && r.words.some(x => x[0] === '加班' && x[1] === 50), JSON.stringify([P, r.words.find(x => x[0] === '加班')]));
  check('X22 TT / QAQ / 呜呜呜 / 555 are crying (34), never words', r.cries.n === 34 && !W.some(w => /^(tt|qaq|555|呜+)$/i.test(w)), JSON.stringify([r.cries, W.slice(0, 20)]));
  check('X22 the chat\'s phrase list shows nothing said fewer than 3 times', r.phrases.every(x => x[1] >= 3), JSON.stringify(r.phrases));
  check('X22 no page error', v.errors.length === 0, v.errors.join(' | '));
  await v.browser.close();
}

/* ---------------------------------------------------------------- X23 */
console.log('\nX23  motion, and the year in the app\'s own colours');
{
  // Two people, all of 2024 (a chat of one year: no per-year word list),
  // words with a clear order, so the year has a quiz.
  const V = [['coffee', 9], ['train', 7], ['movie', 5], ['dinner', 4], ['beach', 3], ['music', 2]];
  const bag = V.flatMap(([w, n]) => Array(n).fill(w));
  const lines = [];
  for (let d = 0; d < 366; d++) for (let k = 0; k < 4; k++) {
    const t0 = new Date(2024, 0, 1 + d, 9 + k * 3, (d * 7 + k) % 60);
    lines.push(L(t0, k % 2 ? 'Ana' : 'Ben', `${bag[(d * 4 + k) % bag.length]} again today`));
  }
  const v = await openChat(lines, { clock: new Date(2025, 0, 10, 10) });
  const page = v.page;
  await page.evaluate(() => { settings.skin = 'pig'; settings.accent = 'sakura'; applySettings(settings); });
  await memOpen(page, 'story');
  await page.evaluate(async () => { await memWords(); await wordStats(); });
  const calm = await page.evaluate(() => document.documentElement.dataset.motion);
  check('X23 an automated browser gets the page at rest (data-motion="off")', calm === 'off', calm);
  // Motion off: nothing animates, numbers are final at once.
  const off = await page.evaluate(() => {
    yrOpen(2024); yrShow(1);
    const n = document.querySelector('#yr-card [data-mo-n]');
    const r = { n: n && n.textContent, want: n && Number(n.dataset.moN).toLocaleString(), anims: document.getAnimations().filter(a => { const el = a.effect && a.effect.target; return el && el.closest && el.closest('.yr-view'); }).length, ghosts: document.querySelectorAll('.mo-ghost').length };
    yrClose(true);
    return r;
  });
  check('X23 motion off: the count is final at once, no ghost, nothing in the year animating', off.n && off.n === off.want && off.ghosts === 0 && off.anims === 0, JSON.stringify(off));
  // Motion on.
  await page.evaluate(() => { document.documentElement.dataset.motion = 'on'; });
  const on = await page.evaluate(async () => {
    yrOpen(2024);
    const kinds = _yr.kinds.slice();
    yrShow(1);
    const ghost = document.querySelectorAll('.yr-view .mo-ghost').length;
    const draw = document.getAnimations().some(a => a.animationName === 'yr-draw'), bubble = !!document.querySelector('#yr-card .yr-bubble [data-mo-n]');
    const n = document.querySelector('#yr-card [data-mo-n]');
    const early = n.textContent, want = Number(n.dataset.moN).toLocaleString(), label = n.getAttribute('aria-label');
    await new Promise(r => setTimeout(r, 1700));
    return { kinds, ghost, draw, bubble, early, want, label, late: n.textContent, ghostLater: document.querySelectorAll('.mo-ghost').length, doodle: !!_yr.el.style.getPropertyValue('--yr-doodle'), pet: !!document.querySelector('#yr-card .yr-pet') };
  });
  check('X23 leaving a card leaves a ghost, and it is gone a moment later', on.ghost === 1 && on.ghostLater === 0, JSON.stringify(on));
  check('X23 the corner doodle draws itself in, the count arrives as a sent message', on.draw && on.bubble, JSON.stringify(on));
  check('X23 the count rises to its number (and says the number to a screen reader from the start)', on.early !== on.want && on.late === on.want && on.label === on.want, JSON.stringify([on.early, on.late, on.want, on.label]));
  // The year wears the theme, not colours of its own (Lai: "no neon
  // background, keep the whole thing coherent"): the background of
  // Memories, cards in the theme's surfaces, text readable on every card in
  // a light and a dark theme, one doodle per card.
  const look = await page.evaluate(async () => {
    const rgb = c => { const m = c.match(/[\d.]+/g).map(Number); return c.startsWith('color(') ? m.slice(0, 3).map(v => v * 255) : m.slice(0, 3); };
    const lum = c => { const v = rgb(c).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const out = { same: [], worst: 99, motifs: 0, where: '' };
    for (const th of ['light', 'dark']) {
      settings.theme = th; applySettings(settings);
      out.same.push(getComputedStyle(_yr.el).backgroundColor === getComputedStyle(document.getElementById('analytics')).backgroundColor);
      for (let i = 0; i < _yr.cards.length; i++) {
        yrShow(i);
        const card = document.getElementById('yr-card'), bg = getComputedStyle(card).backgroundColor;
        out.motifs += card.querySelectorAll(':scope > .yr-motif').length;
        for (const el of card.querySelectorAll('.yr-h, .yr-eye, .yr-sub, .yr-big, .yr-poster dt')) {
          if (el.closest('.yr-bubble')) continue;
          const r = ratio(getComputedStyle(el).color, bg);
          if (r < out.worst) { out.worst = r; out.where = `${th} ${_yr.kinds[i]} .${el.className}`; }
        }
      }
    }
    settings.theme = 'light'; applySettings(settings);
    return out;
  });
  check('X23 the year sits on the theme\'s own background (light and dark), no colours of its own', look.same.every(Boolean), JSON.stringify(look.same));
  check('X23 every card\'s text reads at 4.5 : 1 or more on its card, light and dark', look.worst >= 4.5, `${look.worst.toFixed(2)} at ${look.where}`);
  check('X23 one doodle in a corner of every card', look.motifs === on.kinds.length * 2, `${look.motifs} / ${on.kinds.length * 2}`);
  check('X23 the pig and the chat\'s doodles come along when a skin is chosen', on.doodle && await page.evaluate(() => { yrShow(0); return !!document.querySelector('#yr-card .yr-pet'); }), JSON.stringify(on));
  // The quiz: answered, then remembered when the card comes back.
  const qi = on.kinds.indexOf('quiz');
  check('X23 the year has a quiz (four of its own words)', qi >= 0, on.kinds.join(','));
  if (qi >= 0) {
    await page.evaluate(qi => yrShow(qi), qi);
    await page.click('#yr-card .yr-opt[data-yr-quiz="0"]');
    const q = await page.evaluate(qi => {
      const a = { top: wordStatsReady().all.words[0][0], answered: document.querySelector('#yr-card').classList.contains('answered') || !!document.querySelector('#yr-card .answered'), wrong: !!document.querySelector('#yr-card .yr-opt.wrong'), right: (document.querySelector('#yr-card .yr-opt.right') || {}).textContent };
      yrShow(0); yrShow(qi);
      a.kept = !!document.querySelector('#yr-card .yr-opt.right') && !!document.querySelector('#yr-card .yr-opt.wrong');
      return a;
    }, qi);
    check('X23 a wrong guess shows the right word — the one said most that year (one-year chat: the chat\'s top word) — and it is kept when the card comes back', q.answered && q.wrong && q.right === q.top && q.kept, JSON.stringify(q));
  }
  // Save picture: a 1080 × 1350 PNG, made here, saved here.
  const png = await page.evaluate(async () => {
    const was = window.saveBlobAs;
    let got = null;
    window.saveBlobAs = async (blob, name) => { got = { type: blob.type, size: blob.size, name, wh: await createImageBitmap(blob).then(b => [b.width, b.height]) }; };
    try { await yrSavePicture(); } finally { window.saveBlobAs = was; }
    return got;
  });
  check('X23 Save picture gives a 1080 × 1350 PNG named for the year', png && png.type === 'image/png' && png.wh[0] === 1080 && png.wh[1] === 1350 && /2024/.test(png.name) && png.size > 5000, JSON.stringify(png));
  await page.evaluate(() => yrClose(true));
  // The theme reveal: the look changes, the circle finishes, nothing is left behind.
  const th = await page.evaluate(async () => {
    closeAnalytics();
    openSettings();
    const tile = document.querySelector('#wp-grid .theme-tile[data-theme="dark"]');
    if (!tile) return { none: true };
    const r = tile.getBoundingClientRect();
    tile.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.x + 5, clientY: r.y + 5 }));
    const during = document.documentElement.classList.contains('mo-theme');
    await new Promise(r => setTimeout(r, 1200));
    return { during, theme: settings.theme, after: document.documentElement.classList.contains('mo-theme'), dark: document.body.className };
  });
  check('X23 a theme tile grows the new look as a circle, then the setting is the new one and nothing is left', th.during && th.theme === 'dark' && th.after === false, JSON.stringify(th));
  check('X23 no page error', v.errors.length === 0, v.errors.join(' | '));
  await v.browser.close();
}

/* ---------------------------------------------------------------- X24 */
console.log('\nX24  what the 2026-12-15 walk found on the pages (counts of one, Chinese wording, moments, People)');
{
  // Every text a reader can meet on the Memories pages and in every Year in review card.
  const allText = page => page.evaluate(async () => {
    const out = [];
    const pages = (() => { openAnalytics('today'); return [...document.querySelectorAll('#mem-nav [data-mem-page]')].map(b => b.dataset.memPage); })();
    for (const p of pages) {
      openAnalytics(p);
      for (let i = 0; i < 400 && (document.getElementById('an-body').dataset.page !== p || document.getElementById('mem-progress')); i++) await new Promise(r => setTimeout(r, 25));
      if (p === 'numbers') await wordStats();
      await new Promise(r => setTimeout(r, 120));
      out.push(document.getElementById('an-body').innerText);
    }
    for (const y of memReviewYears()) {
      yrOpen(y);
      if (!_yr.el) continue;
      for (let i = 0; i < _yr.cards.length; i++) { yrShow(i); out.push(document.getElementById('yr-card').innerText); }
      yrClose(true);
    }
    closeAnalytics();
    return out.join('\n');
  });
  const ONE = /(?:^|[^\d,.])1 (?:messages|photos|days|calls|times)\b|\bon 1 days\b|used 1 times/;
  // a. One message: no "1 messages", "on 1 days", "1 photos" anywhere.
  {
    const v = await openChat([L(at(2026, 3, 1), 'Ana', 'hello there')]);
    const txt = await allText(v.page);
    const m = txt.match(ONE);
    check('X24 one message: a count of one is never plural ("1 messages", "on 1 days")', !m, m ? txt.slice(Math.max(0, m.index - 60), m.index + 40) : '');
    await v.browser.close();
  }
  // b. One photo in a year, one emoji used once, a person who wrote once.
  {
    const media = ['00000001-PHOTO-2025-06-07-09-00-00.jpg'];
    const lines = [];
    for (let k = 0; k < 30; k++) lines.push(L(at(2025, 6, 7 + (k % 3), 9 + (k % 8), k), k % 2 ? 'Ana' : 'Ben', ['see you at the park', 'bring the blue blanket', 'the picnic was lovely', 'thanks for coming'][k % 4]));
    lines.push(L(at(2025, 6, 8, 18), 'Ana', `‎<attached: ${media[0]}>`));
    lines.push(L(at(2025, 6, 9, 21), 'Ben', 'good night 🌙'));
    lines.push(L(at(2025, 6, 9, 22), 'Cy', 'hi all'));
    const v = await openChat(lines, { media });
    const txt = await allText(v.page);
    const m = txt.match(ONE);
    check('X24 one photo, one emoji, one message from a person: said in the singular', !m, m ? txt.slice(Math.max(0, m.index - 60), m.index + 40) : '');
    const yearSub = await v.page.evaluate(async () => { openAnalytics('story'); await new Promise(r => setTimeout(r, 300)); const e = document.querySelector('.mem-year-head .mem-dim'); const s = e ? e.innerText : ''; closeAnalytics(); return s; });
    check('X24 the Story year line says "1 photo"', /\b1 photo\b/.test(yearSub) && !/\b1 photos\b/.test(yearSub), yearSub);
    await v.browser.close();
  }
  // c. A chapter with no day of talk says no rate ("about 0.0 messages"), a rate of one is singular.
  {
    const v = await openChat(Array.from({ length: 60 }, (_, k) => L(at(2025, 1 + Math.floor(k / 20), 1 + (k % 20), 10), k % 2 ? 'Ana' : 'Ben', 'how was your day')));
    const r = await v.page.evaluate(() => {
      const was = window.memChapters;
      const base = { from: memModel().d0, to: memModel().d0 + 20, words: [], firstDay: -1, gap: 77, rhythm: 'quiet' };
      window.memChapters = () => [Object.assign({}, base, { perDay: 0 }), Object.assign({}, base, { perDay: 1.2 }), Object.assign({}, base, { perDay: 6 })];
      let h = '';
      try { h = memChaptersHTML(); } finally { window.memChapters = was; }
      const d = document.createElement('div'); d.innerHTML = h;
      return [...d.querySelectorAll('.mem-chap')].map(li => li.innerText.replace(/\s+/g, ' '));
    });
    check('X24 a silent chapter shows no "0.0 messages"; a rate of one reads "1 message"', r.length === 3 && !/0\.0/.test(r[0]) && /\b1 message on\b/.test(r[1]) && /\b6 messages on\b/.test(r[2]), JSON.stringify(r));
    await v.browser.close();
  }
  // d. Chinese: the month card's eyebrow and the hour read as Chinese is spoken.
  {
    const lines = [];
    for (let k = 0; k < 120; k++) lines.push(L(at(2024, 1 + (k % 6), 1 + (k % 27), k % 5 ? 20 : 9, k % 59), k % 2 ? '美玲' : '小明', ['今天好累啊', '晚上吃什么', '明天见啦', '我到家了'][k % 4]));
    const v = await openChat(lines);
    const r = await v.page.evaluate(() => {
      closeAnalytics(); setLanguage('zh');
      yrOpen(2024);
      const out = [];
      for (let i = 0; i < _yr.cards.length; i++) { yrShow(i); out.push(document.getElementById('yr-card').innerText.replace(/\s+/g, ' ')); }
      yrClose(true);
      const hours = Array.from({ length: 24 }, (_, h) => _yrHour(h));
      setLanguage('en');
      const en = [0, 8, 12, 20].map(h => _yrHour(h));
      return { cards: out.join(' | '), hours, en };
    });
    check('X24 中文: no "一月一月"; the busiest hour reads 晚上8点', !/一月一月/.test(r.cards) && /晚上8点是你们的时间/.test(r.cards), r.cards.slice(0, 400));
    check('X24 中文 hours read 凌晨 / 早上 / 上午 / 中午 / 下午 / 晚上 … 点, English as before', r.hours.every(h => /^(凌晨|早上|上午|中午|下午|晚上)\d{1,2}点$/.test(h)) && r.hours[0] === '凌晨12点' && r.hours[13] === '下午1点' && r.en.join(',') === '12 AM,8 AM,12 PM,8 PM', JSON.stringify(r.hours) + ' ' + JSON.stringify(r.en));
    await v.browser.close();
  }
  // e. A month whose longest line is a bare link: the link is never its moment.
  {
    const lines = [];
    for (let d = 1; d <= 28; d++) for (let k = 0; k < (d === 14 ? 12 : 3); k++) lines.push(L(at(2024, 3, d, 10 + k), k % 2 ? 'Ana' : 'Ben', k === 0 ? 'https://example.com/a/very/long/link/that/nobody/remembers/335' : ['we should go hiking again soon', 'the cafe near the river was nice', 'did you feed the cat this morning'][k % 3]));
    const v = await openChat(lines);
    const r = await v.page.evaluate(async () => {
      const m = memModel();
      const link = state.messages.findIndex(x => /^https?:/.test(x.text || ''));
      openAnalytics('story');
      await new Promise(r => setTimeout(r, 300));
      const story = document.getElementById('an-body').innerText;
      closeAnalytics();
      const pools = m.years.flatMap(y => y.months).flatMap(mon => mon.quotePool.concat(mon.quoteIdx >= 0 ? [mon.quoteIdx] : []));
      return { quotable: m.quotable(link), inPool: pools.some(i => /^https?:/.test(state.messages[i].text || '')), linkOnStory: /example\.com/.test(story) };
    });
    check('X24 a bare link is never a month\'s moment (Story)', r.quotable === false && !r.inPool && !r.linkOnStory, JSON.stringify(r));
    await v.browser.close();
  }
  // f. People: a first message that is a photo reads "📷 Photo", not its file name; a person's
  //    chips never list a word beside its own phrase; the lunar festival fits its calendar cell.
  {
    const media = ['00000001-PHOTO-2024-09-01-09-00-00.jpg'];
    const lines = [L(at(2024, 9, 1, 9), 'Cy', `‎<attached: ${media[0]}>`)];
    for (let k = 0; k < 240; k++) {
      const who = ['Ana', 'Ben', 'Cy'][k % 3];
      const say = who === 'Ana' ? ['good morning everyone', 'good morning!', 'good morning, coffee?', 'lunch at noon?'][k % 4] : who === 'Ben' ? ['check this out', 'check this one', 'the train is late again', 'ok see you'][k % 4] : ['中秋快乐', '月饼好吃', 'see you all tonight', 'running late'][k % 4];
      lines.push(L(at(2024, 9, 1 + (k % 28), 10 + (k % 10), k % 59), who, say));
    }
    const v = await openChat(lines, { media, viewport: { width: 1280, height: 800 } });
    const r = await v.page.evaluate(async () => {
      openAnalytics('people');
      for (let i = 0; i < 200 && (!memWordsReady() || document.getElementById('an-body').dataset.page !== 'people'); i++) await new Promise(r => setTimeout(r, 50));
      openAnalytics('people');
      await new Promise(r => setTimeout(r, 200));
      const firsts = [...document.querySelectorAll('.mem-person-first')].map(e => e.innerText.replace(/\s+/g, ' '));
      const chips = [...document.querySelectorAll('.mem-person')].map(c => [...c.querySelectorAll('.mem-chip')].map(b => b.innerText.trim()));
      const inside = (a, b) => a !== b && (' ' + b.toLowerCase() + ' ').includes(' ' + a.toLowerCase() + ' ');
      const dup = chips.flatMap(cs => cs.filter(a => !/\s/.test(a) && cs.some(b => inside(a, b))));
      // Days, September 2024: the Mid-Autumn Festival (17 Sep) in its cell.
      _mem.peekDay = _memDayNo(2024, 8, 17);
      openAnalytics('days');
      await new Promise(r => setTimeout(r, 300));
      const f = [...document.querySelectorAll('.mem-mcal-f')].map(e => ({ t: e.innerText, cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 }));
      closeAnalytics();
      return { firsts, chips, dup, f };
    });
    check('X24 People: a first message that is a photo reads "📷 Photo", not a file name', r.firsts.length === 3 && r.firsts.some(x => /📷 Photo/.test(x)) && !r.firsts.some(x => /\.jpg|PHOTO-/.test(x)), JSON.stringify(r.firsts));
    check('X24 People: a word is not a chip beside its own phrase (morning · good morning)', r.dup.length === 0, JSON.stringify(r.chips));
    check('X24 Days: the festival\'s name fits its calendar cell at 1280 px (Mid-Autumn)', r.f.length >= 1 && r.f.every(x => !x.cut), JSON.stringify(r.f));
    await v.browser.close();
  }
  // g. Our words: a row says its months once ("98 times · 32 months", not again in its why).
  {
    const lines = [];
    for (let mo = 0; mo < 18; mo++) for (let k = 0; k < 12; k++) lines.push(L(at(2023, 1 + mo, 1 + k * 2, 21, k), (k + mo) % 2 ? 'Ana' : 'Ben', ['dont worry about it', 'so tired today', 'see you at the blue door', 'what is for dinner', 'running late sorry', 'call me when you land'][k % 6]));
    const v = await openChat(lines);
    const r = await v.page.evaluate(async () => {
      await memWords();
      openAnalytics('words');
      await new Promise(r => setTimeout(r, 300));
      const rows = [...document.querySelectorAll('.mem-wl-2 .mem-wrow')].map(e => ({ stat: (e.querySelector('.mem-wstat') || {}).innerText || '', why: (e.querySelector('.mem-why') || {}).innerText || '' }));
      closeAnalytics();
      return rows;
    });
    check('X24 Our words: a row states its months once', r.length > 0 && r.every(x => !(/months/.test(x.stat) && /said in \d+ months/.test(x.why))), JSON.stringify(r.slice(0, 4)));
    await v.browser.close();
  }
}

/* ---------------------------------------------------------------- X25 */
console.log('\nX25  the details a careful reader notices (2026-12-16 refine: durations, ratios, last year, ties, bars, the hour)');
{
  // Two people, 15 months (Oct 2023 – Dec 2024), three messages every evening: Ben at 20:00, Ana an hour later,
  // Ben 61 minutes after her. 2023 is only Oct – Dec in this chat; every day has the same three messages.
  const lines = [];
  for (let d = new Date(2023, 9, 1); d <= new Date(2024, 11, 31); d.setDate(d.getDate() + 1)) {
    const y = d.getFullYear(), mo = d.getMonth() + 1, dd = d.getDate();
    lines.push(L(at(y, mo, dd, 20, 0), 'Ben', 'pizza tonight?'));
    lines.push(L(at(y, mo, dd, 21, 0), 'Ana', 'extraordinarily good pizza'));
    lines.push(L(at(y, mo, dd, 22, 1), 'Ben', 'ok 咖啡 tomorrow'));
  }
  const v = await openChat(lines, { clock: new Date(2025, 0, 20, 10) });
  const page = v.page;
  // a. Durations read in the reader's language; "0 min" is never said; 59.5 minutes is never "60 min".
  const dur = await page.evaluate(() => {
    const H = 3600e3, M = 60e3, out = {};
    setLanguage('en');
    out.en = [humaniseDuration(2 * H + 5 * M), humaniseDuration(83 * H), _stHours(6 * 3600), _stHours(3599), _stHours(2 * 3600 + 7 * 60)];
    setLanguage('zh');
    out.zh = [humaniseDuration(2 * H + 5 * M), humaniseDuration(83 * H), humaniseDuration(45 * M), humaniseDuration(30e3), _stHours(6 * 3600), _stHours(3599)];
    setLanguage('en');
    return out;
  });
  check('X25 English durations as before ("2h 5m", "3d 11h"); "6 h", never "6 h 0 min" or "60 min"',
    JSON.stringify(dur.en) === JSON.stringify(['2h 5m', '3d 11h', '6 h', '1 h', '2 h 7 min']), JSON.stringify(dur.en));
  check('X25 中文 durations in Chinese (2 小时 5 分钟, 3 天 11 小时, 45 分钟, 30 秒, 6 小时)',
    JSON.stringify(dur.zh) === JSON.stringify(['2 小时 5 分钟', '3 天 11 小时', '45 分钟', '30 秒', '6 小时', '1 小时']), JSON.stringify(dur.zh));
  // b. A day 9.97 times a usual day reads "10×", never "10.0×" (and 11.4 → 11, 9.7 → 9.7).
  const times = await page.evaluate(() => {
    const d = memModel().d0 + 30;
    const chip = memBurstChip({ from: d, to: d, msgs: 70, ratio: 9.97, topics: [] }, false);
    const el = document.createElement('div'); el.innerHTML = chip;
    return { chip: el.innerText, f: typeof memTimes === 'function' ? [memTimes(9.97), memTimes(9.7), memTimes(11.4), memTimes(10)] : ['no memTimes'] };
  });
  check('X25 a ratio of 9.97 reads 10×, not 10.0× (9.7 stays 9.7; 11.4 → 11)', /\b10×/.test(times.chip) && !/10\.0/.test(times.chip) && times.f.join(',') === '10,9.7,11,10', JSON.stringify(times));
  // c. Compared with last year, when last year is only three months of this chat: per day, not +298%.
  const vs = await page.evaluate(() => {
    const out = {};
    for (const l of ['en', 'zh']) {
      setLanguage(l);
      yrOpen(2024);
      const k = _yr.kinds.indexOf('vs');
      out[l] = k >= 0 ? (yrShow(k), document.getElementById('yr-card').innerText.replace(/\s+/g, ' ')) : '(no card)';
      yrClose(true);
    }
    setLanguage('en');
    return out;
  });
  check('X25 last year was a partial year: compared per day ("about as many messages a day"), not +298 %',
    /about as many messages a day/.test(vs.en) && !/298/.test(vs.en) && /only 92 days/.test(vs.en), vs.en);
  check('X25 中文: 平均每天的消息差不多, and 2023 年只有 92 天', /平均每天的消息差不多/.test(vs.zh) && /2023 年在这个聊天里只有 92 天/.test(vs.zh) && !/298/.test(vs.zh), vs.zh);
  // d. You two: 60 vs 61 minutes is not "replied faster" — within 5 % it is even.
  const two = await page.evaluate(() => {
    yrOpen(2024);
    const k = _yr.kinds.indexOf('two');
    const rows = k >= 0 ? (yrShow(k), [...document.querySelectorAll('#yr-card .yr-facts li')].map(li => li.innerText.replace(/\s+/g, ' '))) : [];
    yrClose(true);
    return rows;
  });
  const fast = two.find(r => /Replied faster/.test(r)) || '';
  check('X25 You two: replies 1 h vs 1 h 1 min are even, not a win', /Even/.test(fast) && /1h/.test(fast), JSON.stringify(two));
  // e. The favourite hour reads the same on Numbers as in the year (8 PM / 晚上8点), not 20:00.
  const hour = await page.evaluate(async () => {
    const out = {};
    for (const l of ['en', 'zh']) {
      setLanguage(l);
      openAnalytics('numbers');
      const done = () => { const b = document.getElementById('an-body'); return b.dataset.page === 'numbers' && !document.getElementById('mem-progress') && b.querySelector('.st-facts') && (l === 'zh' ? /条消息/ : /messages/).test(b.innerText); };
      for (let i = 0; i < 400 && !done(); i++) await new Promise(r => setTimeout(r, 25));
      await new Promise(r => setTimeout(r, 150));
      out[l] = document.getElementById('an-body').innerText;
      closeAnalytics();
    }
    setLanguage('en');
    return out;
  });
  check('X25 Numbers says the favourite hour as the year does: "8 PM", "晚上8点" (not 20:00)',
    /\b8 PM\b/.test(hour.en) && /晚上8点/.test(hour.zh) && !/\b20:00\b/.test(hour.en + hour.zh), (hour.en.match(/.{0,40}\n.{0,20}favourite hour.{0,30}/) || [''])[0]);
  check('X25 中文 Numbers: no "1h 1m", and 文本（…%）with full-width brackets', !/\b\d+[hdm]\b/.test(hour.zh) && /文本（\d+%）/.test(hour.zh) && !/文本 \(/.test(hour.zh),
    (hour.zh.match(/.{0,12}\d+[hdm]\b.{0,12}/) || hour.zh.match(/文本.{0,8}/) || [''])[0]);
  // f. Most said: every bar starts where the others in its column start, whatever the word's length.
  const bars = await page.evaluate(async () => {
    await wordStats();
    openAnalytics('numbers');
    for (let i = 0; i < 200 && !document.querySelector('#st-say .st-say-body'); i++) await new Promise(r => setTimeout(r, 25));
    const cols = new Map();
    for (const li of document.querySelectorAll('#st-say .st-say-body > .st-rank > li')) {
      const b = li.querySelector('.st-bar'); if (!b) continue;
      const lr = li.getBoundingClientRect(), br = b.getBoundingClientRect();
      const key = Math.round(lr.left);
      if (!cols.has(key)) cols.set(key, []);
      cols.get(key).push({ w: li.querySelector('.mem-phrase').innerText.split('\n')[0], x: Math.round(br.left - lr.left) });
    }
    closeAnalytics();
    return [...cols.values()];
  });
  const ragged = bars.filter(c => c.length > 1 && Math.max(...c.map(r => r.x)) - Math.min(...c.map(r => r.x)) > 1);
  check('X25 Most said: the bars in a column start at one line (short and long words alike)', bars.length && bars.some(c => c.length > 1) && !ragged.length, JSON.stringify(bars));
  // g. A calendar day's name for a screen reader joins date and count with the language's
  //    own colon (中文 2024年3月5日周二：10 条消息), as the rest of the page does.
  const cal = await page.evaluate(async () => {
    const out = {};
    for (const l of ['en', 'zh']) {
      setLanguage(l);
      openAnalytics('days');
      for (let i = 0; i < 400 && !document.querySelector('#an-body rect[data-mem-peek]'); i++) await new Promise(r => setTimeout(r, 25));
      out[l] = (document.querySelector('#an-body rect[data-mem-peek]') || {}).ariaLabel || '';
      closeAnalytics();
    }
    setLanguage('en');
    return out;
  });
  check('X25 a calendar day reads "date: N messages" in English and "日期：N 条消息" in 中文 (full-width colon)',
    /\d: \d/.test(cal.en) && /日[^：:]*：\d/.test(cal.zh) && !/: /.test(cal.zh), JSON.stringify(cal));
  check('X25 no page error', v.errors.length === 0, v.errors.join(' | '));
  await v.browser.close();
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
