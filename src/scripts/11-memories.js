/* ============================================================
   MEMORIES (Phase 4) — the chat looked back on.
   One model per chat and data generation (a new chat, or any correction:
   kinds, names, hidden periods, hidden memories and days all bump
   dataGen()), built the first time Memories opens: one O(n) pass over the
   messages plus O(D) over the days. "Our words" is heavier and runs in
   slices on demand (memWords). Everything reads the corrected messages;
   nothing writes to them. Gentle by default: nothing here opens by itself,
   there is no "last message" or "longest silence", and every memory can be
   hidden (stored as the user's own correction).
   ============================================================ */
const MEM_DAY = 86400000;
const _mem = { gen: -1, model: null, modelJob: null, words: null, wordsGen: -1, job: null, jobGen: -1, pct: 0, waiting: '',
  page: 'today', scroll: {}, otd: null, wordsTab: 'all', wordsLang: 'all', stLang: 'all', colTab: 'photos', expanded: new Set(), more: {}, wordsError: -1, peekDay: null };
/* A new chat starts Memories afresh (and frees the old chat's tables). */
function resetMemories() {
  if (typeof resetMemCore === 'function') resetMemCore();
  _memFills = new Map();                             // its functions hold the old chat's model
  if (_memFillIO) { _memFillIO.disconnect(); _memFillIO = null; }
  Object.assign(_num, { gen: -1, base: '', job: null, d: null });
  Object.assign(_mem, { gen: -1, model: null, modelJob: null, modelBaseKey: '', words: null, wordsGen: -1, job: null, jobGen: -1, pct: 0, waiting: '',
    page: 'today', scroll: {}, otd: null, wordsTab: 'all', wordsLang: 'all', stLang: 'all', colTab: 'photos', expanded: new Set(), more: {}, wordsError: -1, col: null, dailyC: null, peekDay: null, ws: null, wsGen: -1, wsRaw: null, wsRawKey: '', wsJob: null, wsJobGen: -1, wsPct: 0, firstSaid: null, stTab: 'words', stWho: -1, stApart: null });
}
/* Calendar day number (days since 1970-01-01 of the LOCAL date): DST-proof. */
function _memDayNo(y, mo, d) { return Math.round(Date.UTC(y, mo, d) / MEM_DAY); }
function _memDayOfTs(ts) { const d = new Date(ts); return _memDayNo(d.getFullYear(), d.getMonth(), d.getDate()); }
function _memYMD(n) { const d = new Date(n * MEM_DAY); return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()]; }
function _memIso(n) { const [y, mo, d] = _memYMD(n); return `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
function _memLocale() { return CURRENT_LANG === 'zh' ? 'zh-CN' : 'en-US'; }
/* One formatter per language and shape: making an Intl.DateTimeFormat costs
   ~80 µs, formatting ~2 µs, and the Days calendar labels every day it draws
   (two per day: 9,000 days of a 25-year chat took ~1.5 s in constructors). */
const _memFmts = new Map();
function _memFmt(kind, o) {
  const key = _memLocale() + kind;
  let f = _memFmts.get(key);
  if (!f) { f = new Intl.DateTimeFormat(_memLocale(), o); _memFmts.set(key, f); }
  return f;
}
function memDayLabel(n, weekday) {
  const [y, mo, d] = _memYMD(n);
  return (weekday ? _memFmt('dw', { year: 'numeric', month: 'short', day: 'numeric', weekday: 'short' })
    : _memFmt('d', { year: 'numeric', month: 'short', day: 'numeric' })).format(new Date(y, mo, d));
}
function memMonthLabel(y, mo, long) {
  return (long ? _memFmt('ml', { year: 'numeric', month: 'long' }) : _memFmt('ms', { month: 'short' })).format(new Date(y, mo, 1));
}
/* Something someone said (not a call, notice, divider or reaction line). */
function _memSaid(m) { return !!m && !m.isSystem && !isEventKind(m) && !m._isReactionRecord && !m.hiddenCopy; }   // a hidden second copy was not "said" twice
/* photo / video / audio / sticker / document / null — also for "omitted". */
function memMediaType(m) {
  if (m.attachment) return getMediaType(m.attachment);
  if (m.kind === 'omitted' && m.meta) {
    const t = m.meta.mediaType;
    return t === 'image' ? 'photo' : t === 'gif' ? 'video' : (t === 'video' || t === 'audio' || t === 'sticker' || t === 'document') ? t : null;
  }
  return null;
}
const _MEM_LINK = /https?:\/\/[^\s]+/i;
const _MEM_LINKS = /(?:https?:\/\/|www\.)[^\s]+/gi;
/* Days the user asked not to be shown as a memory (they still count). */
function memMutedDays() {
  const c = corrStore(false);
  return c && c.days && Object.keys(c.days).length ? new Set(Object.keys(c.days)) : null;
}

/* The model, now. O(n) once per chat and correction; what memModelStep has done already is
   not done again. */
function memModel() {
  const gen = dataGen();
  if (_mem.model && _mem.gen === gen) return _mem.model;
  while (!memModelStep(Infinity)) { /* to the end */ }
  return _mem.model;
}
/* Works on the model for at most `ms` (the clock is read every 1,024 messages); true when it
   is there. The time river asks for it just after a chat opened, when the reader starts to
   scroll: 0.5 s in one go for 123k messages on a phone (2026-12-22). */
function memModelStep(ms) {
  const gen = dataGen();
  if (_mem.model && _mem.gen === gen) return true;
  if (!_mem.modelJob || _mem.modelJob.gen !== gen) _mem.modelJob = { gen, it: _memBuildModel(gen) };
  const t0 = performance.now(), it = _mem.modelJob.it;
  try { while (!it.next().done) if (performance.now() - t0 >= ms) return false; }
  catch (e) { _mem.modelJob = null; throw e; }       // a generator that threw calls itself done: the old model would pass for the new
  _mem.modelJob = null;
  return true;
}
function* _memBuildModel(gen) {
  const baseKey = typeof _mcBaseKey === 'function' ? _mcBaseKey() : '';
  if (_mem.model && baseKey && _mem.modelBaseKey === baseKey) {
    _mem.model.gen = gen;
    _mem.gen = gen;
    memLabelBursts(_mem.model);
    return;
  }
  const msgs = state.messages, N = msgs.length;
  const periods = hiddenPeriodsMs(), hidFp = hiddenRewindFps(), muted = memMutedDays();
  // Pass 1 — the calendar day of every message (O(n), one Date per distinct
  // date string), and the first and last day.
  const msgDay = new Int32Array(N).fill(-2147483648);
  let d0 = Infinity, d1 = -Infinity, prevDate = null, prevDay = 0;
  for (let i = 0; i < N; i++) {
    const m = msgs[i];
    if (m.date !== prevDate) {
      prevDate = m.date;
      // The day as typed, not through a local Date: where a midnight never happened
      // there (Pacific/Apia skipped 30 Dec 2011), new Date(y, m, d) is the next day
      // (test:env E1, 2026-12-16). Same number as before everywhere else.
      const p = m.date ? dateParts(m.date) : null;
      prevDay = p && p[0] > 0 && p[1] >= 0 && p[2] > 0 ? _memDayNo(p[0], p[1], p[2]) : -2147483648;
    }
    msgDay[i] = prevDay;
    if (prevDay !== -2147483648) { if (prevDay < d0) d0 = prevDay; if (prevDay > d1) d1 = prevDay; }
  }
  const model = { gen, N, msgDay, d0, d1, D: 0, said: null, first: null, hid: null, muted: null,
    total: 0, photos: 0, firsts: [], firstBy: new Map(), milestones: [], bursts: [], months: [], years: [], people: [], hidFp };
  if (d0 === Infinity) { _mem.model = model; _mem.gen = gen; return; }
  yield;
  const D = model.D = d1 - d0 + 1;
  const said = model.said = new Int32Array(D);          // messages said per day (hidden periods excluded)
  const first = model.first = new Int32Array(D).fill(-1); // first message of the day (any kind)
  const hid = model.hid = new Uint8Array(D);            // 1 = inside a hidden period
  const mute = model.muted = new Uint8Array(D);         // 1 = "don't show this day as a memory"
  if (periods) for (const [a, b] of periods) {
    for (let n = Math.max(d0, _memDayOfTs(a)), e = Math.min(d1, _memDayOfTs(b)); n <= e; n++) hid[n - d0] = 1;
  }
  if (muted) for (const iso of muted) { const p = iso.split('-').map(Number); const n = _memDayNo(p[0], p[1] - 1, p[2]) - d0; if (n >= 0 && n < D) mute[n] = 1; }
  const [y0, m0] = _memYMD(d0), [yN, mN] = _memYMD(d1);
  const M = (yN - y0) * 12 + (mN - m0) + 1;
  const months = model.months = new Array(M);
  for (let k = 0; k < M; k++) months[k] = { k, y: y0 + Math.floor((m0 + k) / 12), mo: (m0 + k) % 12, said: 0, photos: 0, videos: 0, voice: 0, busiest: -1, busiestN: 0, photoIdx: -1, quoteIdx: -1, hiddenMsgs: 0, photoPool: [], quotePool: [] };
  const monthOfDay = n => { const [y, mo] = _memYMD(n); return (y - y0) * 12 + (mo - m0); };
  // Firsts: the first of each kind of thing (memories hidden by the user are
  // left out rather than replaced — "first" means first).
  const FIRST_KEYS = ['message', 'photo', 'video', 'voice', 'sticker', 'document', 'call', 'videoCall', 'location', 'link', 'poll', 'contact'];
  const firstOf = Object.create(null);
  const SAID_MARKS = [100, 1000, 10000, 50000, 100000, 250000, 500000], PHOTO_MARKS = [100, 1000, 5000, 10000];
  const marks = [];
  let total = 0, photos = 0, sm = 0, pm = 0, curMonth = -1, curMonthDay = -1;
  const perPerson = new Map();     // sender → { n, first, photos, years: Map, replyTo: Map }
  let prevSaidSender = null, prevSaidTs = 0;
  for (let i = 0; i < N; i++) {
    if ((i & 1023) === 1023) yield;
    const m = msgs[i], day = msgDay[i];
    if (day === -2147483648) continue;
    const k = day - d0;
    if (first[k] < 0) first[k] = i;
    if (hid[k]) { if (_memSaid(m)) months[monthOfDay(day)].hiddenMsgs++; continue; }
    // Events still have firsts (the first call) — they are part of the story.
    if (m.kind === 'call' && !(m.meta && m.meta.outcome === 'missed')) {
      const ck = m.meta && m.meta.callType === 'video' ? 'videoCall' : 'call';
      if (firstOf[ck] === undefined) firstOf[ck] = i;
    }
    if (!_memSaid(m)) continue;
    said[k]++;
    total++;
    const mk = day === curMonthDay ? curMonth : (curMonth = monthOfDay(day), curMonthDay = day, curMonth);
    const mon = months[mk];
    mon.said++;
    const fpHidden = hidFp.size > 0 && hidFp.has(state.fps[i]);
    const mt = m.isDeleted ? null : memMediaType(m);
    if (mt === 'photo') { photos++; mon.photos++; if (m.attachment && !fpHidden) { if (mon.photoIdx < 0) mon.photoIdx = i; mon.photoPool.push(i); } }
    else if (mt === 'video') mon.videos++;
    else if (mt === 'audio') mon.voice++;
    // The true first of each kind is recorded even when the user hid it; a
    // hidden one is then left out of the cards — never replaced by the next
    // (review of Phase 4, S2: "first" means first).
    if (!m.isDeleted) {
      if (firstOf.message === undefined && (m.text || m.attachment)) firstOf.message = i;
      const fk = mt === 'audio' ? 'voice' : mt;
      if (fk && firstOf[fk] === undefined) firstOf[fk] = i;
      if (m.kind === 'location' && firstOf.location === undefined) firstOf.location = i;
      if (m.kind === 'poll' && firstOf.poll === undefined) firstOf.poll = i;
      if (m.kind === 'contact' && firstOf.contact === undefined) firstOf.contact = i;
      if (firstOf.link === undefined && m.kind !== 'location' && m.text && _MEM_LINK.test(m.text)) firstOf.link = i;
    }
    while (sm < SAID_MARKS.length && total === SAID_MARKS[sm]) { marks.push({ type: 'said', n: SAID_MARKS[sm], idx: i, day }); sm++; }
    while (pm < PHOTO_MARKS.length && mt === 'photo' && photos === PHOTO_MARKS[pm]) { marks.push({ type: 'photos', n: PHOTO_MARKS[pm], idx: i, day }); pm++; }
    // People
    const s = m.sender || '';
    if (s) {
      let p = perPerson.get(s);
      if (!p) { p = { name: s, n: 0, first: i, photos: 0, voice: 0, years: new Map(), replyTo: new Map() }; perPerson.set(s, p); }
      p.n++;
      if (mt === 'photo') p.photos++; else if (mt === 'audio') p.voice++;
      p.years.set(mon.y, (p.years.get(mon.y) || 0) + 1);
      const ts = _msgTimestampMs(m);
      // A reply: the previous message someone said was by another person,
      // under ten minutes earlier.
      if (prevSaidSender && prevSaidSender !== s && ts - prevSaidTs >= 0 && ts - prevSaidTs < 600000) p.replyTo.set(prevSaidSender, (p.replyTo.get(prevSaidSender) || 0) + 1);
      prevSaidSender = s; prevSaidTs = ts;
    }
  }
  model.total = total; model.photos = photos;
  for (const key of FIRST_KEYS) if (firstOf[key] !== undefined && !(hidFp.size && hidFp.has(state.fps[firstOf[key]]))) model.firsts.push({ key, idx: firstOf[key] });
  model.firsts.sort((a, b) => a.idx - b.idx);
  for (const p of perPerson.values()) model.firstBy.set(p.name, p.first);
  model.people = [...perPerson.values()].sort((a, b) => b.n - a.n);
  // Anniversaries of the first message (Feb 29 → Feb 28 in other years).
  if (firstOf.message !== undefined) {
    const fd = msgDay[firstOf.message], [fy, fmo, fdd] = _memYMD(fd);
    for (let k = 1; ; k++) {
      const y = fy + k, dd = (fmo === 1 && fdd === 29 && new Date(y, 1, 29).getMonth() !== 1) ? 28 : fdd;
      const n = _memDayNo(y, fmo, dd);
      if (n > d1) break;
      if (hid[n - d0] || mute[n - d0]) continue;
      marks.push({ type: 'years', n: k, idx: -1, day: n });
    }
  }
  model.milestones = marks.filter(x => !(x.type === 'said' && x.n === 100 && total >= 5000)).sort((a, b) => a.day - b.day);
  // Each month: its busiest day and, from that day, the longest thing said
  // (a moment, not a statistic). O(n) over all months together.
  for (let n = 0; n < D; n++) {
    if (!said[n]) continue;
    const mon = months[monthOfDay(n + d0)];
    if (said[n] > mon.busiestN) { mon.busiestN = said[n]; mon.busiest = n + d0; }
  }
  // The Story's changing wall (2026-10-15) draws from more than that one
  // moment: every quotable line of the month's five busiest days
  // (quotePool) and every photo (photoPool). Days per month ≤ 31, so the
  // sort is O(1) per month; the whole pass stays O(n).
  // A moment is something said: a line that is only a link or only a file's name is not one
  // (2026-12-15: two months of a Story quoted "https://example.com/335"). Of what is left once
  // links are taken out, at least 4 letters (any script). O(length) per line.
  const quotable = i => {
    const m = msgs[i];
    if (!_memSaid(m) || m.isDeleted || !m.text || (m.kind && m.kind !== 'text') || (hidFp.size && hidFp.has(state.fps[i]))) return false;
    if (m.text.length < 12 || m.text.length > 600 || !memOwnText(m)) return false;
    const rest = m.text.replace(_MEM_LINKS, ' ').match(/\p{L}/gu);
    return !!rest && rest.length >= 4;
  };
  model.quotable = quotable;
  for (const mon of months) {
    if (mon.busiest < 0) continue;
    yield;
    const a = Math.max(_memDayNo(mon.y, mon.mo, 1), d0), b = Math.min(_memDayNo(mon.y, mon.mo + 1, 1), d0 + D);
    const days = [];
    for (let n = a; n < b; n++) if (said[n - d0]) days.push(n);
    days.sort((x, y) => said[y - d0] - said[x - d0] || x - y);
    let best = -1, bestLen = 0;
    for (const day of days.slice(0, 5)) {
      for (let i = first[day - d0]; i >= 0 && i < N && msgDay[i] === day; i++) {
        if (!quotable(i)) continue;
        mon.quotePool.push(i);
        if (day === mon.busiest && msgs[i].text.length > bestLen) { best = i; bestLen = msgs[i].text.length; }
      }
    }
    mon.quoteIdx = best;
  }
  const years = new Map();
  for (const mon of months) {
    let y = years.get(mon.y);
    if (!y) { y = { y: mon.y, said: 0, photos: 0, months: [] }; years.set(mon.y, y); }
    y.said += mon.said; y.photos += mon.photos; y.months.push(mon);
  }
  model.years = [...years.values()];
  yield;
  model.bursts = memBursts(said, hid, mute, d0);
  memLabelBursts(model);
  _mem.model = model; _mem.gen = gen; _mem.modelBaseKey = baseKey;
}

/* Important days — Kleinberg's burst automaton (2002) over daily counts.
   States k = 0..2 with Poisson rates λ_k(t) = base(t)·3^k, where base(t) is
   the usual day you talked near t: the mean of the days with messages in
   the 30 days before t and in the 30 days after, whichever is higher
   (2026-12-15, verifier V1: the mean of all 61 days around t made the days
   after a step up in rhythm — a new chapter — look like bursts, ×2.2, and a
   sparse chapter's ordinary busy days ×2.7–3.8; a burst is above both sides
   and above a usual day you talked, a step only above one side), floored at
   a quarter of the chat's mean day with messages. Cost of
   a day = −log Poisson(x; λ) without the constant log x!, i.e. λ − x·ln λ;
   moving up a level costs γ·ln D per level (γ = 1), moving down is free.
   Viterbi finds the cheapest state sequence: O(D·K²) = O(D) time, O(D·K)
   back-pointers. A burst is a run of days in state ≥ 1; its weight is how
   much better the burst state explains it than the usual one. Hidden days
   cost the same in every state (they say nothing). Runs longer than ten
   days are a busy season, not a day — they are shown as their busiest day. */
function memBursts(said, hid, mute, d0) {
  const D = said.length, K = 3, S = 3;
  if (D < 3) return [];
  const pre = new Float64Array(D + 1), cnt = new Float64Array(D + 1);
  let tot = 0, vis = 0;
  for (let n = 0; n < D; n++) {
    const v = hid[n] || !said[n] ? 0 : 1;
    pre[n + 1] = pre[n] + (v ? said[n] : 0); cnt[n + 1] = cnt[n] + v;
    tot += v ? said[n] : 0; vis += v;
  }
  if (!tot || !vis) return [];
  const mean = tot / vis, floor = Math.max(mean / 4, 0.05), W = 30;
  const base = new Float64Array(D);
  const side = (a, b) => { const c = cnt[b] - cnt[a]; return c ? (pre[b] - pre[a]) / c : -1; };
  for (let n = 0; n < D; n++) {
    const l = side(Math.max(0, n - W), n), r = side(n + 1, Math.min(D, n + W + 1));
    base[n] = Math.max(floor, l < 0 && r < 0 ? mean : Math.max(l, r));
  }
  const up = Math.log(Math.max(2, D));
  const back = new Uint8Array(D * K);
  let prev = [0, Infinity, Infinity], cur = [0, 0, 0];
  const emit = (n, k) => { if (hid[n]) return 0; const lam = base[n] * Math.pow(S, k); return lam - said[n] * Math.log(lam); };
  for (let n = 0; n < D; n++) {
    for (let j = 0; j < K; j++) {
      let best = Infinity, arg = 0;
      for (let i = 0; i < K; i++) {
        const c = prev[i] + (j > i ? (j - i) * up : 0);
        if (c < best) { best = c; arg = i; }
      }
      cur[j] = best + emit(n, j);
      back[n * K + j] = arg;
    }
    [prev, cur] = [cur, prev];
  }
  let k = 0;
  for (let j = 1; j < K; j++) if (prev[j] < prev[k]) k = j;
  const st = new Uint8Array(D);
  for (let n = D - 1; n >= 0; n--) { st[n] = k; k = back[n * K + k]; }
  const out = [];
  for (let n = 0; n < D; ) {
    if (!st[n]) { n++; continue; }
    let e = n, w = 0, msgs = 0, expect = 0, level = 0, peak = n;
    while (e < D && st[e]) {
      w += emit(e, 0) - emit(e, st[e]); msgs += hid[e] ? 0 : said[e]; expect += base[e];
      if (st[e] > level) level = st[e];
      if (said[e] > said[peak]) peak = e;
      e++;
    }
    let from = n, to = e - 1;
    if (to - from >= 10) { from = to = peak; msgs = said[peak]; expect = base[peak]; }
    let isMuted = false;
    for (let x = from; x <= to; x++) if (mute[x] || hid[x]) isMuted = true;
    if (!isMuted && msgs >= Math.max(10, 2 * expect)) out.push({ from: from + d0, to: to + d0, msgs, ratio: msgs / Math.max(expect, 0.05), level, weight: w });
    n = e;
  }
  return out.sort((a, b) => b.weight - a.weight).slice(0, 12);
}

/* Auto-titled burst days (P1 #8): pick 1–2 distinctive topic keywords for
   each Kleinberg burst using Dunning's log-likelihood ratio G² against a
   bounded background sample of non-burst messages. Respects hiddenWords()
   so right-clicking a topic lets the reader hide it like any other word.
   Cost: O(min(N, 1600) + burst messages) — typically < 3 ms. */
function memLabelBursts(model) {
  const bursts = model.bursts;
  if (!bursts || !bursts.length) return;
  const mc = typeof memCoreReady === 'function' ? memCoreReady() : null;
  if (mc) {
    for (const b of bursts) b.topics = mc.topics([b.from, b.to], 2, model);
    return;
  }
  const msgs = state.messages, N = model.N, D = model.D, d0 = model.d0;
  const hidden = hiddenWords();
  const inBurst = new Uint8Array(D);
  for (const b of bursts) {
    for (let d = b.from; d <= b.to; d++) {
      const k = d - d0;
      if (k >= 0 && k < D) inBurst[k] = 1;
    }
  }
  const okUni = w => {
    if (!w || WORD_STOP.has(w) || _wordLabelSet.has(w) || (hidden && hidden.has(w)) || /^\d+$/.test(w)) return false;
    return _MEM_HAN.test(w) ? [...w].length >= 2 : w.length >= 3;
  };
  const okBi = (a, b) => {
    if (!a || !b || _MEM_EDGE_STOP.has(a) || _MEM_EDGE_STOP.has(b) || /^\d+$/.test(a) || /^\d+$/.test(b)) return false;
    if (hidden && (hidden.has(a) || hidden.has(b))) return false;
    if ((WORD_STOP.has(a) || _wordLabelSet.has(a)) && (WORD_STOP.has(b) || _wordLabelSet.has(b))) return false;
    const joined = memJoin([a, b]);
    if (hidden && hidden.has(joined)) return false;
    return joined;
  };
  const tallyText = (text, map) => {
    let n = 0;
    for (const clause of memTokens(text)) {
      for (let i = 0; i < clause.length; i++) {
        const w = clause[i];
        if (okUni(w)) { map.set(w, (map.get(w) || 0) + 1); n++; }
        if (i > 0) {
          const bi = okBi(clause[i - 1], w);
          if (bi) { map.set(bi, (map.get(bi) || 0) + 1); n++; }
        }
      }
    }
    return n;
  };
  const bg = new Map();
  let bgTok = 0;
  const step = Math.max(1, Math.floor(N / 1600));
  for (let i = 0; i < N; i += step) {
    const m = msgs[i];
    if (!_memSaid(m) || m.isDeleted || !m.text) continue;
    const k = model.msgDay[i] - d0;
    if (k < 0 || k >= D || model.hid[k] || inBurst[k]) continue;
    bgTok += tallyText(m.text, bg);
  }
  for (const b of bursts) {
    const cur = new Map();
    let curTok = 0;
    for (let d = b.from; d <= b.to; d++) {
      const k = d - d0;
      if (k < 0 || k >= D || model.hid[k]) continue;
      for (let i = model.first[k]; i >= 0 && i < N && model.msgDay[i] === d; i++) {
        const m = msgs[i];
        if (!_memSaid(m) || m.isDeleted || !m.text) continue;
        curTok += tallyText(m.text, cur);
      }
    }
    if (!curTok || !bgTok) { b.topics = []; continue; }
    const scored = [];
    for (const [tok, k11] of cur) {
      if (k11 < 2) continue;
      const k12 = bg.get(tok) || 0;
      if ((k11 / curTok) <= 1.4 * (k12 / bgTok)) continue;
      const g2 = memLLR(k11, k12, Math.max(0, curTok - k11), Math.max(0, bgTok - k12));
      if (g2 < 4) continue;
      scored.push({ tok, g2: tok.includes(' ') ? g2 * 1.1 : g2 });
    }
    scored.sort((a, b2) => b2.g2 - a.g2);
    const picked = [];
    for (const c of scored) {
      if (picked.some(p => p.includes(c.tok) || c.tok.includes(p))) continue;
      picked.push(c.tok);
      if (picked.length >= 2) break;
    }
    b.topics = picked;
  }
}

/* On this day: the same date in each earlier year (Feb 29 → Feb 28), or the
   nearest day within ±3 that has messages (±`reach`: Today widens to the
   whole week when the date itself has nothing — 2026-12-03). O(years · reach). */
function memOnThisDay(model, today, reach) {
  const offs = [0];
  for (let k = 1; k <= (reach || 3); k++) offs.push(-k, k);
  const out = [];
  if (!model.D) return out;
  const mo = today.getMonth(), da = today.getDate(), yNow = today.getFullYear();
  const [yFirst] = _memYMD(model.d0);
  for (let y = yNow - 1; y >= yFirst; y--) {
    const dd = (mo === 1 && da === 29 && new Date(y, 1, 29).getMonth() !== 1) ? 28 : da;
    const target = _memDayNo(y, mo, dd);
    // A date the reader asked not to be shown is skipped — not replaced by
    // a day next to it.
    if (target >= model.d0 && target <= model.d1 && model.muted[target - model.d0]) continue;
    let found = null;
    for (const off of offs) {
      const n = target + off - model.d0;
      if (n >= 0 && n < model.D && model.muted[n]) break;      // the reader hid a day near this date: none (S3)
      if (n < 0 || n >= model.D || !model.said[n] || model.hid[n]) continue;
      found = { y, day: target + off, offset: off, n: model.said[n], ago: yNow - y };
      break;
    }
    if (found) out.push(found);
  }
  return out;
}
/* Up to `max` things said on a day, in order, skipping hidden memories. */
function memDayItems(model, day, max) {
  const out = [];
  const k = day - model.d0;
  if (k < 0 || k >= model.D) return out;
  for (let i = model.first[k]; i >= 0 && i < model.N && model.msgDay[i] === day && out.length < max; i++) {
    const m = state.messages[i];
    if (!_memSaid(m) || m.isDeleted || (model.hidFp.size && model.hidFp.has(state.fps[i]))) continue;
    if (!m.text && !m.attachment && !kindPreview(m)) continue;
    out.push(i);
  }
  return out;
}

/* ---- "Our words" — what is distinctive, not what is common ----
   Tokens: Latin and other alphabets by a Unicode word regex; Chinese (and
   any text with Han characters) by the browser's own Intl.Segmenter — no
   dictionary download. Text is split at punctuation first, so phrases
   never run across a sentence. Three passes over one token stream:
     1  tokenise every message once (in slices) and count single words;
     2  count 2- and 3-word phrases only when every word in them occurs at
        least 3 times (the Apriori bound: a phrase can't be more frequent
        than its rarest word) — this keeps the phrase table small;
     3  for phrases seen ≥ 5 times (1–3 words), count them per year and
        per person, and single words per month.
   Scores — Dunning's log-likelihood ratio G² (1993):
     "keeps coming back": multi-word phrases, G² of the words occurring
        together vs. by chance in this chat, seen in ≥ 3 different months;
     a year / a person: G² of the phrase in that part vs. the rest of the
        chat, over-represented only.
   O(T) time for T tokens plus O(V log V) for the rankings; the tables are
   dropped once the short result lists are made. */
const _MEM_EDGE_STOP = new Set(['the','a','an','and','or','but','if','of','at','by','for','with','to','in','on','is','are','was','were','be','been','being','do','does','did','has','have','had','am','as','from','so','than','then','that','this','these','those','it','its','into','onto','about','also','just','very','too',
  '的','了','是','在','和','也','就','都','吗','呢','吧','啊','哦','呀','嗯','着','过','地','得','与','及','并']);
const _MEM_URL = /https?:\/\/\S+|www\.\S+/gi;
const _MEM_CLAUSE = /[.,!?;:，。！？；：、…"“”()（）\[\]【】{}<>《》\n\r\t|\/\\~*_#@=+]+/;
const _MEM_HAN = /[㐀-鿿豈-﫿]/;
const _MEM_WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}'’]*/gu;
let _memSeg;
function _memSegmenter() {
  if (_memSeg === undefined) { try { _memSeg = new Intl.Segmenter('zh', { granularity: 'word' }); } catch (_) { _memSeg = null; } }
  return _memSeg;
}
/* One message → clauses of lower-cased tokens. */
function memTokens(text) {
  const out = [];
  const seg = _memSegmenter();
  // The two replaces only when there is something to replace: most messages
  // have no link and no ’, and the replaces were a good part of the 231 ms
  // tokenising takes at 123k (profile, 2026-11-27). Same tokens either way.
  // (Lower-cased first: the link pattern ignores case, so the result is the
  // same, and the check below needs no case of its own.)
  let s = text.toLowerCase();
  if (s.indexOf('http') >= 0 || s.indexOf('www.') >= 0) s = s.replace(_MEM_URL, ' ');
  if (s.indexOf('’') >= 0) s = s.replace(/’/g, "'");
  for (const part of s.split(_MEM_CLAUSE)) {
    if (!part.trim()) continue;
    const toks = [];
    if (seg && _MEM_HAN.test(part)) { for (const g of seg.segment(part)) if (g.isWordLike) toks.push(g.segment); }
    else { _MEM_WORD.lastIndex = 0; let w; while ((w = _MEM_WORD.exec(part))) toks.push(w[0]); }
    if (toks.length) out.push(toks);
  }
  return out;
}
/* Words joined back for display/search: no space between Han characters. */
function memJoin(words) {
  let s = '';
  for (const w of words) s += (s && !(_MEM_HAN.test(s[s.length - 1]) && _MEM_HAN.test(w[0])) ? ' ' : '') + w;
  return s;
}
/* G² for a 2×2 table [[k11,k12],[k21,k22]]. */
function memLLR(k11, k12, k21, k22) {
  const xlx = x => (x > 0 ? x * Math.log(x) : 0);
  const n = k11 + k12 + k21 + k22;
  return 2 * (xlx(k11) + xlx(k12) + xlx(k21) + xlx(k22) + xlx(n)
    - xlx(k11 + k12) - xlx(k21 + k22) - xlx(k11 + k21) - xlx(k12 + k22));
}
/* "Our words" — delegates to the unified MemCore Worker engine (45-mem-core.js). */
function memWords() {
  const gen = dataGen();
  if (_mem.words && _mem.wordsGen === gen) return Promise.resolve(_mem.words);
  if (_mem.job && _mem.jobGen === gen) return _mem.job;
  _mem.jobGen = gen; _mem.pct = 0;
  _mem.job = _memBuildWords(gen).then(r => {
    if (_mem.jobGen === gen) _mem.job = null;
    if (r && gen === dataGen()) { _mem.words = r; _mem.wordsGen = gen; }
    return r;
  }).catch(e => {
    // Not swallowed: the page says it failed and offers to try again (S5).
    console.error('[memories] Our words failed', e);
    if (_mem.jobGen === gen) { _mem.job = null; _mem.wordsError = gen; }
    return null;
  });
  return _mem.job;
}
async function _memBuildWords(gen) {
  const mc = await memCore();
  if (!mc && gen === dataGen() && _mc.errorGen === gen) throw new Error('the word engine failed');   // the page offers to try again
  if (!mc || gen !== dataGen()) return null;
  _mem.pct = 100;
  // Upgrade burst topic labels on the current model to unified MemCore topics
  const model = _mem.model;
  if (model && _mem.gen === gen) memLabelBursts(model);
  // The shared list is always the whole chat's; the language pill on Our
  // words filters that page only (memWordsShown), never Today or Story (M14).
  return mc.toMemWords('all');
}
/* What Our words shows: the shared list, or MemCore's view in one language
   when a language pill is on (cached per data generation and language). */
function memWordsShown() {
  const w = memWordsReady();
  const lang = _mem.wordsLang || 'all';
  if (!w || lang === 'all') return w;
  const mc = typeof memCoreReady === 'function' ? memCoreReady() : null;
  if (!mc) return w;
  const gen = dataGen();
  if (!_mem.wordsLangView || _mem.wordsLangView.gen !== gen || _mem.wordsLangView.lang !== lang) _mem.wordsLangView = { gen, lang, w: mc.toMemWords(lang) };
  return _mem.wordsLangView.w;
}

/* ---- Memories UI ----
   The overlay that used to be "Chat analytics": a page list on the left (a
   row of tabs on a phone) and one page at a time. Pages are HTML strings
   built from escaped values; one delegated click handler serves them all.
   Analytics live on as the "Numbers" page; Rewind moved to "Today". */
const MEM_PAGES = ['today', 'story', 'words', 'days', 'collections', 'people', 'numbers', 'keepsake'];
const _MEM_ICON = { today: 'sun', story: 'book', words: 'words', days: 'calendar', collections: 'gallery', people: 'people', numbers: 'numbers', keepsake: 'keepsake' };
function memPageLabel(p) {
  switch (p) {
    case 'today': return t('mem.nav.today');
    case 'story': return t('mem.nav.story');
    case 'words': return t('mem.nav.words');
    case 'days': return t('mem.nav.days');
    case 'collections': return t('mem.nav.collections');
    case 'people': return t('mem.nav.people');
    case 'numbers': return t('mem.nav.numbers');
    default: return t('mem.nav.keepsake');
  }
}
function memPages() { return MEM_PAGES.filter(p => p !== 'people' || (isGroupChat() && state.senders.length >= 3)); }
const _ME = s => escapeHtml(s == null ? '' : String(s));
function memSnippet(m, max) {
  if (!m) return '';
  // A poll, place or contact reads as WhatsApp shows it, not as the raw line.
  const k = m.kind !== 'text' ? kindPreview(m) : null;
  if (k) return truncateText(k, max);
  const own = memOwnText(m);
  if (own) return truncateText(own, max);
  // A photo, video, voice message or sticker reads as WhatsApp's own preview does ("📷 Photo"),
  // never as its file's name (2026-12-15); a document keeps its name, which says what it is.
  const mt = m.attachment ? memMediaType(m) : null;
  const ps = { photo: ['📷', 'ps.photo'], video: ['🎥', 'ps.video'], audio: ['🎤', 'ps.voice'], sticker: ['', 'ps.sticker'] }[mt];
  if (ps) return (ps[0] ? ps[0] + ' ' : '') + t(ps[1]);
  if (m.attachment) return '📎 ' + displayFileName(m.attachment);
  return '';
}
function memIsKept(i) { return !!(state.chatMeta && state.chatMeta.bookmarks && state.chatMeta.bookmarks[i]); }
function memKeepBtn(i) {
  const on = memIsKept(i);
  const label = t(on ? 'mem.keepOff' : 'mem.keepOn');
  return `<button type="button" class="mem-keep${on ? ' on' : ''}" data-mem-keep="${i}" aria-pressed="${on}" title="${_ME(label)}" aria-label="${_ME(label)}">${icon('heart')}</button>`;
}
function memHideBtn(attr, value, labelKey) {
  const label = t(labelKey);
  return `<button type="button" class="mem-x" ${attr}="${_ME(value)}" title="${_ME(label)}" aria-label="${_ME(label)}">${icon('close')}</button>`;
}
/* A file in a memory, shown as it looks (2026-11-29, Lai: "can these show a
   preview?" — the first sticker, video, GIF and voice message read as file
   names). A photo or sticker is its picture; a video plays in place (a GIF,
   which WhatsApp exports as .mp4, loops silently, as in WhatsApp); a voice
   message gets ▶. Nothing is read from the export until it scrolls into
   view (memHydrate); a voice message only when ▶ is pressed. '' when the
   export doesn't hold the file. */
function memMediaPreview(m, cls) {
  const fn = m && m.attachment;
  if (!fn || !hasMedia(fn)) return '';
  const mt = memMediaType(m), name = _ME(displayFileName(fn));
  if (mt === 'photo') return `<img class="${cls}" alt="" data-mem-src="${escapeHtml(fn)}" data-mem-photo="${_ME(fn)}">`;
  if (mt === 'sticker') return `<img class="${cls} mem-sticker" alt="${name}" data-mem-src="${escapeHtml(fn)}" data-mem-full="1">`;
  if (mt === 'video') {
    const gif = /-GIF-|\.gif$/i.test(fn);
    return `<video class="${cls} mem-video" playsinline preload="metadata" ${gif ? 'muted loop autoplay' : 'controls'} data-mem-video="${_ME(fn)}" aria-label="${name}"></video>`;
  }
  if (mt === 'audio') return `<span class="mem-voice"><button type="button" class="mem-play" data-mem-play="${_ME(fn)}" aria-label="${_ME(t('mem.col.play'))}">${icon('play')}</button><span class="mem-dim">${_ME(t('mem.voiceMsg'))}</span></span>`;
  return '';
}
/* A caption that only repeats the file's name says nothing new. */
function memOwnText(m) {
  const tx = (m.text || '').trim();
  return tx && !(m.attachment && (tx === m.attachment || tx === displayFileName(m.attachment))) ? tx : '';
}
/* One message as a small bubble (with ♡). */
function memBubble(i, max, noKeep) {
  const m = state.messages[i];
  const me = m.sender === state.myName;
  let inner = '';
  if (isGroupChat() && !me) inner += `<div class="mem-b-who" style="--sh-label:${_ME(getSenderColors(m.sender).label)};--sh-label-light:${_ME(getSenderColors(m.sender).labelLight)}">${_ME(getResolvedDisplayName(m.sender) || m.sender || '')}</div>`;
  const mt = memMediaType(m), own = memOwnText(m);
  const pv = memMediaPreview(m, 'mem-b-img');
  if (pv) inner += pv;
  else if (mt && !own) {
    const ic = mt === 'audio' ? 'mic' : mt === 'video' ? 'film' : mt === 'photo' || mt === 'sticker' ? 'camera' : 'doc';
    inner += `<div class="mem-b-media">${icon(ic)} ${_ME(m.attachment ? displayFileName(m.attachment) : t('mem.notInExport'))}</div>`;
  }
  const kp = !m.attachment ? kindPreview(m) : null;
  if (kp && m.kind !== 'text') inner += `<div class="mem-b-media">${_ME(kp)}</div>`;
  else if (own) inner += `<div class="mem-b-text">${_ME(truncateText(own, max || 280))}</div>`;
  inner += `<div class="mem-b-time">${_ME(formatTime(m.time))}</div>`;
  return `<div class="mem-row ${me ? 'me' : 'them'}"><div class="mem-b" data-mem-go="${i}" tabindex="0" role="button">${inner}</div>${noKeep ? '' : memKeepBtn(i)}</div>`;
}
function memNMsgs(n) { return n === 1 ? t('mem.nMsg1') : t('mem.nMsgs', { n: n.toLocaleString() }); }
function memSubtitle() {
  const model = memModel();
  if (!model.D) return '';
  let s = t('mem.sub', { from: memDayLabel(model.d0), to: memDayLabel(model.d1) });
  if (state.combineReport) s += ' · ' + t('mem.subCombined');
  return s;
}

function renderMemNav() {
  const nav = $('mem-nav');
  nav.replaceChildren();
  for (const p of memPages()) {
    if (p === 'numbers') nav.appendChild(_corrEl('div', 'mem-nav-sep'));
    const b = _corrEl('button', 'mem-nav-btn');
    b.type = 'button';
    b.dataset.memPage = p;
    if (p === _mem.page) b.setAttribute('aria-current', 'page');
    const ic = _corrEl('span', 'mem-nav-ic');
    ic.appendChild(iconEl(_MEM_ICON[p]));
    b.appendChild(ic);
    b.appendChild(_corrEl('span', null, memPageLabel(p)));
    nav.appendChild(b);
  }
}
function memAnimatePage(body) {
  if (!body || typeof motionCascade !== 'function') return;
  motionCascade(body, 8);
  if (typeof motionStagger === 'function') {
    motionStagger(body, '.st-facts > .st-tile, .mem-ch-list > .mem-chap, .mem-months > .mem-month, .mem-otd-grid > .mem-otd, .mem-wcols > .mem-wcol, .mem-people > .mem-person, .an-charts-grid > .an-card', 10);
  }
}
function memShowPage(p) {
  const body = $('an-body');
  _mem.scroll[_mem.page] = body.scrollTop;
  const pages = memPages(), was = pages.indexOf(_mem.page);
  _mem.page = p;
  renderMemNav();
  renderMemPage();
  if (was >= 0 && was !== pages.indexOf(p)) memAnimatePage(body);
  body.scrollTop = _mem.scroll[p] || 0;
  const cur = $('mem-nav').querySelector('[aria-current="page"]');
  if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function renderMemPage() {
  const body = $('an-body');
  if (!memPages().includes(_mem.page)) _mem.page = 'today';
  const p = _mem.page;
  if (p === 'numbers' && !numbersStep(16)) {
    // Not counted yet: "computing" (or the page as it is, after a correction) until it is.
    if (body.dataset.page !== p) body.innerHTML = '<div class="an-loading">' + _ME(t('analytics.computing')) + '</div>';
    else if (!body.querySelector('.an-loading')) body.setAttribute('aria-busy', 'true');   // the old numbers, dimmed
    body.dataset.page = p;
    numbersWhenReady();
    yrResume();
    return;
  }
  body.dataset.page = p;
  body.removeAttribute('aria-busy');
  _memFills = new Map();
  body.innerHTML = p === 'today' ? memPageToday()
    : p === 'story' ? memPageStory()
    : p === 'words' ? memPageWords()
    : p === 'days' ? memPageDays()
    : p === 'collections' ? memPageCollections()
    : p === 'people' ? memPagePeople()
    : p === 'numbers' ? renderAnalytics()
    : memPageKeepsake();
  if (p === 'today') setupRewindHandlers();
  memFillNear();
  memHydrate(p === 'keepsake');
  yrResume();
  memLearnPhotoLooks();
}
/* Re-render a page once "Our words" is ready — if the reader is still on it. */
function memWhenWords(page) {
  const gen = dataGen();
  // Failed for this chat as it is: the page stays without the words. Asking again redrew it,
  // which asked again, for ever; "try again" on Our words clears the mark.
  if (_mem.waiting === page + gen || _mem.wordsError === gen) return;
  _mem.waiting = page + gen;
  memWords().then(w => {
    _mem.waiting = '';
    if ((!w && _mem.wordsError !== gen) || gen !== dataGen() || _mem.page !== page || !$('analytics').classList.contains('open')) return;
    const body = $('an-body'), y = body.scrollTop;
    renderMemPage();
    body.scrollTop = y;
  });
}
/* The words if they can be had now, else null. The engine's result is taken at once when it
   is there (2026-12-22: the page was drawn without them, then all of it again a moment
   later — Story of a 25-year chat twice, 0.5 s each). */
function memWordsReady() {
  const gen = dataGen();
  if (_mem.words && _mem.wordsGen === gen) return _mem.words;
  const mc = memCoreReady();
  if (!mc) return null;
  if (_mem.model && _mem.gen === gen) memLabelBursts(_mem.model);
  _mem.wordsGen = gen;
  return _mem.words = mc.toMemWords('all');
}

/* Photos load as they scroll into view (zip exports extract on demand). */
let _memIO = null;
function _memLoadImg(img) {
  if (img.tagName === 'VIDEO') {
    const fn = img.dataset.memVideo;
    if (!fn || img.getAttribute('src')) return Promise.resolve();
    return (getMediaUrl(fn) ? Promise.resolve(getMediaUrl(fn)) : getMediaUrlAsync(fn)).then(u => { if (u) img.src = u; else img.classList.add('mem-missing'); });
  }
  const fn = img.dataset.memSrc;
  if (!fn || img.getAttribute('src')) return Promise.resolve();
  const full = img.dataset.memFull ? (getMediaUrl(fn) ? Promise.resolve(getMediaUrl(fn)) : getMediaUrlAsync(fn)) : getPreviewUrl(fn);
  return full.then(v => { if (v) img.src = v; else img.classList.add('mem-missing'); });
}
/* ---- Drawn when near (2026-12-22) ----
   25 years are 9,100 squares on Days and 9,000 little bars on Story; laying them all out
   froze the page 0.25–0.45 s each time it opened, though a screen shows two or three
   years. A part whose size does not depend on what is in it (a year's grid keeps its
   viewBox, a month's bars their 28 px) is put down empty with data-mem-fill="key" and
   filled when it comes within 400 px — what is on the screen before it is painted — so
   nothing ever moves. Printing fills all; a day jumped to fills its year (memPeek).
   Opening costs O(what is seen), not O(days). */
let _memFills = new Map(), _memFillIO = null;
function memFillEl(el) {
  const f = _memFills.get(el.dataset.memFill);
  el.removeAttribute('data-mem-fill');
  if (f) el.innerHTML = f();
}
function memFillAll() { $('an-body').querySelectorAll('[data-mem-fill]').forEach(memFillEl); }
window.addEventListener('beforeprint', memFillAll);
function memFillNear() {
  const body = $('an-body'), els = body.querySelectorAll('[data-mem-fill]');
  if (_memFillIO) { _memFillIO.disconnect(); _memFillIO = null; }
  if (!els.length) return;
  if (typeof IntersectionObserver !== 'function') { memFillAll(); return; }
  requestAnimationFrame(() => {
    // Look first, then fill: one layout, not one per part.
    const box = body.getBoundingClientRect(), now = [];
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.top > box.bottom) break;
      if (r.bottom >= box.top && el.dataset.memFill !== undefined && el.isConnected) now.push(el);
    }
    now.forEach(memFillEl);
  });
  const io = _memFillIO = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); if (e.target.dataset.memFill !== undefined) memFillEl(e.target); }
  }, { root: body, rootMargin: '400px 0px' });
  els.forEach(el => io.observe(el));
}
function memHydrate(all) {
  const body = $('an-body');
  const imgs = body.querySelectorAll('img[data-mem-src], video[data-mem-video]');
  if (_memIO) _memIO.disconnect();
  if (all || typeof IntersectionObserver !== 'function') return Promise.all([...imgs].map(_memLoadImg));
  _memIO = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) { _memIO.unobserve(e.target); _memLoadImg(e.target); }
  }, { root: body, rootMargin: '600px' });
  imgs.forEach(i => _memIO.observe(i));
  return Promise.resolve();
}

/* ---------- Today ---------- */
const _MEM_FIRST_ICON = { message: 'chat', photo: 'camera', video: 'film', voice: 'mic', sticker: 'sticker', document: 'doc', call: 'phone', videoCall: 'video', location: 'place', link: 'link', poll: 'poll', contact: 'contact' };
function memFirstLabel(k) {
  switch (k) {
    case 'message': return t('mem.first.message');
    case 'photo': return t('mem.first.photo');
    case 'video': return t('mem.first.video');
    case 'voice': return t('mem.first.voice');
    case 'sticker': return t('mem.first.sticker');
    case 'document': return t('mem.first.document');
    case 'call': return t('mem.first.call');
    case 'videoCall': return t('mem.first.videoCall');
    case 'location': return t('mem.first.location');
    case 'link': return t('mem.first.link');
    case 'poll': return t('mem.first.poll');
    default: return t('mem.first.contact');
  }
}
function memMilestoneLabel(x) {
  const n = x.n.toLocaleString();
  if (x.type === 'said') return t('mem.ms.said', { n });
  if (x.type === 'photos') return t('mem.ms.photos', { n });
  return x.n === 1 ? t('mem.ms.oneYear') : t('mem.ms.years', { n });
}
function memBurstLabel(b) {
  return b.from === b.to ? memDayLabel(b.from) : t('mem.range', { from: memDayLabel(b.from), to: memDayLabel(b.to) });
}
/* "How many times" said one way everywhere: one decimal below 10, whole from
   10 — and 9.97 is "10", never "10.0" beside an "11" (2026-12-16). */
function memTimes(r) {
  const s = r >= 10 ? String(Math.round(r)) : r.toFixed(1);
  return s === '10.0' ? '10' : s;
}
function memBurstChip(b, withHide) {
  const sub = t('mem.burstSub', { n: b.msgs.toLocaleString(), x: memTimes(b.ratio) });
  const topicsHtml = b.topics && b.topics.length
    ? ' · ' + b.topics.map(tp => `<span class="mem-burst-topics" data-mem-topic="${_ME(tp)}">${_ME(tp)}</span>`).join(' · ')
    : '';
  return `<span class="mem-chip-wrap"><button type="button" class="mem-chip" data-mem-day="${b.from}">${icon('sparkle')} <b>${_ME(memBurstLabel(b))}</b>${topicsHtml} <span class="mem-dim">· ${_ME(sub)}</span></button>` +
    (withHide ? memHideBtn('data-mem-hide-day', _memIso(b.from), 'mem.hideDay') : '') + '</span>';
}
function memPageToday() {
  const model = memModel();
  const today = _mem.otd || new Date();
  const dateLabel = new Intl.DateTimeFormat(_memLocale(), { month: 'long', day: 'numeric' }).format(today);
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  // Today's memory first: a different real moment every morning (38-memories-daily.js).
  const daily = _mem.otd ? '' : memDailyCard();
  let h = daily ? `<div class="mem-head"><h2>${_ME(t('mem.daily.title'))}</h2></div>${daily}` : '';
  // December and January: the year that is ending (or just ended), as a story.
  const now = new Date(), ry = now.getMonth() === 11 ? now.getFullYear() : now.getMonth() === 0 ? now.getFullYear() - 1 : null;
  if (!_mem.otd && ry != null && model.years.some(y => y.y === ry && y.said)) h += `<div class="mem-chips mem-yr-strip"><button type="button" class="mem-chip mem-yr-btn" data-mem-year="${ry}">${icon('play')} <b>${_ME(t('yr.title', { y: ry }))}</b> <span class="mem-dim">· ${_ME(t('yr.stripSub'))}</span></button></div>`;
  h += `<div class="mem-head"><h2>${_ME(t(_mem.otd ? 'mem.otd.titleOther' : 'mem.otd.title', { date: dateLabel }))}</h2>` +
    `<label class="mem-otd-pick">${_ME(t('mem.otd.another'))} <input type="date" id="mem-otd-date" value="${iso}"></label></div>`;
  let list = memOnThisDay(model, today);
  if (!list.length) list = memOnThisDay(model, today, 7);      // nothing on the date: the same week
  if (!list.length) h += `<div class="mem-empty">${_ME(t('mem.otd.none'))}</div>`;
  else {
    h += '<div class="mem-otd-grid">';
    for (const e of list) {
      const items = memDayItems(model, e.day, 6);
      h += `<div class="an-card mem-otd">${memHideBtn('data-mem-hide-day', _memIso(e.day), 'mem.hideDay')}`;
      h += `<div class="mem-otd-when"><b>${_ME(t(e.ago === 1 ? 'mem.otd.yearAgo' : 'mem.otd.yearsAgo', { n: e.ago }))}</b> · ${_ME(memDayLabel(e.day, true))} · ${_ME(memNMsgs(e.n))}</div>`;
      if (e.offset) h += `<div class="mem-hint">${_ME(t(e.offset > 0 ? 'mem.otd.later' : 'mem.otd.earlier', { n: Math.abs(e.offset) }))}</div>`;
      h += '<div class="mem-bubbles">' + items.map(i => memBubble(i)).join('') + '</div>';
      h += `<div class="mem-acts"><button type="button" class="mem-link" data-mem-day="${e.day}">${_ME(t('mem.openDay'))} →</button>` +
        `<button type="button" class="mem-link mem-ai" data-mem-ai-day="${e.day}">${_ME(t('ai.fromDay'))}</button></div></div>`;
    }
    h += '</div>';
  }
  // What never changes (firsts, milestones, important days) folds under one
  // heading, open or closed as this reader left it.
  let glance = true;
  try { glance = localStorage.getItem('wa-mem-glance') !== '0'; } catch (_) { /* no storage: open */ }
  h += `<details class="mem-glance"${glance ? ' open' : ''}><summary>${_ME(t('mem.glance'))}</summary>`;
  if (model.firsts.length) {
    h += `<h3 class="mem-h3">${_ME(t('mem.firsts'))}</h3><div class="mem-firsts">`;
    for (const f of model.firsts) {
      const m = state.messages[f.idx];
      const who = getResolvedDisplayName(m.sender) || m.sender || '';
      const photo = ['photo', 'video', 'sticker', 'voice'].includes(f.key) ? memMediaPreview(m, 'mem-first-img') : '';
      h += `<div class="an-card mem-first" data-mem-go="${f.idx}"><div class="mem-first-ic">${icon(_MEM_FIRST_ICON[f.key])}</div>` +
        `<div class="mem-first-body"><button type="button" class="mem-open" data-mem-go="${f.idx}">${_ME(memFirstLabel(f.key))}</button><div class="mem-dim">${_ME(memDayLabel(model.msgDay[f.idx]))}${who ? ' · ' + _ME(who) : ''}</div>` +
        `${photo}${photo && !memOwnText(m) ? '' : `<div class="mem-first-text">${_ME(photo ? truncateText(memOwnText(m), 120) : memSnippet(m, 120))}</div>`}</div>${memKeepBtn(f.idx)}</div>`;
    }
    h += '</div>';
  }
  if (model.milestones.length) {
    h += `<h3 class="mem-h3">${_ME(t('mem.milestones'))}</h3><div class="mem-chips">`;
    for (const x of model.milestones) {
      const attr = x.idx >= 0 ? `data-mem-go="${x.idx}"` : (model.said[x.day - model.d0] ? `data-mem-day="${x.day}"` : 'disabled');
      h += `<button type="button" class="mem-chip" ${attr}><b>${_ME(memMilestoneLabel(x))}</b> <span class="mem-dim">· ${_ME(memDayLabel(x.day))}</span></button>`;
    }
    h += '</div>';
  }
  if (model.bursts.length) {
    h += `<h3 class="mem-h3">${_ME(t('mem.important'))}</h3><div class="mem-chips">`;
    for (const b of model.bursts.slice(0, 3)) h += memBurstChip(b, true);
    h += `<button type="button" class="mem-link" data-mem-page="days">${_ME(t('mem.allImportant'))} →</button></div>`;
  }
  h += '</details>';
  h += `<div class="an-card" id="an-rewind-card"><div class="an-rewind-header"><h4 style="margin-bottom:0">${_ME(t('analytics.rewind'))}</h4>` +
    `<button class="an-rewind-shuffle" id="an-rewind-shuffle">${icon('shuffle')} ${_ME(t('analytics.rewindShuffle'))}</button></div>` +
    `<div id="an-rewind-body">${buildRewindBodyHTML()}</div></div>`;
  h += `<p class="mem-note">${_ME(t('mem.gentleNote'))}</p>`;
  return h;
}

/* ---------- Story ---------- */
/* "1971–2022: no messages" — the line that stands for years with nothing in them. */
function memGapYears(from, to) { return from === to ? t('mem.gapYear', { y: from }) : t('mem.gapYears', { from, to }); }
function memPageStory() {
  const model = memModel();
  const w = memWordsReady();
  if (!w) memWhenWords('story');
  let h = `<div class="mem-head"><h2>${_ME(t('mem.story.title'))}</h2></div><p class="mem-lead">${_ME(t('mem.story.lead'))}</p>`;
  if (!model.D) return h + `<div class="mem-empty">${_ME(t('mem.nothing'))}</div>`;
  // A year with no message and nothing hidden is one line, as on Days: a clock
  // once set to 1970, or a damaged date, drew decades of empty month cards
  // (33,600 for one file, 4 s — test:fuzz). Runs of such years share a line.
  const shownYears = model.years.filter(y => y.said || y.months.some(m => m.hiddenMsgs));
  if (shownYears.length > 1) h += '<div class="mem-tabs">' + shownYears.map(y => `<button type="button" class="mem-tab" data-mem-scroll="mem-y-${y.y}">${y.y}</button>`).join('') + '</div>';
  h += memChaptersHTML();
  const burstAt = new Map();
  for (const b of model.bursts) { const [y, mo] = _memYMD(b.from); burstAt.set(y * 12 + mo, b); }
  const picks = memStoryPicks(model);
  let prevY = null;
  for (const y of shownYears) {
    if (prevY !== null && y.y > prevY + 1) h += `<div class="mem-cal-gap mem-dim">${_ME(memGapYears(prevY + 1, y.y - 1))}</div>`;
    prevY = y.y;
    h += `<section class="mem-year" id="mem-y-${y.y}"><div class="mem-year-head"><div class="mem-year-n">${y.y}</div>` +
      `<div class="mem-dim">${_ME(memNMsgs(y.said) + ' · ' + (y.photos === 1 ? t('day.photo1') : t('day.photos', { n: y.photos.toLocaleString() })))}</div>` +
      (y.said ? `<button type="button" class="mem-chip mem-yr-btn" data-mem-year="${y.y}">${icon('play')} ${_ME(t('yr.title', { y: y.y }))}</button>` : '') + '</div><div class="mem-months">';
    for (const mon of y.months) h += memMonthCard(model, mon, w, burstAt.get(mon.y * 12 + mon.mo), picks.get(mon.k));
    h += '</div></section>';
  }
  return h;
}
/* A month's sparkline: one bar per day. */
function memMonthBars(model, mon) {
  const a = _memDayNo(mon.y, mon.mo, 1), b = _memDayNo(mon.y, mon.mo + 1, 1);
  let max = 1;
  for (let n = a; n < b; n++) { const k = n - model.d0; if (k >= 0 && k < model.D && model.said[k] > max) max = model.said[k]; }
  let bars = '';
  for (let n = a; n < b; n++) {
    const k = n - model.d0, v = k >= 0 && k < model.D ? model.said[k] : 0;
    bars += `<i style="height:${v ? Math.max(8, Math.round(v / max * 100)) : 2}%"></i>`;
  }
  return bars;
}
function memMonthCard(model, mon, w, burst, pick) {
  pick = pick || { q: mon.quoteIdx, p: mon.photoIdx, lens: null, pinned: false };
  const label = memMonthLabel(mon.y, mon.mo);
  if (!mon.said) {
    if (mon.hiddenMsgs) return `<div class="mem-month mem-hidden"><div class="mem-month-h">${_ME(label)} <span>${_ME(t('mem.hiddenByYou'))}</span></div></div>`;
    return `<div class="mem-month mem-quiet"><div class="mem-month-h">${_ME(label)} <span>—</span></div></div>`;
  }
  _memFills.set('m' + mon.k, () => memMonthBars(model, mon));
  const go = pick.q >= 0 ? pick.q : model.first[mon.busiest - model.d0];
  let h = `<div class="mem-month" data-mem-go="${go}"><div class="mem-month-h"><button type="button" class="mem-open" data-mem-go="${go}">${_ME(label)}</button> <span>${mon.said.toLocaleString()}</span></div>`;
  h += `<div class="mem-spark" aria-hidden="true" data-mem-fill="m${mon.k}"></div>`;
  const word = w && w.monthWord.get(mon.k);
  if (word) h += `<div class="mem-month-w">${_ME(t('mem.story.word'))} <b>${_ME(word)}</b></div>`;
  if (pick.p >= 0) {
    const f = state.messages[pick.p].attachment;
    if (hasMedia(f)) h += `<img class="mem-month-img" alt="" data-mem-src="${escapeHtml(f)}" data-mem-photo="${_ME(f)}">`;
  }
  if (pick.q >= 0) {
    const lens = pick.pinned ? t('mem.story.pinned') : pick.lens === 'date' ? t('mem.story.lensDate', { date: memDayLabel(model.msgDay[pick.q]) })
      : pick.lens === 'first' ? t('mem.story.lensFirst', { what: memFirstLabel(pick.firstKey) }) : pick.lens === 'busy' ? t('mem.story.lensBusy') : '';
    if (lens) h += `<div class="mem-month-lens">${_ME(lens)}</div>`;
    const pinLabel = t(pick.pinned ? 'mem.story.unpin' : 'mem.story.pin');
    h += `<div class="mem-month-q"><span class="mem-month-qt">“${_ME(truncateText(state.messages[pick.q].text, 110))}”</span><span class="mem-month-qa">` +
      `<button type="button" class="mem-x mem-pin${pick.pinned ? ' on' : ''}" data-mem-pin="${_ME(memMonthKey(mon))}" data-mem-pin-idx="${pick.q}" aria-pressed="${pick.pinned}" title="${_ME(pinLabel)}" aria-label="${_ME(pinLabel)}">${icon('pin')}</button>` +
      `${memHideBtn('data-mem-hide-idx', pick.q, 'corr.rewindHide')}</span></div>`;
  }
  const extra = [];
  // The icons are decorative; a screen reader hears what they stand for.
  const said = k => `<span class="sr-only">${_ME(t(k))}: </span>`;
  if (burst) {
    const topicHtml = burst.topics && burst.topics.length
      ? ` · <span class="mem-burst-topics" data-mem-topic="${_ME(burst.topics[0])}">${_ME(burst.topics[0])}</span>`
      : '';
    extra.push(`<span class="mem-imp">${icon('sparkle')}${said('mem.important')} ${_ME(memDayLabel(burst.from))}${topicHtml}</span>`);
  }
  if (mon.photos) extra.push(icon('camera') + said('gallery.photos') + ' ' + mon.photos.toLocaleString());
  if (mon.voice) extra.push(icon('mic') + said('gallery.audio') + ' ' + mon.voice.toLocaleString());
  if (extra.length) h += `<div class="mem-month-x">${extra.map(x => `<span class="mem-month-xi">${x}</span>`).join('')}</div>`;
  return h + '</div>';
}

/* ---------- Story: the same past, a different window each day ----------
   Lai (2026-10-15): the wall "always feels the same every time you look at
   it". The facts stay fixed (counts, bars, the word of the month); what
   changes is which real moment stands for each month:
   - a pool per month: lines from its 5 busiest days, all its photos;
   - three lenses: those busy days / this date in that month / a "first";
   - a seeded generator (chat + today's date + month) — the same wall all
     day, other moments tomorrow; nothing jumps between visits of one day;
   - unseen first: what earlier days showed is remembered (capped at
     STORY_SEEN_MAX fingerprints per chat) and avoided until a pool is used
     up, so the 100th visit still shows something new;
   - the reader decides: 📌 keeps a line for its month (their own choice,
     stored like a correction), ✕ hides a moment for good, and Settings →
     "Story shows different moments each day" off brings back the fixed wall.
   Cost per render O(months + pool sizes); the pools come from memModel's
   O(n) pass. Everything shown is a real message, never generated text. */
const STORY_SEEN_MAX = 2000;
function memMonthKey(mon) { return `${mon.y}-${String(mon.mo + 1).padStart(2, '0')}`; }
function _memToday() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
/* mulberry32 (public domain): a tiny seeded generator, uniform in [0, 1). */
function _mulberry32(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
/* A month's five most typical lines from its busy days (the engine's salientMoments; all of
   them until it is ready). Kept per month and engine result. */
const _memTypical = new WeakMap();
function memTypicalLines(mon) {
  const mc = mon.quotePool.length > 5 ? memCoreReady() : null;
  if (!mc) return mon.quotePool;
  let c = _memTypical.get(mon);
  if (!c || c.raw !== _mc.raw) _memTypical.set(mon, c = { raw: _mc.raw, lines: mc.salientMoments(mon.quotePool, 5) });
  return c.lines;
}
/* Memories is open and its page drawn: the engine reads the chat in its Worker now, while
   Today is being read, not when Story or Our words is asked for (1.3–2 s of waiting before).
   Never at chat load: who does not open Memories pays nothing. Then, if today's wall is not
   chosen yet, the months' typical lines in idle slices of 8 ms. */
function memWarm() {
  const gen = dataGen();
  memIdle(() => {
    if (gen !== dataGen() || !$('analytics').classList.contains('open') || memCoreReady()) return;
    memCore().then(mc => { if (mc && gen === dataGen()) { memWarmed(gen); memStoryPrepare(); } });
  });
}
/* The engine is ready behind an open page. The page stays as it is, but for two things: it
   had failed before (the page has no words), or Today shows a word that is hidden in another
   form — only the engine knows that "cooked" is "cook". */
function memWarmed(gen) {
  const body = $('an-body');
  if (!$('analytics').classList.contains('open')) return;
  let old = _mem.wordsError === gen;
  if (old) _mem.wordsError = -1;
  else if (_mem.page === 'today' && hiddenWords()) {
    const card = body.querySelector('.mem-daily'), now = document.createElement('template');
    now.innerHTML = memDailyCard();
    old = (card ? card.textContent : '') !== now.content.textContent;
  }
  if (old) refreshAnalyticsBody();
}
function memStoryPrepare() {
  const st = state.chatMeta && state.chatMeta.story;
  if (settings.storyChanges === false || (st && st.day === _memToday())) return;
  const model = memModel(), raw = _mc.raw, mons = model.months.filter(m => m.said && m.quotePool.length > 5);
  let k = 0;
  const step = () => {
    if (_mc.raw !== raw || _mem.model !== model) return;
    for (const t0 = performance.now(); k < mons.length && performance.now() - t0 < 8;) memTypicalLines(mons[k++]);
    if (k < mons.length) memIdle(step);
  };
  memIdle(step);
}
function memIdle(f) { if (typeof requestIdleCallback === 'function') requestIdleCallback(f, { timeout: 4000 }); else setTimeout(f, 50); }
function memStoryPicks(model) {
  const meta = state.chatMeta;
  const st = (meta && meta.story) || {};
  const pins = st.pins || {};
  const fixed = settings.storyChanges === false;
  const today = _memToday(), dom = new Date().getDate();
  const fpKey = i => 'f' + state.fps[i].toString(36);
  // A new day: what the last day showed joins "seen".
  let seen = Array.isArray(st.seen) ? st.seen : [];
  const newDay = !fixed && st.day !== today;
  if (newDay && Array.isArray(st.shown)) seen = seen.concat(st.shown).slice(-STORY_SEEN_MAX);
  const seenSet = new Set(seen);
  // The day's photos, as first drawn: what is learnt about the photos later
  // that day (42-memories-deep.js) changes tomorrow's wall, not today's.
  const dayPhotos = !newDay && !fixed && st.photos && typeof st.photos === 'object' ? st.photos : null;
  const dayQuotes = !newDay && !fixed && st.quotes && typeof st.quotes === 'object' ? st.quotes : null;
  const photosToday = {};
  const quotesToday = {};
  // Where today's kept lines and photos are now (key → index of the first with that
  // fingerprint): the keys as numbers, one look over the fingerprints, no text made. O(N).
  let byFp = null;
  if (Object.keys(pins).length || dayPhotos || dayQuotes) {
    const want = new Map();
    for (const k of [pins, dayPhotos || {}, dayQuotes || {}].flatMap(o => Object.values(o))) if (typeof k === 'string' && k[0] === 'f') want.set(parseInt(k.slice(1), 36), k);
    byFp = new Map();
    if (want.size) for (let i = 0; i < state.fps.length; i++) { const k = want.get(state.fps[i]); if (k !== undefined && !byFp.has(k)) byFp.set(k, i); }
  }
  const choose = (pool, rnd) => {
    const fresh = pool.filter(i => !seenSet.has(fpKey(i)));
    const from = fresh.length ? fresh : pool;
    return from[Math.floor(rnd() * from.length)];
  };
  const out = new Map(), shown = [];
  for (const y of model.years) for (const mon of y.months) {
    if (!mon.said) continue;
    const pick = { q: mon.quoteIdx, p: mon.photoIdx, lens: null, pinned: false };
    const pinIdx = byFp && pins[memMonthKey(mon)] !== undefined ? byFp.get(pins[memMonthKey(mon)]) : undefined;
    if (pinIdx !== undefined && model.quotable(pinIdx)) { pick.q = pinIdx; pick.pinned = true; }
    if (!fixed) {
      const rnd = _mulberry32(cyrb53(`${state.chatId}|${today}|${memMonthKey(mon)}`));
      if (!pick.pinned && mon.quotePool.length) {
        const lenses = [['busy', null, 3]];             // its lines are looked up only if it is drawn
        // This date in that month (the nearest day with words, ±3).
        const last = new Date(Date.UTC(mon.y, mon.mo + 1, 0)).getUTCDate();
        const want = _memDayNo(mon.y, mon.mo, Math.min(dom, last));
        for (const off of [0, 1, -1, 2, -2, 3, -3]) {
          const n = want + off, k = n - model.d0;
          if (k < 0 || k >= model.D || !model.said[k] || _memYMD(n)[1] !== mon.mo) continue;
          const pool = [];
          for (let i = model.first[k]; i >= 0 && i < model.N && model.msgDay[i] === n; i++) if (model.quotable(i)) pool.push(i);
          if (pool.length) lenses.push(['date', pool, 2]);
          break;
        }
        const firsts = model.firsts.filter(f => { const [fy, fm] = _memYMD(model.msgDay[f.idx]); return fy === mon.y && fm === mon.mo && model.quotable(f.idx); });
        if (firsts.length) lenses.push(['first', firsts.map(f => f.idx), 1]);
        let r = rnd() * lenses.reduce((s, l) => s + l[2], 0), lens = lenses[0];
        for (const l of lenses) { if ((r -= l[2]) < 0) { lens = l; break; } }
        pick.lens = lens[0];
        const keptQ = dayQuotes && dayQuotes[memMonthKey(mon)] !== undefined && byFp ? byFp.get(dayQuotes[memMonthKey(mon)]) : undefined;
        if (keptQ !== undefined && model.quotable(keptQ) && lens[0] === 'busy') pick.q = keptQ;
        else pick.q = choose(lens[1] || memTypicalLines(mon), rnd);
        if (lens[0] === 'first') pick.firstKey = firsts.find(f => f.idx === pick.q).key;
        if (pick.q >= 0) quotesToday[memMonthKey(mon)] = fpKey(pick.q);
      }
      const photos = mon.photoPool.filter(i => hasMedia(state.messages[i].attachment));
      const kept = dayPhotos && dayPhotos[memMonthKey(mon)] !== undefined ? byFp.get(dayPhotos[memMonthKey(mon)]) : undefined;
      if (kept !== undefined && photos.includes(kept)) pick.p = kept;
      else if (photos.length) pick.p = choose(memPhotoChoices(photos), rnd);   // moments before screenshots (42-memories-deep.js)
      if (pick.p >= 0) photosToday[memMonthKey(mon)] = fpKey(pick.p);
    }
    if (pick.q >= 0 && !pick.pinned) shown.push(fpKey(pick.q));
    if (pick.p >= 0) shown.push(fpKey(pick.p));
    out.set(mon.k, pick);
  }
  // Remember the new day's wall once (only its first render of the day).
  if (newDay && meta) {
    meta.story = { ...st, day: today, seen, shown, photos: photosToday, quotes: quotesToday };
    dbUpdate(meta.chatId, r => { r.story = meta.story; });
  }
  return out;
}
/* 📌: keep this line for its month, or let it change again. */
function memTogglePin(monthKey, idx) {
  const meta = state.chatMeta;
  if (!meta || !state.fps || idx < 0) return;
  const st = meta.story = { ...(meta.story || {}) };
  const pins = st.pins = { ...(st.pins || {}) };
  const k = 'f' + state.fps[idx].toString(36);
  if (pins[monthKey] === k) delete pins[monthKey]; else pins[monthKey] = k;
  dbUpdate(meta.chatId, r => { r.story = meta.story; });
  refreshAnalyticsBody();
}

/* ---------- Our words ---------- */
function memPageWords() {
  let h = `<div class="mem-head"><h2>${_ME(t('mem.words.title'))}</h2></div><p class="mem-lead">${_ME(t('mem.words.lead'))}</p>`;
  const w = memWordsShown();
  if (!w && _mem.wordsError === dataGen()) {
    return h + `<div class="mem-empty">${_ME(t('mem.words.failed'))} <button type="button" class="mem-link" data-mem-retry="1">${_ME(t('mem.words.retry'))}</button></div>`;
  }
  if (!w) {
    memWhenWords('words');
    return h + `<div class="mem-empty" id="mem-progress">${_ME(t('mem.words.reading', { pct: _mem.pct }))}</div>`;
  }
  const tabs = [{ key: 'all', label: t('mem.words.tabAll') }];
  w.parts.forEach((p, k) => tabs.push({ key: 'p' + k, label: p.kind === 'year' ? p.label : (getResolvedDisplayName(p.label) || p.label) }));
  if (!tabs.some(x => x.key === _mem.wordsTab)) _mem.wordsTab = 'all';
  const hasTabs = tabs.length > 1;
  if (hasTabs || w.isBilingual) {
    h += '<div class="mem-controls">';
    if (hasTabs) h += '<div class="mem-tabs" role="tablist">' + tabs.map(x => `<button type="button" class="mem-tab" role="tab" aria-selected="${x.key === _mem.wordsTab}" data-mem-tab="words:${x.key}">${_ME(x.label)}</button>`).join('') + '</div>';
    if (w.isBilingual) {
      const curL = _mem.wordsLang || 'all';
      h += '<div class="mem-lang-pills" role="group">' +
        [['all', 'mem.lang.all'], ['zh', 'mem.lang.zh'], ['en', 'mem.lang.en']]
          .map(([k, lk]) => `<button type="button" class="mem-lang-pill" aria-pressed="${curL === k}" data-mem-words-lang="${k}">${_ME(t(lk))}</button>`)
          .join('') + '</div>';
    }
    h += '</div>';
  }
  let title, items, stat;
  const row = (it, st, showWhy) => {
    const tip = it.why ? `${it.why} · ${t('mem.words.searchIt')}` : t('mem.words.searchIt');
    const whyHtml = showWhy && it.why ? `<div class="mem-why">${_ME(it.why)}</div>` : '';
    return `<li><div class="mem-wrow"><div class="mem-wtop"><span class="mem-wmain"><button type="button" class="mem-phrase" data-mem-search="${_ME(it.text)}" title="${_ME(tip)}">${_ME(it.text)}</button></span>` +
      `<span class="mem-wstat mem-dim">${_ME(st(it))}</span>${it.text.length <= 60 ? memHideBtn('data-mem-hide-word', it.text, 'mem.words.hide') : ''}</div>${whyHtml}</div></li>`;
  };
  // A multiple is a measurement only below 100× and with the word said
  // elsewhere at all; past that, smoothing writes the number (R3).
  const ratio = it => (it.rest === 0 || it.ratio >= 100) ? '×100+' : '×' + memTimes(it.ratio);
  if (_mem.wordsTab === 'all') {
    /* The whole chat on one page (2026-12-04: one list felt thin): what
       keeps coming back, then who says what (each person against the rest,
       log-odds), then each year's own words — a tap on a name or a year
       opens its full list. */
    const recur = it => t('mem.words.recurringStat', { n: it.count.toLocaleString(), m: it.months.toLocaleString() });
    h += `<div class="an-card mem-words"><h4>${_ME(t('mem.words.recurring'))}</h4>`;
    h += w.recurring.length ? '<ol class="mem-wl mem-wl-2">' + w.recurring.map(it => row(it, recur, true)).join('') + '</ol>' : `<div class="mem-empty">${_ME(t('mem.words.none'))}</div>`;
    // What these phrases were compared with, said where they are (R4).
    if (w.bg && w.bg.used) h += `<p class="mem-note mem-bg-note">${_ME(t('mem.words.bgOther', { n: w.bg.chats.toLocaleString(), m: w.bg.messages.toLocaleString() }))}</p>`;
    h += '</div>';
    const group = (kind, titleKey, max) => {
      const ps = w.parts.map((p, k) => ({ p, k })).filter(x => x.p.kind === kind);
      if (!ps.length) return '';
      let g = `<h3 class="mem-h3">${_ME(t(titleKey))}</h3><div class="mem-wcols">`;
      for (const { p, k } of ps.slice(0, kind === 'person' ? 6 : 30)) {
        const name = p.kind === 'year' ? p.label : (getResolvedDisplayName(p.label) || p.label);
        g += `<div class="an-card mem-words mem-wcol"><h4><button type="button" class="mem-link" data-mem-tab="words:p${k}">${_ME(name)} →</button></h4>` +
          '<ol class="mem-wl">' + p.items.slice(0, max).map(it => row(it, ratio, false)).join('') + '</ol></div>';
      }
      return g + '</div>';
    };
    h += group('person', 'mem.words.who', 6);
    h += group('year', 'mem.words.years', 5);
    return h + `<p class="mem-note">${_ME(t('mem.words.note'))}</p>`;
  } else {
    const part = w.parts[parseInt(_mem.wordsTab.slice(1), 10)];
    title = part.kind === 'year' ? t('mem.words.year', { y: part.label }) : t('mem.words.person', { name: getResolvedDisplayName(part.label) || part.label });
    items = part.items;
    stat = ratio;
  }
  h += `<div class="an-card mem-words"><h4>${_ME(title)}</h4>`;
  if (!items.length) h += `<div class="mem-empty">${_ME(t('mem.words.none'))}</div>`;
  else h += '<ol class="mem-wl mem-wl-2">' + items.map(it => row(it, stat, false)).join('') + '</ol>';
  h += '</div>';
  return h + `<p class="mem-note">${_ME(t('mem.words.note'))}</p>`;
}

/* ---------- Days ---------- */
/* The nearest day with messages from `n` in steps of `step` (±1 a day, ±7 the
   same weekday), or -1. O(D / |step|). */
function memTalkedDay(model, n, step) {
  for (let m = n + step; m >= model.d0 && m <= model.d1; m += step) {
    const k = m - model.d0;
    if (model.said[k] > 0 && !model.hid[k]) return m;
  }
  return -1;
}
/* A day read in place, under the calendar (2026-12-03: a click used to leave
   Memories). */
function memPeekHtml(model, n) {
  const k = n - model.d0, prev = memTalkedDay(model, n, -1), next = memTalkedDay(model, n, 1);
  const nav = (to, key, ch) => `<button type="button" class="mem-x mem-peek-nav" ${to < 0 ? 'disabled' : `data-mem-peek="${to}"`} title="${_ME(t(key))}" aria-label="${_ME(t(key))}">${ch}</button>`;
  return `<div class="mem-peek-h">${nav(prev, 'mem.peek.prev', '‹')}<div class="mem-peek-t"><b>${_ME(memDayLabel(n, true))}</b> <span class="mem-dim">· ${_ME(memNMsgs(model.said[k]))}</span></div>${nav(next, 'mem.peek.next', '›')}</div>` +
    '<div class="mem-bubbles">' + memDayItems(model, n, 6).map(i => memBubble(i)).join('') + '</div>' +
    `<div class="mem-acts"><button type="button" class="mem-link" data-mem-day="${n}">${_ME(t('mem.openDay'))} →</button>` +
    `<button type="button" class="mem-link" data-mem-peek-random="1">${icon('shuffle')} ${_ME(t('mem.peek.random'))}</button></div>`;
}
function memPeek(n, focusCell) {
  const model = memModel(), el = $('mem-peek'), body = $('an-body');
  const k = n - model.d0;
  if (!el || k < 0 || k >= model.D || !model.said[k] || model.hid[k]) return;
  const prevDay = _mem.peekDay;
  _mem.peekDay = n;
  el.hidden = false;
  el.innerHTML = memPeekHtml(model, n);
  if (prevDay != null && prevDay !== n && typeof motionEnter === 'function') {
    const bub = el.querySelector('.mem-bubbles');
    if (bub) motionEnter(bub, n > prevDay ? 1 : -1);
  }
  // The month calendar follows the day (42-memories-deep.js); then both grids
  // mark it, with one tab stop each (roving tabindex).
  const inMonth = focusCell && document.activeElement && document.activeElement.classList.contains('mem-mcal-d');
  const [y, mo] = _memYMD(n), cal = $('mem-mcal');
  if (cal && _mem.calMonth !== y * 12 + mo) { _mem.calMonth = y * 12 + mo; cal.outerHTML = memMonthCal(model); }
  const yr = body.querySelector(`[data-mem-fill="y${y}"]`);
  if (yr) memFillEl(yr);
  const mark = (r, on) => {
    r.classList.toggle('mem-csel', on);
    if (r.tagName === 'rect' || r.classList.contains('mem-mcal-d')) r.setAttribute('tabindex', on ? '0' : '-1');
  };
  for (const r of body.querySelectorAll('.mem-csel, [data-mem-peek][tabindex="0"]')) if (!r.classList.contains('mem-peek-nav')) mark(r, false);
  for (const r of body.querySelectorAll(`[data-mem-peek="${n}"]:not(.mem-peek-nav)`)) {
    mark(r, true);
    if (focusCell && (r.tagName === 'rect') !== !!inMonth) r.focus();
  }
  memHydrate();
  if (el.scrollIntoView && !focusCell) el.scrollIntoView({ block: 'nearest' });
}
function memPageDays() {
  const model = memModel();
  let h = `<div class="mem-head"><h2>${_ME(t('mem.days.title'))}</h2></div><p class="mem-lead">${_ME(t('mem.days.lead'))}</p>`;
  if (!model.D) return h + `<div class="mem-empty">${_ME(t('mem.nothing'))}</div>`;
  let max = 1;
  for (let k = 0; k < model.D; k++) if (!model.hid[k] && model.said[k] > max) max = model.said[k];
  const lmax = Math.log1p(max);
  const burstDay = new Set();
  for (const b of model.bursts) for (let n = b.from; n <= b.to; n++) burstDay.add(n);
  const C = 12, G = 2, X0 = 28, Y0 = 16;
  const okPeek = n => { const k = n - model.d0; return k >= 0 && k < model.D && model.said[k] > 0 && !model.hid[k]; };
  if (_mem.peekDay != null && !okPeek(_mem.peekDay)) _mem.peekDay = null;
  const focusDay = _mem.peekDay != null ? _mem.peekDay : memTalkedDay(model, model.d1 + 1, -1);
  // A month as a real calendar beside the day it opens (2026-12-04, Lai: "can
  // add in some calendar feature"); the last day with messages is open first,
  // so the page never starts half empty.
  if (_mem.peekDay == null && focusDay >= 0) _mem.peekDay = focusDay;
  h += `<div class="mem-days-top">${memMonthCal(model)}<div class="an-card mem-peek" id="mem-peek" aria-live="polite"${_mem.peekDay != null ? '' : ' hidden'}>${_mem.peekDay != null ? memPeekHtml(model, _mem.peekDay) : ''}</div></div>`;
  h += memAnnivHTML();
  h += `<h3 class="mem-h3">${_ME(t('mem.days.years'))}</h3>`;
  h += '<div class="an-card mem-cal"><svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><pattern id="mem-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" class="mem-hatch-bg"/><rect width="2" height="4" class="mem-hatch-fg"/></pattern></defs></svg>';
  const [yA] = _memYMD(model.d0), [yB] = _memYMD(model.d1);
  // Mon / Wed / Fri in the reader's language (1 Jan 2024 was a Monday).
  const wdFmt = new Intl.DateTimeFormat(_memLocale(), { weekday: CURRENT_LANG === 'zh' ? 'short' : 'narrow' });
  const wd = [0, 1, 2, 3, 4, 5, 6].map(k => (k % 2 ? '' : k === 6 ? '' : wdFmt.format(new Date(2024, 0, 1 + k))));
  // A year with no message and no hidden day is one line, not a calendar: a
  // phone whose clock once said 1970 (or a damaged date, test:fuzz) drew fifty
  // empty years — 7 s for 1970 … 2099. Runs of such years share one line. O(D).
  const yearSaid = new Map();
  for (let k = 0; k < model.D; k++) if (model.said[k] || model.hid[k]) { const yy = _memYMD(model.d0 + k)[0]; yearSaid.set(yy, 1); }
  let gapFrom = null;
  const gapLine = to => { if (gapFrom === null) return; h += `<div class="mem-cal-gap mem-dim">${_ME(memGapYears(gapFrom, to))}</div>`; gapFrom = null; };
  for (let y = yA; y <= yB; y++) {
    if (!yearSaid.has(y)) { if (gapFrom === null) gapFrom = y; continue; }
    gapLine(y - 1);
    const jan1 = _memDayNo(y, 0, 1), off = (new Date(y, 0, 1).getDay() + 6) % 7;   // Monday = 0
    const last = _memDayNo(y, 11, 31);
    const weeks = Math.floor((last - jan1 + off) / 7) + 1;
    const W = X0 + weeks * (C + G), H = Y0 + 7 * (C + G);
    const year = () => {
      let cells = '', labels = '';
      for (let mo = 0; mo < 12; mo++) {
        const col = Math.floor((_memDayNo(y, mo, 1) - jan1 + off) / 7);
        labels += `<text x="${X0 + col * (C + G)}" y="11" class="mem-cal-l">${_ME(memMonthLabel(y, mo))}</text>`;
      }
      for (let r = 0; r < 7; r++) if (wd[r]) labels += `<text x="${X0 - 6}" y="${Y0 + r * (C + G) + C - 2}" text-anchor="end" class="mem-cal-l">${wd[r]}</text>`;
      for (let n = Math.max(jan1, model.d0); n <= Math.min(last, model.d1); n++) {
        const k = n - model.d0, v = model.said[k];
        const col = Math.floor((n - jan1 + off) / 7), row = (n - jan1 + off) % 7;
        let cls = model.hid[k] ? 'mem-ch' : 'mem-c' + (v ? Math.max(1, Math.min(4, Math.ceil(Math.log1p(v) / lmax * 4))) : 0);
        if (burstDay.has(n) && !model.hid[k]) cls += ' mem-cb';
        const tip = t('mem.dayTip', { day: model.hid[k] ? memDayLabel(n) : memDayLabel(n, true), what: model.hid[k] ? t('mem.hiddenByYou') : memNMsgs(v) });   // 中文 colon (2026-12-16)
        // A day with messages opens its peek below (click, Enter); the arrow keys
        // walk the days with one tab stop for the whole calendar (roving tabindex).
        const talk = v && !model.hid[k];
        cells += `<rect x="${X0 + col * (C + G)}" y="${Y0 + row * (C + G)}" width="${C}" height="${C}" rx="2" class="${cls}${n === _mem.peekDay ? ' mem-csel' : ''}"${talk ? ` data-mem-peek="${n}" role="button" tabindex="${n === _mem.peekDay ? 0 : -1}" aria-label="${_ME(tip)}"` : ''}><title>${_ME(tip)}</title></rect>`;
      }
      return labels + cells;
    };
    // The year of the open day has the calendar's one tab stop: drawn at once.
    const mine = _mem.peekDay != null && _mem.peekDay >= jan1 && _mem.peekDay <= last;
    if (!mine) _memFills.set('y' + y, year);
    h += `<div class="mem-cal-y"><div class="mem-cal-yn">${y}</div><svg viewBox="0 0 ${W} ${H}" class="mem-cal-svg" role="group"${mine ? '' : ` data-mem-fill="y${y}"`} aria-label="${_ME(t('mem.days.aria', { y }))}">${mine ? year() : ''}</svg></div>`;
  }
  h += `<div class="mem-legend"><span>${_ME(t('mem.days.less'))}</span>` + [0, 1, 2, 3, 4].map(k => `<svg width="12" height="12"><rect width="12" height="12" rx="2" class="mem-c${k}"/></svg>`).join('') +
    `<span>${_ME(t('mem.days.more'))}</span><svg width="12" height="12"><rect width="12" height="12" rx="2" class="mem-c2 mem-cb"/></svg><span>${_ME(t('mem.important'))}</span>` +
    `<svg width="12" height="12"><rect width="12" height="12" rx="2" class="mem-ch"/></svg><span>${_ME(t('mem.hiddenByYou'))}</span></div></div>`;
  h += `<h3 class="mem-h3">${_ME(t('mem.important'))}</h3>`;
  if (!model.bursts.length) h += `<div class="mem-empty">${_ME(t('mem.days.noBursts'))}</div>`;
  else h += '<div class="mem-chips">' + model.bursts.slice().sort((a, b) => a.from - b.from).map(b => memBurstChip(b, true)).join('') + '</div>';
  return h + `<p class="mem-note">${_ME(t('mem.days.note'))}</p>`;
}

/* ---------- Collections ---------- */
function _memKeptMsg(model, i) {
  const k = model.msgDay[i] - model.d0;
  return k >= 0 && k < model.D && !model.hid[k] && !(model.hidFp.size && model.hidFp.has(state.fps[i]));
}
/* Collections' lists for this chat and data generation: O(n) once. */
function memCollectData(model) {
  const photos = [], voice = [], places = [], links = new Map();
  let missingPhotos = 0, linkCount = 0;
  for (const it of galleryState.items) {
    if (!_memKeptMsg(model, it.msgIdx)) continue;
    if (it.type === 'photo') { if (hasMedia(it.filename)) photos.push(it); else missingPhotos++; }
    else if (it.type === 'audio') voice.push(it);
  }
  for (let i = 0; i < state.messages.length; i++) {
    const m = state.messages[i];
    if (!_memSaid(m) || m.isDeleted) continue;
    if (m.kind === 'location') { if (_memKeptMsg(model, i)) places.push(i); continue; }
    if (!m.text || m.text.indexOf('http') < 0 || !_memKeptMsg(model, i)) continue;
    for (let u of m.text.match(/https?:\/\/[^\s]+/g) || []) {
      u = u.replace(/[.,;:!?)\]}>'"`]+$/, '');
      let host;
      try { host = new URL(u).hostname.replace(/^www\./, ''); } catch (_) { continue; }
      if (!links.has(host)) links.set(host, []);
      links.get(host).push({ u, i });
      linkCount++;
    }
  }
  return { gen: dataGen(), photos, voice, places, links, missingPhotos, linkCount };
}
function memPageCollections() {
  const model = memModel();
  let h = `<div class="mem-head"><h2>${_ME(t('mem.col.title'))}</h2></div>`;
  // One scan per data generation, not per click (review nit: 224 ms at 120k).
  if (!_mem.col || _mem.col.gen !== dataGen()) _mem.col = memCollectData(model);
  const { photos, voice, places, links, missingPhotos, linkCount } = _mem.col;
  const tabs = [['photos', t('mem.col.photos', { n: photos.length.toLocaleString() })], ['voice', t('mem.col.voice', { n: voice.length.toLocaleString() })],
    ['places', t('mem.col.places', { n: places.length.toLocaleString() })], ['links', t('mem.col.links', { n: linkCount.toLocaleString() })]];
  if (!tabs.some(x => x[0] === _mem.colTab)) _mem.colTab = 'photos';
  h += '<div class="mem-tabs" role="tablist">' + tabs.map(([k, l]) => `<button type="button" class="mem-tab" role="tab" aria-selected="${k === _mem.colTab}" data-mem-tab="col:${k}">${_ME(l)}</button>`).join('') + '</div>';
  const more = (key, shown, total) => total > shown ? `<button type="button" class="mem-link" data-mem-more="${key}">${_ME(t('mem.showMore', { n: (total - shown).toLocaleString() }))}</button>` : '';
  const lim = key => _mem.more[key] || 0;
  if (_mem.colTab === 'photos') {
    h += copyCollectionsLine();
    if (!photos.length) h += `<div class="mem-empty">${_ME(t('mem.col.noPhotos'))}</div>`;
    const byMonth = new Map();
    for (let k = photos.length - 1; k >= 0; k--) {
      const it = photos[k], [y, mo] = _memYMD(model.msgDay[it.msgIdx]), key = y * 12 + mo;
      if (!byMonth.has(key)) byMonth.set(key, []);
      byMonth.get(key).push(it);
    }
    let months = 0;
    const maxMonths = 12 + lim('photoMonths');
    for (const [key, list] of byMonth) {
      if (months++ >= maxMonths) break;
      const shown = _mem.expanded.has(key) ? list.length : Math.min(list.length, 24);
      h += `<div class="mem-pm"><div class="mem-pm-h">${_ME(memMonthLabel(Math.floor(key / 12), key % 12, true))} <span class="mem-dim">${list.length.toLocaleString()}</span></div><div class="mem-wall">`;
      for (let k = 0; k < shown; k++) h += `<img class="mem-tile" alt="" loading="lazy" data-mem-src="${escapeHtml(list[k].filename)}" data-mem-photo="${_ME(list[k].filename)}">`;
      h += '</div>' + (shown < list.length ? `<button type="button" class="mem-link" data-mem-expand="${key}">${_ME(t('mem.showAll', { n: list.length.toLocaleString() }))}</button>` : '') + '</div>';
    }
    if (byMonth.size > maxMonths) h += `<button type="button" class="mem-link" data-mem-more="photoMonths">${_ME(t('mem.col.olderMonths'))}</button>`;
    if (missingPhotos) h += `<p class="mem-note">${_ME(t('mem.col.missing', { n: missingPhotos.toLocaleString() }))}</p>`;
  } else if (_mem.colTab === 'voice') {
    if (!voice.length) h += `<div class="mem-empty">${_ME(t('mem.col.noVoice'))}</div>`;
    const shown = Math.min(voice.length, 100 + lim('voice'));
    h += '<div class="mem-list">';
    for (let k = voice.length - 1; k >= voice.length - shown; k--) {
      const it = voice[k], m = state.messages[it.msgIdx];
      h += `<div class="mem-li">${hasMedia(it.filename) ? `<button type="button" class="mem-play" data-mem-play="${_ME(it.filename)}" aria-label="${_ME(t('mem.col.play'))}">${icon('play')}</button>` : `<span class="mem-play off">${icon('mic')}</span>`}` +
        `<span class="mem-li-main">${_ME(getResolvedDisplayName(m.sender) || m.sender || '')}</span><span class="mem-dim">${_ME(memDayLabel(model.msgDay[it.msgIdx]))} ${_ME(formatTime(m.time))}</span>` +
        `<button type="button" class="mem-link" data-mem-go="${it.msgIdx}">${_ME(t('mem.inChat'))} →</button></div>`;
    }
    h += '</div>' + more('voice', shown, voice.length);
  } else if (_mem.colTab === 'places') {
    if (!places.length) h += `<div class="mem-empty">${_ME(t('mem.col.noPlaces'))}</div>`;
    h += '<div class="mem-list">';
    for (let k = places.length - 1; k >= 0; k--) {
      const i = places[k], m = state.messages[i], loc = m.meta || {};
      const what = loc.live ? t('kind.liveLocation') : (loc.place || (loc.lat != null ? `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}` : t('kind.location')));
      h += `<div class="mem-li"><span class="mem-play off">${icon('place')}</span><span class="mem-li-main">${_ME(what)}</span><span class="mem-dim">${_ME(getResolvedDisplayName(m.sender) || m.sender || '')} · ${_ME(memDayLabel(model.msgDay[i]))}</span>` +
        (loc.url ? `<a class="mem-link" href="${_ME(loc.url)}" target="_blank" rel="noopener noreferrer" title="${_ME(t('kind.opensOutside'))}">${_ME(t('kind.openInMaps'))} ${icon('external')}</a>` : '') +
        `<button type="button" class="mem-link" data-mem-go="${i}">${_ME(t('mem.inChat'))} →</button></div>`;
    }
    h += '</div>';
    if (places.some(i => (state.messages[i].meta || {}).url)) h += `<p class="mem-note">${_ME(t('kind.opensOutside'))}</p>`;
  } else {
    if (!linkCount) h += `<div class="mem-empty">${_ME(t('mem.col.noLinks'))}</div>`;
    const hosts = [...links.entries()].sort((a, b) => b[1].length - a[1].length);
    const shownHosts = Math.min(hosts.length, 20 + lim('hosts'));
    for (const [host, list] of hosts.slice(0, shownHosts)) {
      const shown = _mem.expanded.has('h:' + host) ? list.length : Math.min(list.length, 5);
      h += `<div class="an-card mem-host"><h4>${_ME(host)} <span class="mem-dim">${list.length.toLocaleString()}</span></h4><div class="mem-list">`;
      for (let k = list.length - 1; k >= list.length - shown; k--) {
        const { u, i } = list[k];
        h += `<div class="mem-li"><a class="mem-li-main mem-url" href="${_ME(u)}" target="_blank" rel="noopener noreferrer">${_ME(truncateText(u, 90))}</a>` +
          `<span class="mem-dim">${_ME(memDayLabel(model.msgDay[i]))}</span><button type="button" class="mem-link" data-mem-go="${i}">${_ME(t('mem.inChat'))} →</button></div>`;
      }
      h += '</div>' + (shown < list.length ? `<button type="button" class="mem-link" data-mem-expand="h:${_ME(host)}">${_ME(t('mem.showAll', { n: list.length.toLocaleString() }))}</button>` : '') + '</div>';
    }
    h += more('hosts', shownHosts, hosts.length);
    if (linkCount) h += `<p class="mem-note">${_ME(t('mem.col.linksNote'))}</p>`;
  }
  return h;
}

