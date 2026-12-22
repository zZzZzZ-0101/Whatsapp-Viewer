#!/usr/bin/env node
/* ============================================================
   Memories opens without freezing (2026-12-22) — counted, not timed, so a
   slow machine gives the same answer. (Times: tests/e2e/mem-freeze.mjs and
   bench.mjs.) Chats: 25 years (67,720 messages, Chinese + English), the couple
   chat, the gold chat, the planted group.

     P1  Numbers opened again counts nothing and shows the same page
     P2  the first open cuts no message's words twice, lets the page live
         while it counts, and draws once; after a correction the old numbers
         are marked as old (aria-busy, dimmed) until the new ones are there;
         a chat opened in the middle of a count is counted on its own
     P3  Story is drawn once when the engine is ready; 📌 and ✕ show at once
     P4  Days and Story draw what is near the screen only; nothing moves when
         the rest is filled; the arrow keys, Home / End, a jump and printing
         reach every year
     P5  the engine starts while Today is read, and Today's card does not
         change when it is ready — for the cards that use its words
     P6  the counts, laughs and numbers equal a plain re-computation
     P7  switching the language keeps the page being read
     P8  what runs after a chat is read works in slices with the same result:
         the day model behind the time river, the fingerprints
     P9  what the independent review found (2026-12-22): an engine that
         fails is not started for ever; a removed participant leaves the
         counts; a hidden word leaves Today's kept card; an error while the
         day model is built is not swallowed; the river without
         requestIdleCallback; an odd backup; a kept count after a
         correction; the last chat is let go; two quick corrections; the
         reasons in the language being read

   Usage: node tests/e2e/perf.mjs     (exit 1 on any failure)
   ============================================================ */
import { openViewer, dropFiles, waitForChat, settle, makeChecker } from './harness.mjs';
import { generateLongGold, generatePrimaryGold, generateCoupleChat, generatePlantedGroupChat } from '../gen-memory-gold.mjs';

const { results, check } = makeChecker();
const { browser, page, net, errors } = await openViewer();
const open = async text => { await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(text) }]); await waitForChat(page, { timeout: 120000 }); await settle(page, 300); };
const drawn = p => page.waitForFunction(p => document.getElementById('an-body').dataset.page === p && !document.querySelector('#an-body .an-loading') && document.querySelector('#an-body > *'), p, { timeout: 60000 });
const go = async p => { await page.click(`[data-mem-page="${p}"]`); await drawn(p); };
const LONG = generateLongGold(10).text;

/* Counts calls of the page's own functions (one shared scope, so they can be wrapped). */
await page.evaluate(() => {
  window.__n = { cut: 0, story: 0, numbers: 0, longest: 0, yields: 0 }; window.__onYield = null;
  const y = yieldToUI; yieldToUI = () => { __n.yields++; if (__onYield) __onYield(); return y(); };
  const cut = _countWords; _countWords = s => { __n.cut++; return cut(s); };
  const story = memPageStory; memPageStory = () => { __n.story++; return story(); };
  const num = renderAnalytics; renderAnalytics = () => { __n.numbers++; return num(); };
  new PerformanceObserver(l => { for (const e of l.getEntries()) __n.longest = Math.max(__n.longest, e.duration); }).observe({ type: 'longtask' });
});
const zero = () => page.evaluate(() => { Object.assign(__n, { cut: 0, story: 0, numbers: 0, longest: 0, yields: 0 }); });
const counts = () => page.evaluate(() => ({ ...__n }));

console.log('\nP2  Numbers, opened at once on 25 years');
await open(LONG);
await zero();
{
  // Opened on Numbers before anything could be read ahead: "computing", a page that still answers, one drawing.
  const r = await page.evaluate(async () => {
    const seen = { frames: 0 };
    openAnalytics('numbers');
    const t0 = performance.now();
    while (performance.now() - t0 < 60000) {
      await new Promise(r => requestAnimationFrame(r));
      const b = document.getElementById('an-body');
      if (b.querySelector('.an-loading')) { if (_mem.page === 'numbers' && b.dataset.page === 'numbers') seen.frames++; } else if (b.querySelector('.st-facts')) break;
    }
    seen.texts = state.messages.filter(m => m.text).length;
    return seen;
  });
  await settle(page, 500);
  const c = await counts();
  check('P2 no message\'s words are cut twice', c.cut <= r.texts, `${c.cut} cuts for ${r.texts} texts`);
  check('P2 "computing" is on the screen and the count gives way to the reader again and again', r.frames >= 1 && c.yields >= 10, `${r.frames} frames, gave way ${c.yields} times`);
  check('P2 drawn once', c.numbers === 1, `drawn ${c.numbers} times`);
}

console.log('\nP1  Numbers again');
await page.evaluate(() => memWords()); await settle(page, 500);
await go('today'); await go('numbers'); await settle(page, 300);
{
  const html = () => page.evaluate(() => document.getElementById('an-body').textContent);
  const a = await html();
  await go('today'); await zero(); await go('numbers'); await settle(page, 200);
  const c = await counts(), b = await html();
  check('P1 opened again: no word is cut, nothing counted', c.cut === 0, `${c.cut} cuts`);
  check('P1 opened again: the same page', a === b && a.length > 500, `${a.length} / ${b.length}`);
}