/* ---------- People (group chats) ---------- */
function memPagePeople() {
  const model = memModel();
  const w = memWordsReady();
  if (!w) memWhenWords('people');
  let h = `<div class="mem-head"><h2>${_ME(t('mem.people.title'))}</h2></div><p class="mem-lead">${_ME(t('mem.people.lead'))}</p><div class="mem-people">`;
  for (const p of model.people.slice(0, 60)) {
    const name = getResolvedDisplayName(p.name) || p.name, c = getSenderColors(p.name);
    const avatar = getResolvedAvatar(p.name);
    const initial = initialOf(name);
    let topYear = null, topN = 0;
    for (const [y, n] of p.years) if (n > topN) { topN = n; topYear = y; }
    let replies = null, rn = 0;
    for (const [s, n] of p.replyTo) if (n > rn) { rn = n; replies = s; }
    const pct = model.total ? (p.n / model.total * 100).toFixed(1) : '0';
    const first = state.messages[p.first];
    h += `<div class="an-card mem-person"><div class="mem-person-h"><div class="mem-avatar" style="background:${_ME(c.bg)}">${avatar ? `<img src="${safeImageSrc(avatar)}" alt="">` : _ME(initial)}</div>` +
      `<div><b>${_ME(name)}</b><div class="mem-dim">${_ME(p.n === 1 ? t('mem.people.stat1', { pct }) : t('mem.people.stat', { n: p.n.toLocaleString(), pct }))}</div></div></div>`;
    // A first message the reader hid (or one that was deleted) shows only its date (S4).
    const firstHidden = first.isDeleted || (model.hidFp.size && model.hidFp.has(state.fps[p.first]));
    const said1 = memOwnText(first) || (first.kind !== 'text' && kindPreview(first)) ? `“${memSnippet(first, 90)}”` : memSnippet(first, 90);
    h += `<button type="button" class="mem-person-first" data-mem-go="${p.first}"><span class="mem-dim">${_ME(t('mem.people.first', { date: memDayLabel(model.msgDay[p.first]) }))}</span>${firstHidden || !said1 ? '' : `<span>${_ME(said1)}</span>`}</button>`;
    const facts = [];
    if (topYear != null) facts.push(t('mem.people.topYear', { y: topYear }));
    if (p.photos) facts.push('\u0001camera ' + p.photos.toLocaleString());
    if (p.voice) facts.push('\u0001mic ' + p.voice.toLocaleString());
    if (replies) facts.push(t('mem.people.replies', { name: getResolvedDisplayName(replies) || replies }));
    h += `<div class="mem-person-facts">${facts.map(f => f[0] === '\u0001' ? icon(f.slice(1, f.indexOf(' '))) + _ME(f.slice(f.indexOf(' '))) : _ME(f)).join('<span class="mem-sep">·</span>')}</div>`;
    const part = w && w.parts.find(x => x.kind === 'person' && x.label === p.name);
    if (part) h += '<div class="mem-chips">' + memNotInside(part.items).slice(0, 6).map(it => `<button type="button" class="mem-chip" data-mem-search="${_ME(it.text)}">${_ME(it.text)}</button>`).join('') + '</div>';
    h += '</div>';
  }
  return h + '</div>';
}

/* A word is not shown beside the phrases that hold it when they say it nearly as
   often (morning · good morning; check · check this one · check this out): the
   phrases say it. Whole words only (case ignored); "nearly" = the word's count
   ≤ 1.25 × the counts of the phrases holding it, together. O(k²) for the k ≤ 10
   items of a person. 2026-12-15, from the walk-through. */
function memNotInside(items) {
  const low = items.map(it => ' ' + String(it.text).toLowerCase() + ' ');
  const isHan = s => /\p{Script=Han}/u.test(s);
  return items.filter((it, a) => {
    let held = 0;
    items.forEach((o, b) => {
      if (b !== a && o.text !== it.text && (isHan(it.text) ? String(o.text).includes(it.text) : low[b].includes(low[a]))) held += o.count || 0;
    });
    return !(held > 0 && (it.count || 0) <= 1.25 * held);
  });
}

/* ---------- Keepsake ----------
   Made from the reader's bookmarks and their notes (one idea, not two):
   each bookmark can be left out of the book, the cover has a title and an
   optional dedication (stored with the chat, part of backups). Print →
   "Save as PDF" in the browser's own dialog. */
function memKeepsakeIds() {
  const bms = (state.chatMeta && state.chatMeta.bookmarks) || {};
  return Object.keys(bms).map(n => parseInt(n, 10)).filter(n => n >= 0 && n < state.messages.length && bms[n]).sort((a, b) => a - b);
}
function memPageKeepsake() {
  const model = memModel();
  const meta = state.chatMeta || {};
  const ks = meta.keepsake || {};
  const bms = meta.bookmarks || {};
  const ids = memKeepsakeIds();
  const title = ks.title || $('contact-name').textContent || '';
  let h = `<div class="mem-noprint"><div class="mem-head"><h2>${_ME(t('mem.keep.title'))}</h2></div><p class="mem-lead">${_ME(t('mem.keep.lead'))}</p>` +
    `<div class="an-card mem-keep-form"><label>${_ME(t('mem.keep.bookTitle'))}<input type="text" id="mem-keep-title" maxlength="120" value="${_ME(title)}"></label>` +
    `<label>${_ME(t('mem.keep.dedication'))}<textarea id="mem-keep-ded" maxlength="1000" rows="2" placeholder="${_ME(t('mem.keep.dedicationHint'))}">${_ME(ks.note || '')}</textarea></label>` +
    `<button type="button" class="pm-btn" id="mem-keep-print"${ids.length ? '' : ' disabled'}>${icon('print')} ${_ME(t('mem.keep.print'))}</button></div></div>`;
  if (!ids.length) return h + `<div class="mem-empty">${_ME(t('mem.keep.empty'))}</div>`;
  h += `<div class="mem-book"><div class="mem-book-cover"><div class="mem-book-title">${_ME(title)}</div>`;
  if (model.D) h += `<div class="mem-book-sub">${_ME(t('mem.range', { from: memDayLabel(model.d0), to: memDayLabel(model.d1) }))}</div>`;
  if (ks.note) h += `<div class="mem-book-ded">${_ME(ks.note)}</div>`;
  h += '</div>';
  let year = null;
  for (const i of ids) {
    const b = bms[i], m = state.messages[i];
    const day = model.msgDay[i];
    const [y] = day > -2147483648 ? _memYMD(day) : [null];
    if (y !== year && y != null) { year = y; h += `<h3 class="mem-book-year">${y}</h3>`; }
    const out = b.book === false;
    h += `<div class="mem-book-item${out ? ' mem-out' : ''}"><div class="mem-book-item-head">` +
      `<div class="mem-book-date">${_ME(day > -2147483648 ? memDayLabel(day, true) : formatDate(m.date))} · ${_ME(formatTime(m.time))}</div>` +
      `<label class="mem-noprint mem-inbook"><input type="checkbox" data-mem-book="${i}"${out ? '' : ' checked'}> ${_ME(t('mem.keep.inBook'))}</label></div>`;
    // An album: every photo of it.
    const bi = state.bundleByMsgIdx && state.bundleByMsgIdx[i];
    if (bi !== undefined && bi >= 0 && state.bundles[bi]) {
      const bu = state.bundles[bi];
      h += '<div class="mem-book-photos">';
      for (const j of bu.members.slice(0, 12)) {   // the photos it shows (not a hidden copy)
        const f = state.messages[j].attachment;
        if (f && hasMedia(f)) h += `<img alt="" data-mem-src="${escapeHtml(f)}" data-mem-photo="${_ME(f)}">`;
      }
      h += '</div>';
    }
    h += '<div class="mem-bubbles">' + memBubble(i, 4000, true) + '</div>';
    if (b.note) h += `<div class="mem-book-note">${_ME(b.note)}</div>`;
    h += '</div>';
  }
  return h + `</div><p class="mem-note mem-noprint">${_ME(t('mem.keep.note'))}</p>`;
}
async function memSaveKeepsake() {
  const title = ($('mem-keep-title') || {}).value, note = ($('mem-keep-ded') || {}).value;
  if (title == null) return;
  if (!state.chatMeta) state.chatMeta = { chatId: state.chatId, displayNames: {}, avatars: {} };
  // The chat's own name is not stored as a title, so a later rename still
  // reaches the book.
  const t0 = graphemeCut(String(title).trim(), 120);
  state.chatMeta.keepsake = { title: t0 && t0 !== $('contact-name').textContent ? t0 : '', note: graphemeCut(String(note || ''), 1000) };
  if ((await dbPut(state.chatMeta)) === false) showCorrToast(t('corr.saveFailed'));
}