console.log('\nP3  Story');
// As it is after the engine warmed up behind Today: its result is there, nobody asked for the words yet.
await go('today'); await page.evaluate(() => { _mem.words = null; _mem.wordsGen = -1; }); await zero(); await go('story'); await settle(page, 1200);
{
  const c = await counts();
  check('P3 drawn once when the engine is ready', c.story === 1, `drawn ${c.story} times`);
  check('P3 drawn with the engine\'s words', (await page.locator('#an-body .mem-month-w').count()) > 50);
  const pin = await page.evaluate(async () => {
    const q = () => document.querySelector('#an-body [data-mem-pin]');
    const idx = q().dataset.memPinIdx;
    q().click(); await new Promise(r => setTimeout(r, 60));
    const on = q().getAttribute('aria-pressed') === 'true' && q().dataset.memPinIdx === idx;
    q().click(); await new Promise(r => setTimeout(r, 60));
    const off = q().getAttribute('aria-pressed') === 'false';
    const card = document.querySelector('#an-body .mem-month-q'), x = card.querySelector('[data-mem-hide-idx]').dataset.memHideIdx;
    card.querySelector('[data-mem-hide-idx]').click();
    for (let k = 0; k < 60 && document.querySelector(`#an-body [data-mem-hide-idx="${x}"]`); k++) await new Promise(r => setTimeout(r, 50));
    return { on, off, gone: !document.querySelector(`#an-body [data-mem-hide-idx="${x}"]`) };
  });
  check('P3 📌 on, 📌 off and ✕ show at once', pin.on && pin.off && pin.gone, JSON.stringify(pin));
}

console.log('\nP4  Days and Story: what is near the screen');
const places = sel => page.evaluate(sel => [...document.querySelectorAll('#an-body ' + sel)].map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.top * 10 + document.getElementById('an-body').scrollTop * 10), Math.round(r.height * 10)].join(); }).join(' '), sel);
await page.evaluate(() => memCore().then(() => {}));      // P3 ended with a hidden line: the engine reads again, and redraws Story when done
for (const [p, sel, max] of [['days', '.mem-cal-y', 6000], ['story', '.mem-month', 8000]]) {
  await go('today'); await go(p); await settle(page, 600);
  const n = await page.evaluate(() => document.querySelectorAll('#an-body *').length);
  check(`P4 ${p}: 25 years open with fewer than ${max} elements`, n < max, `${n}`);
  const blank = await page.evaluate(() => { const b = document.getElementById('an-body').getBoundingClientRect(); return [...document.querySelectorAll('#an-body [data-mem-fill]')].filter(e => { const r = e.getBoundingClientRect(); return r.bottom > b.top && r.top < b.bottom; }).length; });
  check(`P4 ${p}: nothing on the screen is empty`, blank === 0, `${blank} empty`);
  const before = await places(sel);
  const steps = await page.evaluate(async () => {
    const b = document.getElementById('an-body'); let empty = 0;
    for (let y = 0; y < b.scrollHeight; y += b.clientHeight * 0.7) {
      b.scrollTop = y; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30))));
      const box = b.getBoundingClientRect();
      empty += [...b.querySelectorAll('[data-mem-fill]')].filter(e => { const r = e.getBoundingClientRect(); return r.bottom > box.top && r.top < box.bottom; }).length;
    }
    return { empty, left: b.querySelectorAll('[data-mem-fill]').length };
  });
  check(`P4 ${p}: scrolled to the end, every part was drawn when it came`, steps.empty === 0 && steps.left === 0, JSON.stringify(steps));
  check(`P4 ${p}: filling moved nothing`, before === await places(sel) && before.length > 100);
}
{
  await go('today'); await page.evaluate(() => { _mem.scroll = {}; _mem.peekDay = null; }); await go('days'); await settle(page, 400);
  const keys = await page.evaluate(async () => {
    const out = {}, model = memModel(), fire = k => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    const at = () => (document.activeElement.tagName === 'rect' ? +document.activeElement.dataset.memPeek : null);
    out.stops = document.querySelectorAll('#an-body rect[tabindex="0"]').length;
    document.querySelector('#an-body rect[tabindex="0"]').focus(); out.last = at() === memTalkedDay(model, model.d1 + 1, -1);
    fire('Home'); out.first = at() === memTalkedDay(model, model.d0 - 1, 1);
    fire('ArrowRight'); out.next = at() === memTalkedDay(model, memTalkedDay(model, model.d0 - 1, 1), 1);
    fire('End'); out.end = at() === memTalkedDay(model, model.d1 + 1, -1);
    // A day in the middle, from outside the grid.
    const mid = memTalkedDay(model, model.d0 + (model.D >> 1), 1);
    memPeek(mid); const r = document.querySelectorAll('#an-body rect.mem-csel');
    out.mid = r.length === 1 && +r[0].dataset.memPeek === mid && document.querySelectorAll('#an-body rect[tabindex="0"]').length === 1;
    window.dispatchEvent(new Event('beforeprint'));
    out.print = document.querySelectorAll('#an-body [data-mem-fill]').length === 0 && document.querySelectorAll('#an-body rect[data-mem-peek]').length > 5000;
    return out;
  });
  check('P4 one tab stop; Home, →, End and a jump reach years not drawn yet; printing draws all', keys.stops === 1 && keys.last && keys.first && keys.next && keys.end && keys.mid && keys.print, JSON.stringify(keys));
}