/* Print / Save as PDF — the current page; the keepsake prints as a book. */
async function printMemories() {
  const header = $('an-print-header');
  header.replaceChildren();
  if (_mem.page !== 'keepsake') {
    const first = state.messages[0], last = state.messages[state.messages.length - 1];
    const h = _corrEl('div', 'an-print-title', $('contact-name').textContent + ' · ' + memPageLabel(_mem.page));
    const sub = _corrEl('div', 'an-print-sub', t('analytics.printSub', {
      from: first ? formatDate(first.date) : '', to: last ? formatDate(last.date) : '',
      n: state.messages.length.toLocaleString(), today: new Date().toLocaleDateString(),
    }));
    header.append(h, sub);
  }
  // Every photo on the page must be loaded before the print dialog reads it.
  await memHydrate(true);
  await Promise.race([
    Promise.all([...$('an-body').querySelectorAll('img[src]')].map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; }))),
    new Promise(r => setTimeout(r, 5000)),
  ]);
  document.body.classList.add('print-analytics');
  window.addEventListener('afterprint', () => document.body.classList.remove('print-analytics'), { once: true });
  window.print();
}

/* Leave Memories for a message (or, with `day`, the top of its day — the
   same landing as the date picker); "Back to Memories" returns here. */
function memGoTo(idx, day) {
  if (!Number.isFinite(idx) || idx < 0 || idx >= state.messages.length) return;
  _mem.scroll[_mem.page] = $('an-body').scrollTop;
  closeAnalytics();
  showChatBackPill('memories');
  if (day) navigateTo(idx, { block: 'start', flashMs: 700 });
  else goToMessageByIdx(idx);
}
(function wireMemories() {
  const body = $('an-body');
  $('mem-nav').addEventListener('click', e => {
    const b = e.target.closest('[data-mem-page]');
    if (b) memShowPage(b.dataset.memPage);
  });
  const onClick = e => {
    if (e.target.closest('a[href]')) return;              // links open as links
    if (e.target.closest('video, audio')) return;         // their own controls, not "go to the message"
    const el = e.target.closest('[data-mem-year],[data-mem-month],[data-mem-peek],[data-mem-peek-random],[data-mem-another],[data-mem-retry],[data-mem-keep],[data-mem-hide-idx],[data-mem-hide-day],[data-mem-hide-word],[data-mem-search],[data-mem-play],[data-mem-photo],[data-mem-tab],[data-mem-words-lang],[data-mem-expand],[data-mem-more],[data-mem-page],[data-mem-scroll],[data-mem-day],[data-mem-ai-day],[data-mem-pin],[data-mem-copies],[data-mem-go],#mem-keep-print');
    if (!el || !e.currentTarget.contains(el)) return;
    const d = el.dataset;
    memDailySignal(el);                                    // Today's memory learns from the reader (42-memories-deep.js)
    if (el.id === 'mem-keep-print') { memSaveKeepsake().then(printMemories); return; }
    if (d.memAnother !== undefined) { memDailyAnother(); return; }
    if (d.memYear !== undefined) { yrOpen(parseInt(d.memYear, 10)); return; }
    if (d.memMonth !== undefined) {
      _mem.calMonth = parseInt(d.memMonth, 10);
      const cal = $('mem-mcal'), back = el.classList.contains('mem-mcal-prev');
      if (cal) {
        cal.outerHTML = memMonthCal(memModel());
        const nextCal = $('mem-mcal');
        const g = nextCal && nextCal.querySelector('.mem-mcal-g');
        if (g && typeof motionEnter === 'function') motionEnter(g, back ? -1 : 1);
        const b = nextCal && nextCal.querySelector(back ? '.mem-mcal-prev' : '.mem-mcal-next');
        if (b && !b.disabled) b.focus();
      }
      return;
    }
    if (d.memPeek !== undefined) { memPeek(parseInt(d.memPeek, 10), el.tagName === 'rect' || el.classList.contains('mem-mcal-d')); return; }
    if (d.memPeekRandom !== undefined) {
      const model = memModel(), days = [];
      for (let k = 0; k < model.D; k++) if (model.said[k] > 0 && !model.hid[k] && k + model.d0 !== _mem.peekDay) days.push(k + model.d0);
      if (days.length) memPeek(days[Math.floor(Math.random() * days.length)], false);
      return;
    }
    if (d.memKeep !== undefined) {
      const i = parseInt(d.memKeep, 10);
      // Un-keeping removes the bookmark: never silently lose the user's own
      // note, and offer Undo (review of Phase 4, M2).
      const prev = state.chatMeta && state.chatMeta.bookmarks && state.chatMeta.bookmarks[i];
      if (prev && prev.note && !window.confirm(t('mem.unkeepConfirm', { note: truncateText(prev.note, 80) }))) return;
      toggleBookmark(i).then(() => {
        if (prev) showCorrToast(t('mem.unkept'), async () => {
          if (!state.chatMeta || state.messages[i] === undefined) return;
          if (!state.chatMeta.bookmarks) state.chatMeta.bookmarks = {};
          state.chatMeta.bookmarks[i] = prev;
          await dbPut(state.chatMeta);
          const el = state.messageEls[i]; if (el) el.classList.add('bookmarked');
          if ($('analytics').classList.contains('open')) { const y = body.scrollTop; renderMemPage(); body.scrollTop = y; }
        });
        if (_mem.page === 'keepsake') { const y = body.scrollTop; renderMemPage(); body.scrollTop = y; return; }
        for (const btn of $('analytics').querySelectorAll(`[data-mem-keep="${i}"]`)) btn.outerHTML = memKeepBtn(i);
      });
      return;
    }
    if (d.memHideIdx !== undefined) { setRewindHidden(parseInt(d.memHideIdx, 10), true); return; }
    if (d.memHideDay !== undefined) { const iso = d.memHideDay; changeCorrections(c => { c.days[iso] = Date.now(); }, t('mem.dayHidden')); return; }
    if (d.memHideWord !== undefined) { const w = d.memHideWord.toLowerCase(); changeCorrections(c => { c.words[w] = Date.now(); }); return; }
    if (d.memSearch !== undefined) {
      closeAnalytics();
      const s = $('search-input');
      s.value = d.memSearch;
      doSearch(d.memSearch);
      return;
    }
    if (d.memPlay !== undefined) {
      const fn = d.memPlay;
      (getMediaUrl(fn) ? Promise.resolve(getMediaUrl(fn)) : getMediaUrlAsync(fn)).then(u => {
        if (!u || !el.isConnected) return;
        const a = document.createElement('audio');
        a.controls = true; a.src = u; a.className = 'mem-audio';
        el.replaceWith(a);
        a.play().catch(() => {});
      });
      return;
    }
    if (d.memPhoto !== undefined) { openLightboxFor(d.memPhoto, { returnTo: 'memories' }); return; }
    if (d.memTab !== undefined) {
      const [which, key] = d.memTab.split(':');
      if (which === 'words') _mem.wordsTab = key; else _mem.colTab = key;
      const y = body.scrollTop; renderMemPage(); body.scrollTop = y;
      const card = body.querySelector('.an-card.mem-words, .mem-pm, .mem-list, .an-card.mem-host, .mem-empty');
      if (card && typeof motionEnter === 'function') motionEnter(card, 0);
      return;
    }
    if (d.memWordsLang !== undefined) {
      _mem.wordsLang = d.memWordsLang;
      const y = body.scrollTop; renderMemPage(); body.scrollTop = y;
      const card = body.querySelector('.an-card.mem-words');
      if (card && typeof motionEnter === 'function') motionEnter(card, 0);
      const again = body.querySelector(`[data-mem-words-lang="${d.memWordsLang}"]`);
      if (again) again.focus();
      return;
    }
    if (d.memExpand !== undefined || d.memMore !== undefined) {
      if (d.memExpand !== undefined) _mem.expanded.add(/^\d+$/.test(d.memExpand) ? parseInt(d.memExpand, 10) : d.memExpand);
      else _mem.more[d.memMore] = (_mem.more[d.memMore] || 0) + (d.memMore === 'photoMonths' ? 12 : d.memMore === 'hosts' ? 20 : 100);
      const y = body.scrollTop; renderMemPage(); body.scrollTop = y;
      return;
    }
    if (d.memPage !== undefined) { memShowPage(d.memPage); return; }
    if (d.memRetry !== undefined) { _mem.wordsError = -1; renderMemPage(); return; }
    if (d.memScroll !== undefined) { const s = $(d.memScroll); if (s) body.scrollTop = s.offsetTop - body.offsetTop - 8; return; }
    if (d.memCopies !== undefined) { copyCollectionsAction(d.memCopies); return; }
    if (d.memPin !== undefined) { memTogglePin(d.memPin, parseInt(d.memPinIdx, 10)); return; }
    if (d.memAiDay !== undefined) {
      const day = parseInt(d.memAiDay, 10);
      openAiCopy(aiDay(day), t('ai.whatDay', { day: memDayLabel(day, true) }));
      return;
    }
    if (d.memDay !== undefined) {
      const model = memModel(), k = parseInt(d.memDay, 10) - model.d0;
      if (k >= 0 && k < model.D) memGoTo(model.first[k], true);
      return;
    }
    if (d.memGo !== undefined) memGoTo(parseInt(d.memGo, 10));
  };
  body.addEventListener('click', onClick);
  _mem.click = onClick;          // the Year in review viewer (40-year-review.js) shares it
  // Right-clicking an auto-titled burst topic opens the word menu so the
  // reader can search it or hide it as a correction.
  body.addEventListener('contextmenu', e => {
    const topic = e.target && e.target.closest ? e.target.closest('.mem-burst-topics[data-mem-topic]') : null;
    if (!topic) return;
    e.preventDefault();
    openWordMenu(topic.dataset.memTopic, e.clientX, e.clientY);
  });
  // "Your chat at a glance" stays as this reader left it (toggle doesn't bubble).
  body.addEventListener('toggle', e => {
    if (e.target.classList && e.target.classList.contains('mem-glance')) { try { localStorage.setItem('wa-mem-glance', e.target.open ? '1' : '0'); } catch (_) { /* no storage */ } }
  }, true);
  // Cards and bubbles that open something work from the keyboard too (S6).
  body.addEventListener('keydown', e => {
    // The calendar: ← → the day before / after with messages, ↑ ↓ the same
    // weekday a week earlier / later, Home / End the first / last day.
    if (e.target.matches && e.target.matches('rect[data-mem-peek], .mem-mcal-d[data-mem-peek]')) {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      const model = memModel(), n = parseInt(e.target.dataset.memPeek, 10);
      let to = -1;
      if (step) to = memTalkedDay(model, n, step);
      else if (e.key === 'Home') to = memTalkedDay(model, model.d0 - 1, 1);
      else if (e.key === 'End') to = memTalkedDay(model, model.d1 + 1, -1);
      else if (e.key === 'Enter' || e.key === ' ') to = n;
      if (to >= 0 || step) { e.preventDefault(); if (to >= 0) memPeek(to, true); }
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"][data-mem-go], [role="button"][data-mem-day]')) {
      e.preventDefault();
      e.target.click();
    }
  });
  body.addEventListener('change', e => {
    const el = e.target;
    if (el.id === 'mem-otd-date') {
      const p = (el.value || '').split('-').map(Number);
      const now = new Date();
      _mem.otd = p.length === 3 && p[0] ? new Date(p[0], p[1] - 1, p[2]) : null;
      if (_mem.otd && _mem.otd.getMonth() === now.getMonth() && _mem.otd.getDate() === now.getDate()) _mem.otd = null;
      renderMemPage();
      return;
    }
    if (el.id === 'mem-keep-title' || el.id === 'mem-keep-ded') {
      // Update the book in place — re-rendering the page here would replace
      // the field the reader is moving into and lose what they type next.
      memSaveKeepsake().then(() => {
        const ks = (state.chatMeta && state.chatMeta.keepsake) || {};
        const tEl = body.querySelector('.mem-book-title');
        if (tEl) tEl.textContent = ks.title || $('contact-name').textContent || '';
        const cover = body.querySelector('.mem-book-cover');
        let dEl = body.querySelector('.mem-book-ded');
        if (cover && ks.note && !dEl) { dEl = _corrEl('div', 'mem-book-ded'); cover.appendChild(dEl); }
        if (dEl) { if (ks.note) dEl.textContent = ks.note; else dEl.remove(); }
      });
      return;
    }
    if (el.dataset && el.dataset.memBook !== undefined) {
      const i = parseInt(el.dataset.memBook, 10), b = state.chatMeta && state.chatMeta.bookmarks && state.chatMeta.bookmarks[i];
      if (!b) return;
      if (el.checked) delete b.book; else b.book = false;
      el.closest('.mem-book-item').classList.toggle('mem-out', !el.checked);
      dbPut(state.chatMeta);
    }
  });
})();

// Parse the hour from a time string, supporting Chinese AM/PM prefix + English AM/PM.
function parseHour(timeStr) {
  if (!timeStr) return null;
  const t = timeStr.trim();
  let h = null;
  let isPM = false, isAM = false;
  // Chinese prefix
  if (/^(\u4e0b\u5348|\u665a\u4e0a)/.test(t)) isPM = true;        // 下午, 晚上 = PM
  else if (/^(\u4e0a\u5348|\u51cc\u6668|\u65e9\u4e0a)/.test(t)) isAM = true; // 上午, 凌晨, 早上 = AM
  // 中午 (noon) is around 12, leave as-is
  const m = t.match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  h = parseInt(m[1], 10);
  // English AM/PM
  if (/p\.?m\.?$/i.test(t)) isPM = true;
  else if (/a\.?m\.?$/i.test(t)) isAM = true;
  if (isPM && h < 12) h += 12;
  if (isAM && h === 12) h = 0;
  if (h < 0 || h > 23) return null;
  return h;
}

$('an-close').addEventListener('click', closeAnalytics);
/* Analytics keepsake: the browser's own print → "Save as PDF" (L-04; it
   replaced a screenshot library that never shipped with the file). Vector
   text, correct Chinese and emoji, real page breaks, and it works offline
   in every browser (iOS: Share → Print → pinch → Save to Files). The print
   stylesheet (@media print) shows only the analytics plus a title line. */
$('an-export-btn').addEventListener('click', printMemories);
$('analytics-btn').addEventListener('click', () => openAnalytics());
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('analytics').classList.contains('open')) closeAnalytics();
  if (e.key === 'Escape' && $('bundle-gallery').classList.contains('open')) closeBundleGallery();
});