console.log('\nP2  numbers after a correction and in a new chat');
{
  await go('numbers');
  const r = await page.evaluate(async () => {
    const totalOf = () => _num.d && Object.values(_num.d.senders).reduce((a, b) => a + b, 0);
    const body = document.getElementById('an-body'), num = () => (body.querySelector('.st-facts .an-stat-num') || {}).textContent;
    const until = async f => { for (let k = 0; k < 800 && !f(); k++) await new Promise(r => setTimeout(r, 25)); };
    const a = totalOf(), was = num(), day = memModel().d0;
    // Whenever the count gives way (the page may be painted): the old numbers only while the page is marked as busy.
    let old = 0, busy = 0; const gen0 = dataGen();
    __onYield = () => { if (_num.job && _num.gen === dataGen() && _num.gen !== gen0 && num() === was) { if (body.getAttribute('aria-busy') === 'true') busy++; else old++; } };
    await changeCorrections(c => { c.periods.push({ id: 'p1', from: _memIso(day), to: _memIso(day + 400) }); });
    await until(() => num() !== was && _num.d && _num.gen === dataGen()); __onYield = null;
    const b = totalOf(), said = memModel().total, clear = !body.hasAttribute('aria-busy');
    await changeCorrections(c => { c.periods.length = 0; });
    await until(() => num() === was && _num.d && _num.gen === dataGen());
    return { a, b, said, old, busy, clear, back: totalOf() };
  }).catch(e => ({ error: String(e).slice(0, 200) }));
  check('P2 old numbers are marked as old until the new ones are drawn', r.old === 0 && r.busy > 0 && r.clear, JSON.stringify(r));
  check('P2 a hidden period leaves the counts at once and comes back', r.b < r.a && r.b === r.said && r.back === r.a, JSON.stringify(r));
}

console.log('\nP2  another chat in the middle of a count');
await go('days');
await page.evaluate(async () => {
  closeAnalytics(); await new Promise(r => setTimeout(r, 200));
  Object.assign(_num, { gen: -1, base: '', job: null, d: null });
  numbersStep(5); window.__mid = !!_num.job; window.__old = new WeakRef(state.messages);
});
await open(generateCoupleChat().text);
{
  await page.evaluate(() => openAnalytics('numbers')); await drawn('numbers');
  const r = await page.evaluate(() => ({ mid: __mid, n: Object.values(_num.d.senders).reduce((a, b) => a + b, 0), said: state.saidCount, shown: +document.querySelector('#an-body .st-facts .an-stat-num').textContent.replace(/,/g, '') }));
  check('P2 the new chat is counted on its own', r.mid && r.n === r.said && r.shown === r.said, JSON.stringify(r));
  await page.evaluate(() => closeAnalytics()); await settle(page, 800);
  const kept = await page.evaluate(async () => { if (typeof gc !== 'function') return null; for (let k = 0; k < 6; k++) { gc(); await new Promise(r => setTimeout(r, 150)); } return !!__old.deref(); });
  check('P9 the chat read before (its Days page was open) is let go', kept === false, `still in memory: ${kept}`);
}
await page.reload();                                  // as if Memories had never been opened
await page.waitForFunction(() => typeof openAnalytics === 'function');

console.log('\nP5  the engine starts while Today is read');
await open(generateCoupleChat().text);
{
  const before = await page.evaluate(() => !!_mc.raw);
  await page.evaluate(() => openAnalytics('today')); await drawn('today');
  const ready = await page.waitForFunction(() => !!memCoreReady(), null, { timeout: 30000 }).then(() => true, () => false);
  check('P5 not at chat load; ready after a while on Today, nothing clicked', !before && ready, JSON.stringify({ before, ready }));
  const plain = await page.evaluate(() => {       // the labels shown before the engine is ready
    const raw = _mc.raw, view = _mc.view; _mc.raw = null; _mc.view = null;
    const model = memModel(); memLabelBursts(model);
    const all = model.bursts.flatMap(b => b.topics || []);
    _mc.raw = raw; _mc.view = view; memLabelBursts(model);
    return { all, time: all.filter(x => /^(今天|明天|昨天|刚才|刚刚|下午|晚上|早上|好了|好的|ok|okay|tonight|today|tomorrow|morning)$/i.test(x)) };
  });
  check('P5 the first card names what a day was about, never a time word or a reply', plain.all.length > 0 && !plain.time.length, JSON.stringify(plain));
  const cards = await page.evaluate(async () => {
    const out = {}, W = { ..._DAILY_W }, card = () => { renderMemPage(); const c = document.querySelector('#an-body .mem-daily'); return c ? c.dataset.lens + '\n' + c.textContent + [...c.querySelectorAll('[data-mem-go]')].map(e => e.dataset.memGo) : ''; };
    const forget = () => { resetMemCore(); Object.assign(_mem, { words: null, wordsGen: -1, job: null, model: null, gen: -1, dailyC: null, firstSaid: null, modelBaseKey: '' }); };
    for (const lens of ['burst', 'quiet', 'said', 'first', 'week']) {
      for (const l in _DAILY_W) _DAILY_W[l] = l === lens ? 1e9 : 0;
      state.chatMeta.story = {};
      // "said" needs the engine for its first showing; the others are first shown without it.
      if (lens === 'said') await memCore(); else forget();
      const a = card();
      if (lens === 'said') { forget(); const b = card(); await memCore(); out[lens] = { is: a.startsWith(lens), same: a === b && a === card() }; }
      else { await memCore(); await memWords(); out[lens] = { is: a.startsWith(lens), same: a === card() }; }
      if (!out[lens].same) out[lens].was = [a.slice(0, 200), card().slice(0, 200)];
    }
    // A line of today's card hidden by the reader leaves it.
    Object.assign(_DAILY_W, W); state.chatMeta.story = {};
    return out;
  });
  const bad = Object.entries(cards).filter(([, v]) => !v.same), seen = Object.values(cards).filter(v => v.is).length;
  check('P5 Today\'s card is the same before and after the engine is ready', !bad.length && seen === 5, JSON.stringify(bad.length ? bad : cards));
}

console.log('\nP6  the same numbers as a plain re-computation');
for (const [name, text] of [['gold', generatePrimaryGold().text], ['group', generatePlantedGroupChat().text], ['25 years', LONG]]) {
  if (text) { await page.evaluate(() => closeAnalytics()); await open(text); }
  const r = await page.evaluate(() => {
    renderAnalytics();
    const J = typeof _num === 'object' ? _num.d : null;
    if (!J) return { bad: ['no kept counts'], laughs: 0 };
    const S = {}, H = new Array(24).fill(0), D = new Array(7).fill(0), E = new Map(); let words = 0, len = 0, media = 0, laughs = 0, wrong = 0, total = 0;
    const plain = tx => {                                    // mcLaughCount without the quick look
      let s = String(tx).toLowerCase().replace(/[\uFF01-\uFF5E\u3000]/g, _mcHalfCh);
      if (_MC_WHOLELAUGH_RE.test(s)) return 1;
      return (s.match(_MC_HANLAUGH_RE) || []).length + (s.match(_MC_LAUGHMOJI_RE) || []).length + (s.match(_MC_WORD_RE) || []).filter(w => _MC_LAUGH_RE.test(w.replace(/'+$/, ''))).length;
    };
    for (const m of state.messages) {
      if (m.isSystem || isEventKind(m) || m.hiddenCopy) continue;
      total++; S[m.sender || '?'] = (S[m.sender || '?'] || 0) + 1;
      const h = parseHour(m.time), ms = parseDateMs(m.date);
      if (h !== null) H[h]++;
      if (ms) D[new Date(ms).getDay()]++;
      if (m.isDeleted) continue;
      if (m.attachment) media++;
      const tx = m.text || '';
      words += _countWords(tx); len += tx.length;
      for (const e of tx.match(EMOJI_RE) || []) E.set(e, (E.get(e) || 0) + 1);
      const l = plain(tx); laughs += l; if (l !== mcLaughCount(tx)) wrong++;
    }
    const bad = [], eq = (k, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(k + ' ' + JSON.stringify(a).slice(0, 80) + ' ≠ ' + JSON.stringify(b).slice(0, 80)); };
    const sorted = o => Object.entries(o).sort();
    eq('people', sorted(J.senders), sorted(S)); eq('hours', J.hourCounts, H); eq('weekdays', J.dowCounts, D); eq('words', J.totalWords, words); eq('length', J.totalLen, len);
    eq('media', J.mediaCount, media); eq('emoji', [...J.emojiCounts].sort(), [...E].sort()); eq('total', J.total, total);
    return { bad, laughs, wrong };
  });
  check(`P6 ${name}: people, hours, weekdays, words, emoji, media`, !r.bad.length, r.bad.join(' | '));
  check(`P6 ${name}: no laugh is missed by the quick look`, r.wrong === 0 && (r.laughs > 0 || name === 'group'), `${r.laughs} laughs, ${r.wrong} messages differ`);
}
{
  const r = await page.evaluate(() => {
    // Every laugh the engine knows, and 60,000 strings made of the letters laughs are made of.
    const known = ['haha', 'HAHAHA', 'hehe', 'hihi', 'hohoho', 'ahah', 'ahahah', 'bwahaha', 'muahaha', 'mwahaha', 'hhh', 'hhhhh', 'xixi', 'lol', 'loool', 'lols', 'lolz', 'lololol', 'lmao', 'lmfao', 'lmaooo', 'rofl', 'roflmao', 'xd', 'XDDD', 'xswl', '2333', '23333', '哈哈', '呵呵', '嘻嘻', '嘿嘿', '嘎嘎', '笑死', '笑哭', '草', '噗', '笑', '😂', '🤣', '😆', '😹', 'ｈａｈａ', 'ｌｏｌ', 'he he', '(草)', '哈哈哈哈！'];
    const missed = known.filter(s => !mcLaughCount(s) && s !== 'he he');
    let seed = 99, wrong = [];
    const rnd = n => (seed = Math.imul(seed, 48271) >>> 0) % n, ab = 'haeioxlofmwub23zsdr 哈笑草呵H\'.'.split('');
    for (let k = 0; k < 60000 && wrong.length < 5; k++) {
      let s = ''; for (let n = 2 + rnd(9); n--;) s += ab[rnd(ab.length)];
      const low = s.toLowerCase();
      const plain = _MC_WHOLELAUGH_RE.test(low) ? 1 : (low.match(_MC_HANLAUGH_RE) || []).length + (low.match(_MC_WORD_RE) || []).filter(w => _MC_LAUGH_RE.test(w.replace(/'+$/, ''))).length;
      if (plain !== mcLaughCount(s)) wrong.push(s);
    }
    const nums = [0, 7, 999, 1000, 1234567.891, -12345, NaN, Infinity, 1e21, 0.5], was = CURRENT_LANG, f = [];
    for (const l of ['en', 'zh']) { CURRENT_LANG = l; for (const n of nums) if (n.toLocaleString() !== new Intl.NumberFormat(l === 'zh' ? 'zh-CN' : 'en-US').format(n)) f.push(l + n); }
    CURRENT_LANG = 'en';
    f.push(...[(1234.5).toLocaleString('de-DE') === '1.234,5' ? '' : 'de', (0.256).toLocaleString(undefined, { style: 'percent' }) === '26%' ? '' : 'pct', new Number(1234).toLocaleString() === '1,234' ? '' : 'obj'].filter(Boolean));
    CURRENT_LANG = was;
    return { missed, wrong, f };
  });
  check('P6 every known laugh, and 60,000 odd strings, counted as without the quick look', !r.missed.length && !r.wrong.length, JSON.stringify(r));
  check('P6 numbers read as before in English and Chinese; a named locale or style still counts', !r.f.length, JSON.stringify(r.f));
}

console.log('\nP7  the language, switched while Memories is open');
{
  await page.evaluate(() => openAnalytics('today')); await drawn('today'); await go('days');
  const r = await page.evaluate(async () => {
    const was = CURRENT_LANG; setLanguage(was === 'zh' ? 'en' : 'zh'); await new Promise(r => setTimeout(r, 900));
    const b = document.getElementById('an-body'), out = { page: b.dataset.page, cal: !!b.querySelector('.mem-cal'), zh: /[\u4e00-\u9fff]/.test((b.querySelector('h2') || {}).textContent || '') };
    setLanguage(was); await new Promise(r => setTimeout(r, 500)); return out;
  });
  check('P7 Days stays Days, in the other language', r.page === 'days' && r.cal && r.zh, JSON.stringify(r));
}

console.log('\nP8  after a chat is read');
{
  const r = await page.evaluate(async () => {
    const pick = m => JSON.stringify([m.total, [...m.said], [...m.first], m.firsts, m.milestones, m.bursts, m.months, m.people.map(p => [p.name, p.n, [...p.replyTo], [...p.years]])]);
    const forget = () => Object.assign(_mem, { model: null, gen: -1, modelBaseKey: '', modelJob: null });
    if (typeof memModelStep !== 'function') return { none: true };
    forget(); const whole = pick(memModel());
    forget(); let steps = 1; while (!memModelStep(0)) steps++; const sliced = pick(_mem.model);
    forget(); memModelStep(0); memModelStep(0); const half = pick(memModel());     // asked for in the middle
    forget(); memModelStep(0); state.derivedGen = (state.derivedGen | 0) + 1; const fresh = pick(memModel()) === whole && _mem.gen === dataGen();
    // Fingerprints: hashes with a Map, as they always were (saved bookmarks and corrections depend on them).
    const old = msgs => { const seen = new Map(); return msgs.map(m => {
      const body = (m.raw != null ? m.raw : (m.text || '')).replace(/[\u200E\u200F\u202A-\u202E]/g, '');
      const h = cyrb53(`${m.date}\u0001${m.time}\u0001${m.sender || m.actor || m._wasSender || ''}\u0001${body}\u0001${m.attachment || ''}`), n = seen.get(h) || 0;
      seen.set(h, n + 1); return n ? cyrb53(h.toString(36) + '#' + n) : h; }).join(); };
    const twice = state.messages.concat(state.messages.slice(0, 3000), state.messages.slice(0, 3000));   // the same line three times
    const want = old(twice);
    return { steps, same: whole === sliced && whole === half && fresh, fps: Array.from(await assignFingerprints(twice)).join() === want, empty: (await assignFingerprints([])).length };
  });
  check('P8 the day model in many small steps, or finished on demand, is the same model', r.same && r.steps > 20, JSON.stringify(r));
  check('P8 fingerprints: exactly as before', r.fps && r.empty === 0, JSON.stringify(r));
}

console.log('\nP9  what the review found');
{
  // One of today's kept lines is hidden: it leaves, the others stay.
  const r = await page.evaluate(async () => {
    openAnalytics('today'); await new Promise(r => setTimeout(r, 300));
    const w0 = { ..._DAILY_W }, lines = () => [...document.querySelectorAll('#an-body .mem-daily .mem-bubbles > *')].map(e => e.textContent);
    for (const l in _DAILY_W) _DAILY_W[l] = l === 'quiet' ? 1e9 : 0; state.chatMeta.story = {}; renderMemPage();
    const a = lines(), td = state.chatMeta.story.today, at = td.lines.findIndex(k => k !== td.key), key = td.lines[at].slice(1);   // (the day goes by its first line)
    await changeCorrections(c => { c.msgs[key] = { at: 1, rewind: 'hidden' }; }); renderMemPage();
    const b = lines();
    await changeCorrections(c => { delete c.msgs[key]; });
    // Two corrections, the second while the first is still being taken in.
    Object.assign(_DAILY_W, w0); closeAnalytics(); await new Promise(r => setTimeout(r, 200));
    const said = () => state.messages.filter(m => _memSaid(m)).length; let wrong = 0;
    const ids = state.messages.map((m, i) => i).filter(i => state.messages[i].kind === 'text' && state.messages[i].text);
    for (let k = 0; k < 6; k++) {
      await changeCorrections(c => { c.msgs[fpOf(ids[0])] = { at: 1, kind: { k: 'notice' } }; });
      const second = changeCorrections(c => { c.msgs[fpOf(ids[1])] = { at: 1, kind: { k: 'notice' } }; });
      memModel(); await second;                                // the model asked for in between
      if (memModel().total !== said()) wrong++;
      await changeCorrections(c => { delete c.msgs[fpOf(ids[0])]; delete c.msgs[fpOf(ids[1])]; });
    }
    return { a: a.length, b: b.length, rest: b.every(x => a.includes(x)), first: b.includes(a[at]), wrong };
  });
  check('P9 a line of today\'s card, hidden, leaves it; the others stay', r.a > 1 && r.b === r.a - 1 && r.rest && !r.first, JSON.stringify(r));
  check('P9 two quick corrections: the day model has both', r.wrong === 0, `${r.wrong} of 6 stale`);
}
{
  // A calm chat of 300 days with one busy day about a Kyoto trip, two weeks of "reached home".
  const L = [], p2 = n => String(n).padStart(2, '0'); let sd = 7; const rnd = n => (sd = Math.imul(sd, 48271) >>> 0) % n;
  const calm = ['the train was late again', 'did you eat already', 'see you at the station', 'my meeting ran long', 'call me when free', 'the rain stopped finally', 'bought some milk and eggs', 'good night sleep well', 'reached home', 'reach me later tonight', 'ok see you soon'];
  for (let d = 0; d < 300; d++) {
    const dt = new Date(Date.UTC(2023, 0, 5 + d)), D = `${p2(dt.getUTCDate())}/${p2(dt.getUTCMonth() + 1)}/${dt.getUTCFullYear()}`, busy = d === 150;
    for (let k = 0; k < (busy ? 60 : 5); k++) L.push(`[${D}, ${p2(8 + Math.floor(k / 6))}:${p2((k * 7) % 60)}:${p2(k % 60)}] ${k % 2 ? 'Ann' : 'Ben'}: ${busy && k % 3 !== 2 ? ['kyoto trip photos are ready', 'our kyoto trip was lovely', 'when is the next kyoto trip'][rnd(3)] + ' ' + k : calm[rnd(calm.length)]}`);
  }
  await open(L.join('\n'));
  const r = await page.evaluate(async () => {
    const out = {}, w0 = { ..._DAILY_W }, card = () => { renderMemPage(); const c = document.querySelector('#an-body .mem-daily'); return c ? c.textContent : ''; };
    const only = lens => { for (const l in _DAILY_W) _DAILY_W[l] = l === lens ? 1e9 : 0; state.chatMeta.story = {}; };
    const forget = () => { resetMemCore(); Object.assign(_mem, { words: null, wordsGen: -1, job: null, model: null, gen: -1, dailyC: null, firstSaid: null, modelBaseKey: '' }); };
    const head = () => (document.querySelector('#an-body .mem-daily > .mem-daily-x') || {}).textContent || '';
    openAnalytics('today'); await new Promise(r => setTimeout(r, 300)); only('burst'); forget(); card(); out.topics = head();
    await changeCorrections(c => { c.words.kyoto = 1; }); card(); out.hidden = head(); await memCore(); card(); out.hiddenReady = head();
    await changeCorrections(c => { delete c.words.kyoto; });
    // A phrase, then one of its words hidden, and Memories opened again the same day.
    only('said'); await memCore();
    state.chatMeta.story = { seen: memDailyCandidates(memModel(), new Date()).said.map(x => x.key).filter(k => k !== 'w:reached home') };   // the one never shown comes
    out.said = /reached home/.test(card()); const keep = JSON.parse(JSON.stringify(state.chatMeta.story));
    await changeCorrections(c => { c.words.reached = 1; }); state.chatMeta.story = keep; forget(); out.saidHidden = /reached/i.test(card().split('·')[0]);
    await changeCorrections(c => { delete c.words.reached; });
    // Another form of the verb hidden: only the engine knows it is the same word, so the card goes when it is ready.
    await changeCorrections(c => { c.words.reach = 1; }); state.chatMeta.story = JSON.parse(JSON.stringify(keep)); closeAnalytics(); forget(); await new Promise(r => setTimeout(r, 200));
    openAnalytics('today'); for (let k = 0; k < 200 && !memCoreReady(); k++) await new Promise(r => setTimeout(r, 25)); await new Promise(r => setTimeout(r, 300));
    out.saidForm = /reached home/i.test((document.querySelector('#an-body .mem-daily') || {}).textContent || '');
    await changeCorrections(c => { delete c.words.reach; });
    // Vowel signs and accents belong to their word.
    const has = (w, s) => hiddenTextTest(new Set([w]), null).anyWord(s);
    out.marks = [has('\u092f\u093e\u0924\u094d\u0930\u093e', '\u0917\u094b\u0935\u093e \u092f\u093e\u0924\u094d\u0930\u093e'), has('cafe\u0301', 'the cafe\u0301 again'), !has('caf', 'the cafe\u0301 again')];
    // The corrections' key is the same when the chat is opened again.
    await changeCorrections(c => { c.msgs[fpOf(5)] = { at: 1, snippet: 'x', rewind: 'hidden' }; }); const k0 = _corrKey(), meta0 = state.chatMeta;
    state.chatMeta = sanitizeChatMeta(JSON.parse(JSON.stringify(meta0))); out.key = k0 === _corrKey() && k0 !== '2|' + cyrb53('{}'); state.chatMeta = meta0;
    await changeCorrections(c => { delete c.msgs[fpOf(5)]; });
    // Its count after most of the chat was hidden.
    state.chatMeta.story = JSON.parse(JSON.stringify(keep)); await memCore(); card(); const m = memModel();
    out.since0 = state.chatMeta.story.today.since;
    await changeCorrections(c => { c.periods.push({ id: 'p', from: _memIso(m.d0 + 60), to: _memIso(m.d1) }); });
    out.now = _memFirstSaidScan(memModel(), 'reached home').since; out.shown = card().includes(t('mem.daily.saidSince', { n: out.now.toLocaleString() })); out.since1 = state.chatMeta.story.today.since;
    await changeCorrections(c => { c.periods.length = 0; }); Object.assign(_DAILY_W, w0);
    // A backup whose "today" was damaged or edited by hand; and one that is fine.
    const fine = { day: _memToday(), lens: 'burst', key: 'f1a', n: 0, lines: ['f1a', 'f2b'], topics: ['kyoto trip'] }, saidOk = { ...keep.today };
    const tryIt = td => { const rep = {}, c = sanitizeChatMeta({ ...JSON.parse(JSON.stringify(state.chatMeta)), story: { pins: { '2023-05': 'f1a' }, today: td } }, rep); return [rep.dropped || 0, !!(c.story && c.story.today), !!(c.story && c.story.pins)].join(); };
    out.odd = [{ topics: 'x' }, { topics: [1] }, { topics: ['x'.repeat(300)] }, { lines: {} }, { lines: ['no'] }, { at: 5 }, { since: {} }, { since: -1 }].map(x => tryIt({ ...fine, ...x }));
    out.fine = [tryIt(fine), tryIt(saidOk)];
    // An error while the day model is built: said every time, and never the model from before.
    const mb = memBursts, said0 = memModel().total; let threw = 0, stale = 0;
    memBursts = () => { throw new Error('test'); };
    corrStore(true).periods = [{ id: 'p', from: _memIso(m.d0), to: _memIso(m.d0 + 60) }]; state.derivedGen++; applyCorrections();
    for (let k = 0; k < 4; k++) try { const x = memModel(); if (!x || x.total === said0) stale++; } catch (_) { threw++; }
    memBursts = mb; out.model = { threw, stale, after: memModel().total < said0 };
    corrStore(true).periods = []; state.derivedGen++; applyCorrections();
    closeAnalytics(); return out;
  });
  check('P9 a hidden word leaves the topics of today\'s card, before and after the engine', /kyoto/i.test(r.topics) && !/kyoto/i.test(r.hidden + r.hiddenReady), JSON.stringify([r.topics, r.hidden, r.hiddenReady]));
  check('P9 today\'s phrase with a hidden word in it goes, also when Memories is opened again', r.said && !r.saidHidden, JSON.stringify([r.said, r.saidHidden]));
  check('P9 … and with another form of that word hidden, once the engine is ready', !r.saidForm, JSON.stringify(r.saidForm));
  check('P9 a hidden word is found with its vowel signs and accents (यात्रा, café)', r.marks.every(Boolean), JSON.stringify(r.marks));
  check('P9 the key of the corrections survives closing and opening the chat', r.key);
  check('P9 "said N more times" follows a hidden period', r.since0 > r.now && r.shown && r.since1 === r.now, JSON.stringify([r.since0, r.now, r.since1, r.shown]));
  check('P9 a damaged "today" in a backup is dropped and counted; a good one is kept, and the 📌 pins always', r.odd.every(x => x === '1,false,true') && r.fine.every(x => x === '0,true,true'), JSON.stringify([r.odd, r.fine]));
  check('P9 an error while the day model is built is thrown every time, never an old model', r.model.threw === 4 && r.model.stale === 0 && r.model.after, JSON.stringify(r.model));
}
{
  await open(generatePlantedGroupChat().text);
  const r = await page.evaluate(async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms)), out = {}, n = () => Object.values(_num.d.senders).reduce((a, b) => a + b, 0);
    const said = () => state.messages.filter(m => _memSaid(m)).length;
    openAnalytics('numbers'); await wait(300); numbersStep(Infinity); const who = state.senders[state.senders.length - 1]; memModel();
    out.before = [n(), said()]; closeAnalytics(); await wait(200);
    await removeSenderAsParticipant(who); openAnalytics('numbers'); await wait(300); numbersStep(Infinity);
    out.gone = [n(), said(), memModel().total, who in _num.d.senders];
    await restoreSenderAsParticipant(who); await wait(300); numbersStep(Infinity); out.back = [n(), said(), memModel().total];
    // The other language: the reasons too.
    await memWords(); const was = CURRENT_LANG; memShowPage('words'); const read = () => document.getElementById('an-body').innerText; out.lang = [];
    for (const l of [was === 'zh' ? 'en' : 'zh', was]) {
      setLanguage(l); await wait(500); const a = read(); _mc.view = null; _mc.viewGen = -1; Object.assign(_mem, { words: null, wordsGen: -1, ws: null, wsGen: -1 }); renderMemPage(); out.lang.push(a === read() && a.length > 200);
    }
    _mem.wordsLang = 'en'; renderMemPage(); setLanguage(was === 'zh' ? 'en' : 'zh'); await wait(500);      // with a language pill pressed
    { const a = read(); _mc.view = null; _mc.viewGen = -1; Object.assign(_mem, { words: null, wordsGen: -1, wordsLangView: null }); renderMemPage(); out.lang.push(a === read() && a.length > 200); }
    setLanguage(was); _mem.wordsLang = 'all'; await wait(200);
    // The engine fails for good, in the Worker and on the page.
    const run = _mcRunInWorker, here = typeof _mcRunHere === 'function' ? _mcRunHere : null, draw = renderMemPage, err = console.error; let runs = 0, draws = 0; out.fail = {};
    console.error = () => {}; _mcRunInWorker = async () => { runs++; throw new Error('test'); }; renderMemPage = () => { draws++; return draw(); };
    for (const p of ['story', 'people', 'words']) {
      resetMemCore(); Object.assign(_mem, { words: null, wordsGen: -1, job: null, wordsError: -1, waiting: '' }); runs = draws = 0;
      memShowPage(p); await wait(900); out.fail[p] = [runs, draws];
    }
    // It works again: Story, opened anew, gets its words.
    resetMemCore(); Object.assign(_mem, { words: null, wordsGen: -1, job: null, wordsError: -1, waiting: '' }); memShowPage('story'); await wait(600);
    const w = () => document.querySelectorAll('#an-body .mem-month-w').length; out.wordsAfter = [w()];
    _mcRunInWorker = run; if (here) _mcRunHere = here; renderMemPage = draw; console.error = err; closeAnalytics(); await wait(200);
    openAnalytics('story'); for (let k = 0; k < 200 && !memCoreReady(); k++) await wait(25); await wait(300); out.wordsAfter.push(w()); closeAnalytics();
    return out;
  });
  check('P9 a participant removed leaves Numbers and the day model, and comes back', r.gone[0] === r.gone[1] && r.gone[0] === r.gone[2] && !r.gone[3] && r.gone[0] < r.before[0] && r.back.every(x => x === r.before[0]), JSON.stringify(r));
  check('P9 after a language switch Our words gives its reasons in that language', r.lang.every(Boolean), JSON.stringify(r.lang));
  check('P9 … and when it works again, Story opened anew has its words', r.wordsAfter[0] === 0 && r.wordsAfter[1] > 0, JSON.stringify(r.wordsAfter));
  check('P9 an engine that fails runs once per page, not for ever', Object.values(r.fail).every(([a, b]) => a <= 2 && b <= 4), JSON.stringify(r.fail));
}
{
  // Memories asked for in the moment between a chat's messages and its corrections.
  await page.evaluate(async () => { window.__who = state.senders[state.senders.length - 1]; await removeSenderAsParticipant(__who); const ac = applyCorrections; window.__ac = ac; applyCorrections = () => { memModel(); numbersStep(Infinity); return ac(); }; });
  await open(generatePlantedGroupChat().text);
  const r = await page.evaluate(async () => { applyCorrections = __ac; numbersStep(Infinity); const o = { gone: !state.senders.includes(__who), said: state.messages.filter(m => _memSaid(m)).length, model: memModel().total, numbers: Object.values(_num.d.senders).reduce((a, b) => a + b, 0) }; await restoreSenderAsParticipant(__who); return o; });
  check('P9 asked for while a chat is loading, the counts still carry its corrections', r.gone && r.model === r.said && r.numbers === r.said, JSON.stringify(r));
}
{
  // A browser without requestIdleCallback (Safari was one for years): the river still comes soon.
  await page.evaluate(() => { window.requestIdleCallback = undefined; });
  await open(LONG);
  const ms = await page.evaluate(async () => { const t0 = performance.now(); while (!document.querySelector('#tl-river .tl-bar') && performance.now() - t0 < 20000) await new Promise(r => setTimeout(r, 20)); return Math.round(performance.now() - t0); });
  check('P9 without requestIdleCallback the river is there soon after the chat', ms < 1000, `${ms} ms`);
}
check('no network, no page error', net.length === 0 && errors.length === 0, JSON.stringify({ net: net.slice(0, 3), errors: errors.slice(0, 3) }));

await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
