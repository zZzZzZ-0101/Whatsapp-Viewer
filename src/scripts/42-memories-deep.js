/* ============================================================
   DEEPER MEMORIES (2026-12-04). Lai: "make the memories algorithms as
   advanced and as detailed as possible … search widely on GitHub for any
   useful algorithms … and apply it to us … apart from the WhatsApp viewer,
   this memory itself should be worth the download." The chat analyzers on
   GitHub (chat-analytics, whatstk, chat-miner, whatsapp_reality…) all cut
   conversations at a fixed gap and stop at counts; the research behind
   them goes further. What is applied here, each with its source:

   CONVERSATIONS — where one conversation ends and the next begins is not
     the same for every chat (a couple who answer within seconds, friends
     who write once a week). The gaps between messages, on a log scale, are
     two populations: replies inside a conversation and pauses between
     them (Halfaker et al., WWW 2015, "User session identification based on
     strong regularities in inter-activity time"). A two-component Gaussian
     mixture fitted by EM finds them; the cut is where the two are equally
     likely (clamped to 10 min – 6 h). O(N + iterations · sample). From
     this: how many conversations, the longest one, who starts and who
     closes them.

   SILENCES AND REUNIONS — a gap is long for THIS chat when, at the pace
     the chat had just before, many conversations would have happened in
     it: surprise = λ · gap, λ the conversations a day of the 60 days
     before (−log P(no conversation) under a Poisson process). A three-day
     pause in a daily chat counts; a month in a chat that talks once a
     month does not. The message that broke the silence is a memory of its
     own ("After 47 quiet days, Mei wrote …"). Never after the last
     message: a chat that ended is not a silence. O(conversations).

   CHAPTERS — the times the rhythm of the chat changed for good, not a spike
     (that is "a day that mattered"): optimal partitioning of the weekly
     message counts under a Poisson cost (Jackson et al. 2005; Killick,
     Fearnhead & Eckley 2012, the PELT paper and the `ruptures` library),
     with the penalty scaled by how bursty the chat is (overdispersion), at
     least six weeks a chapter, at most ten chapters. O(W²) for W weeks
     with prefix sums: 1,300 weeks (25 years) is 0.85 M cheap steps. Each
     chapter says how often you talked (every day / most days / a few
     times a week / now and then / quiet), its messages a day, and its
     words (the most distinctive word of its busiest months, from Our words).

   THE LUNAR CALENDAR — Chinese chats live by two calendars: 春节, 中秋 and
     lunar birthdays move every year on the Gregorian one. The browser's
     own Chinese calendar (Intl, `-u-ca-chinese`) finds, in each earlier
     year, the day with today's lunar date (and the festivals: 除夕, 春节,
     元宵, 端午, 七夕, 中秋, 重阳) — no tables in the file. O(years · 80).

   LENSES THAT LEARN — Today's memory keeps, per chat, how the reader met
     each lens: opening it, keeping it (♡) count for it; "Another memory"
     and ✕ against it. Its weight is multiplied by 0.4 + 1.2 · (up + 2) /
     (up + down + 4) — the mean of a Beta(2, 2) prior updated by the
     reader — so a lens the reader keeps skipping comes up less, and none
     ever disappears (≥ 0.4 of its weight: nothing is decided for good).
     At most one signal per lens a day. Stored with the chat (backups).

   Everything shown is a real message; nothing is generated; hidden
   periods, hidden days and hidden messages stay out; events never count.
   ============================================================ */

/* ---------- Conversations ---------- */
function _deepMsgOk(model, i) {
  const m = state.messages[i];
  if (!_memSaid(m)) return false;
  const k = model.msgDay[i] - model.d0;
  return k >= 0 && k < model.D && !model.hid[k];
}
/* The cut between "a reply" and "a new conversation", in seconds: EM on a
   two-component Gaussian mixture over log gaps. `gaps` is a Float64Array of
   seconds (> 0). Exposed for the tests. */
function memGapCut(gaps) {
  const n = gaps.length;
  if (n < 30) return 3600;
  // An even sample of at most 50k (EM is O(iterations · sample)).
  const step = Math.max(1, Math.floor(n / 50000));
  const xs = [];
  for (let i = 0; i < n; i += step) xs.push(Math.log(Math.max(1, gaps[i])));
  const S = xs.length;
  const sorted = xs.slice().sort((a, b) => a - b);
  let mu1 = sorted[Math.floor(S * 0.25)], mu2 = sorted[Math.floor(S * 0.9)];
  if (mu2 - mu1 < 0.5) return 3600;                         // one population: the usual hour
  let s1 = 1, s2 = 1, p1 = 0.6;
  const r = new Float64Array(S);
  const lp = (x, mu, s) => -0.5 * ((x - mu) / s) ** 2 - Math.log(s);
  for (let it = 0; it < 60; it++) {
    // E: responsibility of the "inside a conversation" component.
    let n1 = 0;
    for (let k = 0; k < S; k++) {
      const a = Math.log(p1) + lp(xs[k], mu1, s1), b = Math.log(1 - p1) + lp(xs[k], mu2, s2);
      const m = Math.max(a, b);
      r[k] = Math.exp(a - m) / (Math.exp(a - m) + Math.exp(b - m));
      n1 += r[k];
    }
    const n2 = S - n1;
    if (n1 < 3 || n2 < 3) return 3600;
    // M
    let m1 = 0, m2 = 0;
    for (let k = 0; k < S; k++) { m1 += r[k] * xs[k]; m2 += (1 - r[k]) * xs[k]; }
    m1 /= n1; m2 /= n2;
    let v1 = 0, v2 = 0;
    for (let k = 0; k < S; k++) { v1 += r[k] * (xs[k] - m1) ** 2; v2 += (1 - r[k]) * (xs[k] - m2) ** 2; }
    const ns1 = Math.max(0.25, Math.sqrt(v1 / n1)), ns2 = Math.max(0.25, Math.sqrt(v2 / n2));
    const done = Math.abs(m1 - mu1) + Math.abs(m2 - mu2) < 1e-4;
    mu1 = m1; mu2 = m2; s1 = ns1; s2 = ns2; p1 = n1 / S;
    if (done) break;
  }
  if (mu1 > mu2) { [mu1, mu2] = [mu2, mu1]; [s1, s2] = [s2, s1]; p1 = 1 - p1; }
  // Where the two are equally likely, between the means (bisection).
  const f = x => Math.log(p1) + lp(x, mu1, s1) - Math.log(1 - p1) - lp(x, mu2, s2);
  let a = mu1, b = mu2, cut;
  if (f(a) > 0 && f(b) < 0) {
    for (let k = 0; k < 50; k++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; }
    cut = Math.exp((a + b) / 2);
  } else cut = Math.exp((mu1 + mu2) / 2);
  return Math.min(6 * 3600, Math.max(600, cut));
}
/* The conversations of the chat: [{a, b, n, t0, t1, opener, closer, two}],
   plus the cut and, per person, how many they started and closed.
   Cached per data generation. O(N). */
function memSessions() {
  const model = memModel();
  const ck = typeof _mcBaseKey === 'function' ? _mcBaseKey() : model.gen;
  if (_mem.sess && _mem.sess.gen === ck) return _mem.sess.r;
  const msgs = state.messages;
  const idx = [], ts = [];
  for (let i = 0; i < model.N; i++) {
    if (!_deepMsgOk(model, i)) continue;
    const t0 = _msgTimestampMs(msgs[i]);
    if (!t0 || (ts.length && t0 < ts[ts.length - 1])) continue;   // a clock that went back: not a gap
    idx.push(i); ts.push(t0);
  }
  const gaps = new Float64Array(Math.max(0, ts.length - 1));
  for (let k = 1; k < ts.length; k++) gaps[k - 1] = Math.max(1, (ts[k] - ts[k - 1]) / 1000);
  const cut = memGapCut(gaps);
  const sessions = [], opens = new Map(), closes = new Map();
  let start = 0;
  const close = end => {
    if (end < start) return;
    const a = idx[start], b = idx[end], people = new Set();
    for (let k = start; k <= end; k++) people.add(msgs[idx[k]].sender);
    const s = { a, b, n: end - start + 1, t0: ts[start], t1: ts[end], opener: msgs[a].sender, closer: msgs[b].sender, two: people.size >= 2 };
    sessions.push(s);
    if (s.two) {
      opens.set(s.opener, (opens.get(s.opener) || 0) + 1);
      closes.set(s.closer, (closes.get(s.closer) || 0) + 1);
    }
  };
  for (let k = 1; k <= ts.length; k++) {
    if (k === ts.length || gaps[k - 1] > cut) { close(k - 1); start = k; }
  }
  // The longest: by time, a real exchange (two people, ≥ 6 lines).
  let longest = null;
  for (const s of sessions) if (s.two && s.n >= 6 && (!longest || s.t1 - s.t0 > longest.t1 - longest.t0)) longest = s;
  const two = sessions.filter(s => s.two).length;
  const r = { cut, sessions, opens, closes, longest, two };
  _mem.sess = { gen: ck, r };
  return r;
}

/* ---------- Silences and reunions ---------- */
/* [{idx, days, surprise, day}] — the messages that broke the chat's most
   surprising silences, most surprising first. O(conversations). */
function memReunions() {
  const model = memModel();
  const ck = typeof _mcBaseKey === 'function' ? _mcBaseKey() : model.gen;
  if (_mem.reun && _mem.reun.gen === ck) return _mem.reun.r;
  const { sessions } = memSessions();
  const DAY = 86400000, WIN = 60 * DAY;
  const out = [];
  let lo = 0;
  for (let j = 1; j < sessions.length; j++) {
    const prevEnd = sessions[j - 1].t1, gap = sessions[j].t0 - prevEnd;
    if (gap < 7 * DAY) continue;
    // Conversations in the 60 days before the silence began (two pointers).
    while (lo < j && sessions[lo].t0 < prevEnd - WIN) lo++;
    const lambda = (j - lo) / 60;
    const surprise = lambda * gap / DAY;
    if (surprise < 6) continue;
    const i = sessions[j].a;
    const k = model.msgDay[i] - model.d0;
    if (model.muted[k] || (model.hidFp.size && model.hidFp.has(state.fps[i]))) continue;
    out.push({ idx: i, days: Math.round(gap / DAY), surprise, day: model.msgDay[i] });
  }
  out.sort((x, y) => y.surprise - x.surprise);
  _mem.reun = { gen: ck, r: out };
  return out;
}

/* ---------- Chapters ---------- */
const _CH_KEY = { daily: 'mem.ch.daily', most: 'mem.ch.most', few: 'mem.ch.few', some: 'mem.ch.some', quiet: 'mem.ch.quiet' };
/* Optimal partitioning of `c` (counts per week) under a Poisson cost with a
   penalty `beta` per chapter and chapters of at least `minLen` weeks:
   O(W²). → the start of every chapter after the first. Exposed for tests. */
function memChangePoints(c, beta, minLen) {
  const W = c.length;
  const P = new Float64Array(W + 1);
  for (let k = 0; k < W; k++) P[k + 1] = P[k] + c[k];
  const cost = (a, b) => { const s = P[b] - P[a]; return s > 0 ? -s * Math.log(s / (b - a)) : 0; };
  const F = new Float64Array(W + 1).fill(Infinity), last = new Int32Array(W + 1).fill(-1);
  F[0] = -beta;
  for (let t1 = minLen; t1 <= W; t1++) {
    for (let t0 = 0; t0 <= t1 - minLen; t0++) {
      if (F[t0] === Infinity || (t0 > 0 && t0 < minLen)) continue;
      const v = F[t0] + cost(t0, t1) + beta;
      if (v < F[t1]) { F[t1] = v; last[t1] = t0; }
    }
  }
  if (F[W] === Infinity) return [];
  const cps = [];
  for (let t1 = W; last[t1] > 0; t1 = last[t1]) cps.push(last[t1]);
  return cps.reverse();
}
/* The chapters: [{from, to (days), rhythm, perDay, words, firstDay}]. */
function memChapters() {
  const model = memModel();
  const mc = typeof memCoreReady === 'function' ? memCoreReady() : null;
  const w = memWordsReady();
  const ck = `${model.gen}|${mc ? 2 : (w ? 1 : 0)}`;
  if (_mem.chap && _mem.chap.ck === ck) return _mem.chap.r;
  if (mc && typeof mc.chapters === 'function') {
    const r = mc.chapters();
    _mem.chap = { ck, r };
    return r;
  }
  const W = Math.ceil(model.D / 7);
  let r = [];
  if (W >= 16 && model.total >= 100) {
    const c = new Float64Array(W);
    for (let k = 0; k < model.D; k++) if (!model.hid[k]) c[Math.floor(k / 7)] += model.said[k];
    // How bursty the chat is, week to week (1 = as steady as chance): the
    // median of (c_t − c_t−1)² / 2 over the mean of the two.
    const ratios = [];
    for (let k = 1; k < W; k++) { const m = (c[k] + c[k - 1]) / 2; if (m > 0) ratios.push((c[k] - c[k - 1]) ** 2 / 2 / m); }
    ratios.sort((a, b) => a - b);
    const phi = Math.max(1, ratios.length ? ratios[Math.floor(ratios.length / 2)] : 1);
    let beta = 3 * phi * Math.log(W), cps = memChangePoints(c, beta, 6);
    for (let tries = 0; cps.length > 9 && tries < 6; tries++) { beta *= 2; cps = memChangePoints(c, beta, 6); }
    const bounds = [0, ...cps, W];
    for (let s = 0; s + 1 < bounds.length; s++) {
      const kA = bounds[s] * 7, kB = Math.min(model.D, bounds[s + 1] * 7);
      let said = 0, active = 0, visible = 0, firstDay = -1, run = 0, gap = 0;
      for (let k = kA; k < kB; k++) {
        if (model.hid[k]) { run = 0; continue; }
        visible++;
        if (model.said[k]) { said += model.said[k]; active++; run = 0; if (firstDay < 0) firstDay = k + model.d0; }
        else if (++run > gap) gap = run;
      }
      const share = visible ? active / visible : 0;
      const rhythm = share >= 0.85 ? 'daily' : share >= 0.5 ? 'most' : share >= 0.2 ? 'few' : share > 0.03 ? 'some' : 'quiet';
      // Its words: the distinctive word of each of its three busiest months.
      const words = [];
      if (w && w.monthWord) {
        const ms = model.months.filter(mon => { const a = _memDayNo(mon.y, mon.mo, 1) - model.d0; return a + 15 >= kA && a + 15 < kB && mon.said; })
          .sort((x, y) => y.said - x.said).slice(0, 3);
        for (const mon of ms) { const x = w.monthWord.get(mon.k); if (x && !words.includes(x)) words.push(x); }
      }
      // The rate on the days they talked (a chapter with a long silence in it
      // read "a few times a week · 37 a day"), and that silence said aloud.
      r.push({ from: kA + model.d0, to: kB - 1 + model.d0, rhythm, perDay: active ? said / active : 0, said, active, gap, words, firstDay });
    }
    // Neighbours with the same rhythm read as one chapter.
    const merged = [];
    for (const x of r) {
      const p = merged[merged.length - 1];
      if (p && p.rhythm === x.rhythm) { p.to = x.to; p.said += x.said; p.active += x.active; p.gap = Math.max(p.gap, x.gap); p.perDay = p.said / Math.max(1, p.active); for (const ww of x.words) if (p.words.length < 3 && !p.words.includes(ww)) p.words.push(ww); }
      else merged.push(Object.assign({}, x, { words: x.words.slice() }));
    }
    r = merged.length > 1 ? merged : [];
  }
  _mem.chap = { ck, r };
  return r;
}
function memChaptersHTML() {
  const ch = memChapters();
  if (!ch.length) return '';
  let h = `<section class="mem-chapters" aria-labelledby="mem-ch-h"><div class="mem-head"><h2 id="mem-ch-h">${_ME(t('mem.ch.title'))}</h2></div>` +
    `<p class="mem-lead">${_ME(t('mem.ch.lead'))}</p><ol class="mem-ch-list">`;
  ch.forEach((c, k) => {
    const range = t('mem.range', { from: memDayLabel(c.from), to: memDayLabel(c.to) });
    // A chapter with no day of talk (a long silence) has no rate to tell — not "about 0.0" (2026-12-15).
    const rate = c.perDay >= 1 ? Math.round(c.perDay) : 0;
    const rateTxt = rate ? (rate === 1 ? t('mem.ch.rate1') : t('mem.ch.rate', { n: rate.toLocaleString() })) : '';
    h += `<li class="an-card mem-chap" data-rhythm="${c.rhythm}"><div class="mem-ch-head"><div class="mem-ch-n" aria-hidden="true">${k + 1}</div>` +
      `<div class="mem-ch-r"><b>${_ME(t(_CH_KEY[c.rhythm]))}</b>${rateTxt ? `<span class="mem-ch-rate mem-dim">${_ME(rateTxt)}</span>` : ''}</div></div>` +
      `<div class="mem-ch-body"><div class="mem-ch-range mem-dim">${_ME(range)}</div>` +
      (c.gap >= 7 ? `<div class="mem-ch-gap mem-dim">${_ME(t('mem.ch.gap', { n: c.gap.toLocaleString() }))}</div>` : '') +
      (c.words.length ? `<div class="mem-ch-w">${c.words.map(x => `<button type="button" class="mem-chip" data-mem-search="${_ME(x)}">${_ME(x)}</button>`).join('')}</div>` : '') +
      (c.firstDay >= 0 ? `<div class="mem-ch-foot"><button type="button" class="mem-link" data-mem-day="${c.firstDay}">${_ME(t('mem.ch.open'))} →</button></div>` : '') +
      '</div></li>';
  });
  return h + '</ol></section>';
}

/* ---------- The lunar calendar ---------- */
let _lunarFmt;
/* [month (1–12), day, leap] of a day number in the Chinese calendar, or null. */
function memLunar(n) {
  if (_lunarFmt === undefined) { try { _lunarFmt = new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric', timeZone: 'UTC' }); } catch (_) { _lunarFmt = null; } }
  if (!_lunarFmt) return null;
  const [y, mo, d] = _memYMD(n);
  let M = 0, D = 0, leap = false;
  for (const p of _lunarFmt.formatToParts(new Date(Date.UTC(y, mo, d, 12)))) {
    if (p.type === 'month') { M = parseInt(p.value, 10); leap = /bis/.test(p.value); } else if (p.type === 'day') D = parseInt(p.value, 10);
  }
  return M && D ? [M, D, leap] : null;
}
const _FEST_KEY = { spring: 'mem.fest.spring', eve: 'mem.fest.eve', lantern: 'mem.fest.lantern', dragon: 'mem.fest.dragon', qixi: 'mem.fest.qixi', midautumn: 'mem.fest.midautumn', double9: 'mem.fest.double9' };
/* The same names, short enough for a day's square of the calendar. */
const _FEST_SHORT = { spring: 'mem.festS.spring', eve: 'mem.festS.eve', lantern: 'mem.festS.lantern', dragon: 'mem.festS.dragon', qixi: 'mem.festS.qixi', midautumn: 'mem.festS.midautumn', double9: 'mem.festS.double9' };
const _LUNAR_FEST = { '1/1': 'spring', '1/15': 'lantern', '5/5': 'dragon', '7/7': 'qixi', '8/15': 'midautumn', '9/9': 'double9' };
/* The festival of a day number ('eve' for 除夕, the day before 春节), or ''. */
function memFestival(n) {
  const l = memLunar(n);
  if (!l || l[2]) return '';
  const f = _LUNAR_FEST[l[0] + '/' + l[1]];
  if (f) return f;
  const nx = memLunar(n + 1);
  return nx && !nx[2] && nx[0] === 1 && nx[1] === 1 ? 'eve' : '';
}
/* A lunar date as Chinese writes it: 八月十五, 闰二月初一; in English "8th
   lunar month, day 15". */
function memLunarLabel(l, hanzi) {
  if (CURRENT_LANG !== 'zh' && !hanzi) return t('mem.lunar.date', { m: l[0], d: l[1] });
  const N = '〇一二三四五六七八九十';
  const mon = (l[2] ? '闰' : '') + (l[0] === 1 ? '正' : l[0] === 11 ? '冬' : l[0] === 12 ? '腊' : l[0] <= 10 ? N[l[0]] : '十' + N[l[0] - 10]) + '月';
  const d = l[1];
  const day = d <= 10 ? '初' + N[d] : d < 20 ? '十' + N[d - 10] : d === 20 ? '二十' : d < 30 ? '廿' + N[d - 20] : '三十';
  return mon + day;
}
/* Does this chat write Chinese? (≥ 3 % of a sample of messages.) Cached. */
function memChineseChat() {
  const model = memModel();
  if (_mem.zhChat && _mem.zhChat.gen === model.gen) return _mem.zhChat.r;
  let n = 0, han = 0;
  const step = Math.max(1, Math.floor(model.N / 3000));
  for (let i = 0; i < model.N; i += step) {
    const m = state.messages[i];
    if (!m.text || !_memSaid(m)) continue;
    n++;
    if (/\p{Script=Han}/u.test(m.text)) han++;
  }
  const r = n > 0 && han / n >= 0.03;
  _mem.zhChat = { gen: model.gen, r };
  return r;
}
/* The days of earlier years with today's lunar date: [{day, ago, fest}]. */
function memLunarDays(model, now) {
  if (!memChineseChat() && CURRENT_LANG !== 'zh') return [];
  const todayNo = _memDayNo(now.getFullYear(), now.getMonth(), now.getDate());
  const ck = `${typeof _mcBaseKey === 'function' ? _mcBaseKey() : model.gen}|${todayNo}`;
  if (_mem.lunarDays && _mem.lunarDays.ck === ck) return _mem.lunarDays.r;
  const L = memLunar(todayNo);
  if (!L) return [];
  const fest = memFestival(todayNo);
  const [yFirst] = _memYMD(model.d0);
  const out = [];
  // Only years with talk near the date: a day found in a silent year is never
  // shown, and a damaged date once put the chat's start 1,800 years back —
  // 180,000 lunar look-ups, 6 s on opening Memories (test:fuzz). O(D) + O(years
  // with talk · 101).
  const talked = new Set();
  for (let k = 0; k < model.D; k++) if (model.said[k]) talked.add(_memYMD(model.d0 + k)[0]);
  for (let y = now.getFullYear() - 1; y >= yFirst; y--) {
    if (!talked.has(y) && !talked.has(y - 1) && !talked.has(y + 1)) continue;
    const g = _memDayNo(y, now.getMonth(), now.getDate());
    // The same lunar date is within ~50 days of the same Gregorian one.
    let hit = -1;
    for (let off = -50; off <= 50 && hit < 0; off++) {
      const n = g + off, l = memLunar(n);
      if (!l) continue;
      if (fest === 'eve' ? memFestival(n) === 'eve' : (l[0] === L[0] && l[1] === L[1] && l[2] === L[2])) hit = n;
    }
    if (hit < 0 || hit === g) continue;                        // the same as On this day: shown there
    out.push({ day: hit, ago: now.getFullYear() - y, fest, lunar: L });
  }
  _mem.lunarDays = { ck, r: out };
  return out;
}

/* ---------- Lenses that learn ---------- */
function memLensWeight(lens) {
  const st = state.chatMeta && state.chatMeta.story, L = st && st.lens && st.lens[lens];
  const up = L ? L[0] || 0 : 0, down = L ? L[1] || 0 : 0;
  return 0.4 + 1.2 * (up + 2) / (up + down + 4);
}
/* +1 (opened, kept) or −1 (another, ✕) for today's lens; once per lens,
   sign and day. */
function memLensFeedback(sign) {
  const meta = state.chatMeta, st = meta && meta.story, cur = st && st.today;
  if (!cur || !cur.lens) return;
  const today = _memToday();
  const lens = Object.assign({}, st.lens || {});
  const L = (lens[cur.lens] || [0, 0, 0, 0]).slice(0, 4);
  while (L.length < 4) L.push(0);
  const slot = sign > 0 ? 2 : 3;
  if (L[slot] === today) return;
  L[slot] = today;
  if (sign > 0) L[0] = (L[0] || 0) + 1; else L[1] = (L[1] || 0) + 1;
  lens[cur.lens] = L;
  meta.story = { ...st, lens };
  dbUpdate(meta.chatId, rec => { rec.story = meta.story; });
}
/* The signal a click inside Today's memory gives, if any. */
function memDailySignal(el) {
  if (!el || !el.closest || !el.closest('.mem-daily')) return;
  const d = el.dataset || {};
  if (d.memAnother !== undefined || d.memHideIdx !== undefined || d.memHideDay !== undefined || d.memHideWord !== undefined) memLensFeedback(-1);
  else if (d.memGo !== undefined || d.memDay !== undefined || d.memPhoto !== undefined || d.memPlay !== undefined) memLensFeedback(1);
  else if (d.memKeep !== undefined && !(state.chatMeta && state.chatMeta.bookmarks && state.chatMeta.bookmarks[d.memKeep])) memLensFeedback(1);
}

/* ---------- Dates that come back ----------
   Birthdays and anniversaries the chat itself shows: wishes ("happy
   birthday", hbd, 生日快乐, 生快, "happy anniversary", 周年快乐, 纪念日快乐)
   on the same date in at least two years — on the Gregorian calendar, or on
   the lunar one when the Gregorian date moves and the lunar one stays (a
   lunar birthday). Whose: in a chat of two, the one who did NOT write most of
   the wishes (they were written to them); otherwise unnamed. Inferred, so
   it is worded as a question and ✕ takes it away (a hidden day).
   O(N) for the wishes, then O(w · log w) to group them. */
const _WISH_BDAY = /happy\s*(?:b[\s-]*day|birth\s*day|bday)|\bhbd\b|生日快乐|生快|生日快樂/i;
const _WISH_ANNIV = /happy\s*anniversary|周年快乐|週年快樂|纪念日快乐|紀念日快樂/i;
function memAnniversaries() {
  const model = memModel();
  const ck = typeof _mcBaseKey === 'function' ? _mcBaseKey() : model.gen;
  if (_mem.anniv && _mem.anniv.gen === ck) return _mem.anniv.r;
  const msgs = state.messages, wishes = [];
  for (let i = 0; i < model.N; i++) {
    const m = msgs[i];
    if (!m.text || m.text.length > 400 || !_deepMsgOk(model, i)) continue;
    const kind = _WISH_BDAY.test(m.text) ? 'bday' : _WISH_ANNIV.test(m.text) ? 'anniv' : '';
    if (!kind) continue;
    const n = model.msgDay[i];
    if (model.muted[n - model.d0]) continue;
    wishes.push({ i, n, kind, who: m.sender });
  }
  const out = [];
  for (const kind of ['bday', 'anniv']) {
    const W = wishes.filter(w => w.kind === kind);
    if (W.length < 2) continue;
    // Group by a calendar key; a wish a day late or early counts (±1).
    const group = keyOf => {
      const g = new Map();
      for (const w of W) { const k = keyOf(w.n); if (k == null) continue; if (!g.has(k)) g.set(k, []); g.get(k).push(w); }
      const res = [];
      for (const [k, ws] of g) {
        const near = ws.slice();
        for (const d of [-1, 1]) for (const w of W) { const k2 = keyOf(w.n - d); if (k2 === k && !near.includes(w)) near.push(w); }
        const years = new Map();
        for (const w of near) { const y = _memYMD(w.n)[0]; if (!years.has(y)) years.set(y, w); }
        if (years.size >= 2) res.push({ k, years, n: near.length });
      }
      return res.sort((a, b) => b.years.size - a.years.size || b.n - a.n);
    };
    const greg = group(n => { const [, mo, d] = _memYMD(n); return mo * 100 + d; });
    const lunar = memLunar(model.d0) ? group(n => { const l = memLunar(n); return l && !l[2] ? l[0] * 100 + l[1] : null; }) : [];
    const used = new Set();
    const take = (g, cal) => {
      for (const x of g) {
        const ws = [...x.years.values()];
        if (ws.some(w => used.has(w.i))) continue;
        // A lunar date only when the Gregorian dates really moved (≥ 5 days apart).
        if (cal === 'lunar') { const ds = ws.map(w => { const [, mo, d] = _memYMD(w.n); return mo * 31 + d; }); if (Math.max(...ds) - Math.min(...ds) < 5) continue; }
        ws.forEach(w => used.add(w.i));
        let name = '';
        const ppl = state.senders.filter(Boolean);
        if (ppl.length === 2) {
          const by = new Map();
          for (const w of W) if (ws.some(v => Math.abs(v.n - w.n) <= 1)) by.set(w.who, (by.get(w.who) || 0) + 1);
          const top = [...by.entries()].sort((a, b) => b[1] - a[1]);
          if (top.length && (top.length === 1 || top[0][1] >= 2 * top[1][1])) name = ppl.find(p => p !== top[0][0]) || '';
        }
        out.push({ kind, cal, key: x.k, years: ws.sort((a, b) => a.n - b.n).map(w => ({ y: _memYMD(w.n)[0], idx: w.i, day: w.n })), name });
      }
    };
    take(greg, 'greg');
    take(lunar, 'lunar');
  }
  out.sort((a, b) => b.years.length - a.years.length);
  const r = out.slice(0, 12);
  _mem.anniv = { gen: ck, r };
  return r;
}
/* Does day `n` fall on one of these dates (its Gregorian or lunar key)? */
function memAnnivOn(n, list) {
  if (!list.length) return null;
  const [, mo, d] = _memYMD(n), g = mo * 100 + d;
  let l = null;
  for (const a of list) {
    if (a.cal === 'greg' && a.key === g) return a;
    if (a.cal === 'lunar') { if (l === null) { const x = memLunar(n); l = x && !x[2] ? x[0] * 100 + x[1] : -1; } if (a.key === l) return a; }
  }
  return null;
}
function memAnnivLabel(a) {
  const when = a.cal === 'lunar' ? memLunarLabel([Math.floor(a.key / 100), a.key % 100, false]) : memMonthDayLabel(Math.floor(a.key / 100), a.key % 100);
  const who = a.name ? getResolvedDisplayName(a.name) || a.name : '';
  if (a.kind === 'bday') return who ? t('mem.anniv.bdayOf', { name: who, when }) : t('mem.anniv.bday', { when });
  return t('mem.anniv.anniv', { when });
}
function memMonthDayLabel(mo, d) {
  return new Intl.DateTimeFormat(_memLocale(), { month: 'long', day: 'numeric' }).format(new Date(2024, mo, d));
}
function memAnnivHTML() {
  const list = memAnniversaries();
  if (!list.length) return '';
  let h = `<h3 class="mem-h3">${_ME(t('mem.anniv.title'))}</h3><div class="mem-anniv">`;
  for (const a of list) {
    h += `<div class="an-card mem-anniv-c">${memHideBtn('data-mem-hide-day', _memIso(a.years[a.years.length - 1].day), 'mem.hideDay')}` +
      `<div class="mem-anniv-t">${icon(a.kind === 'bday' ? 'star' : 'heart')} <b>${_ME(memAnnivLabel(a))}</b></div><div class="mem-chips">` +
      a.years.map(x => `<button type="button" class="mem-chip" data-mem-go="${x.idx}">${x.y}</button>`).join('') + '</div></div>';
  }
  return h + `</div><p class="mem-hint">${_ME(t('mem.anniv.note'))}</p>`;
}

/* ---------- The month calendar ----------
   A real calendar of one month at a time, Monday first: each day with how
   much was said (the same five tints as the year grid), the Chinese lunar
   date under it in a chat that writes Chinese (初一 shows the month,
   festivals by name), and its marks: ♡ a kept message, ★ an important day,
   🎂 a date that comes back. ‹ › to the month before / after with messages.
   A click opens the day under it (the same peek as the year grid). O(42). */
function memMonthCal(model) {
  if (!model.D) return '';
  const zh = memChineseChat() || CURRENT_LANG === 'zh';
  let ym = _mem.calMonth;
  const [yA, mA] = _memYMD(model.d0), [yB, mB] = _memYMD(model.d1);
  const minYm = yA * 12 + mA, maxYm = yB * 12 + mB;
  if (ym == null || ym < minYm || ym > maxYm) {
    const n = _mem.peekDay != null ? _mem.peekDay : memTalkedDay(model, model.d1 + 1, -1);
    const [y, mo] = _memYMD(n >= 0 ? n : model.d1);
    ym = y * 12 + mo;
  }
  _mem.calMonth = ym;
  const y = Math.floor(ym / 12), mo = ym % 12;
  const first = _memDayNo(y, mo, 1), days = _memDayNo(y, mo + 1, 1) - first, off = (new Date(y, mo, 1).getDay() + 6) % 7;
  let max = 1;
  for (let k = 0; k < model.D; k++) if (!model.hid[k] && model.said[k] > max) max = model.said[k];
  const lmax = Math.log1p(max);
  const kept = new Set();
  const bms = (state.chatMeta && state.chatMeta.bookmarks) || {};
  for (const k of Object.keys(bms)) { const i = parseInt(k, 10); if (i >= 0 && i < model.N) kept.add(model.msgDay[i]); }
  const burst = new Set();
  for (const b of model.bursts) for (let n = b.from; n <= b.to; n++) burst.add(n);
  const ann = memAnniversaries();
  // The month before / after that has messages.
  const monthHas = v => { const a = _memDayNo(Math.floor(v / 12), v % 12, 1), b = _memDayNo(Math.floor(v / 12), v % 12 + 1, 1); for (let n = Math.max(a, model.d0); n < Math.min(b, model.d1 + 1); n++) { const k = n - model.d0; if (model.said[k] && !model.hid[k]) return true; } return false; };
  let prev = -1, next = -1;
  for (let v = ym - 1; v >= minYm; v--) if (monthHas(v)) { prev = v; break; }
  for (let v = ym + 1; v <= maxYm; v++) if (monthHas(v)) { next = v; break; }
  const nav = (v, key, ch) => `<button type="button" class="mem-x mem-peek-nav mem-mcal-${ch === '‹' ? 'prev' : 'next'}" ${v < 0 ? 'disabled' : `data-mem-month="${v}"`} title="${_ME(t(key))}" aria-label="${_ME(t(key))}">${ch}</button>`;
  const wdFmt = new Intl.DateTimeFormat(_memLocale(), { weekday: 'short' });
  // One tab stop: the open day if it is in this month, else its first day with messages.
  let tabDay = -1;
  for (let d = 1; d <= days; d++) { const n = first + d - 1, k = n - model.d0; if (k >= 0 && k < model.D && model.said[k] && !model.hid[k]) { if (tabDay < 0 || n === _mem.peekDay) tabDay = n; } }
  let h = `<div class="an-card mem-mcal" id="mem-mcal"><div class="mem-peek-h">${nav(prev, 'mem.cal.prev', '‹')}<div class="mem-mcal-t"><b>${_ME(memMonthLabel(y, mo, true))}</b></div>${nav(next, 'mem.cal.next', '›')}</div>` +
    `<div class="mem-mcal-g" role="group" aria-label="${_ME(memMonthLabel(y, mo, true))}">` +
    [0, 1, 2, 3, 4, 5, 6].map(k => `<div class="mem-mcal-wd" aria-hidden="true">${_ME(wdFmt.format(new Date(2024, 0, 1 + k)))}</div>`).join('');
  for (let k = 0; k < off; k++) h += '<div class="mem-mcal-pad" aria-hidden="true"></div>';
  for (let d = 1; d <= days; d++) {
    const n = first + d - 1, k = n - model.d0, inChat = k >= 0 && k < model.D;
    const v = inChat && !model.hid[k] ? model.said[k] : 0;
    const lvl = v ? Math.max(1, Math.min(4, Math.ceil(Math.log1p(v) / lmax * 4))) : 0;
    let sub = '';
    if (zh) {
      const l = memLunar(n), f = memFestival(n);
      if (f) sub = `<span class="mem-mcal-f">${_ME(t(_FEST_SHORT[f]))}</span>`;
      else if (l) sub = `<span class="mem-mcal-l${l[1] === 1 ? ' mem-mcal-l1' : ''}">${_ME(l[1] === 1 ? memLunarLabel(l, true).replace(/初一$/, '') : memLunarLabel(l, true).replace(/^.*月/, ''))}</span>`;
    }
    const a = memAnnivOn(n, ann);
    const marks = (kept.has(n) ? '<i class="mem-mk-k" aria-hidden="true">♡</i>' : '') + (burst.has(n) ? '<i class="mem-mk-b" aria-hidden="true">★</i>' : '') + (a ? '<i class="mem-mk-a" aria-hidden="true">🎂</i>' : '');
    const label = `${memDayLabel(n, true)}: ${inChat && model.hid[k] ? t('mem.hiddenByYou') : memNMsgs(v)}${a ? ' · ' + memAnnivLabel(a) : ''}${kept.has(n) ? ' · ' + t('mem.keepOff') : ''}`;
    const cls = `mem-mcal-d mem-l${lvl}${n === _mem.peekDay ? ' mem-csel' : ''}${inChat && model.hid[k] ? ' mem-mcal-h' : ''}`;
    // The name is the visible day and lunar date, then the description
    // (WCAG 2.5.3: what is seen is part of what is said).
    h += v ? `<button type="button" class="${cls}" data-mem-peek="${n}" tabindex="${n === tabDay ? 0 : -1}"><span class="mem-mcal-n">${d}</span>${sub}<span class="mem-mcal-m">${marks}</span><span class="sr-only">, ${_ME(label)}</span></button>`
      : `<div class="${cls}"><span class="mem-mcal-n">${d}</span>${sub}<span class="mem-mcal-m">${marks}</span></div>`;
  }
  return h + '</div></div>';
}

/* ---------- Photos that are moments, not screenshots ----------
   2026-12-04, from a real chat's Story: most months stood for themselves with
   a screenshot or a photographed page. A chat sends plenty of both, and they
   are rarely the moment worth seeing again. Each photo's small fingerprint
   (the 16×16 grey grid and 4×4 colour of the photo-copies search, 25-photo-
   copies.js, kept with the cached previews) says enough:
     - a phone screenshot is tall and narrow (width / height < 0.58);
     - a screen or a page is mostly flat light background with little colour:
       ≥ 40 % of the grid near white and the colour spread < 10, or ≥ 60 %
       near white, or one grey level covering ≥ 55 % of the grid with almost
       no colour (a dark-mode screen);
   anything else is a photo. Unknown until its fingerprint is made — then
   the month's photo is chosen among the photos first, then the unknown ones,
   and only a month with nothing else shows a screenshot. O(256) a photo. */
function memPhotoLook(name) {
  if (!name) return 0;
  const key = String(name).toLowerCase();
  const th = _copyThumbsGen === state.loadGen ? _copyThumbs.get(key) : undefined;
  if (!th) {
    const sh = typeof _mediaShape !== 'undefined' && _mediaShape.get(key);
    return sh && sh.w && sh.h && sh.w / sh.h < 0.58 ? -1 : 0;
  }
  if (th.ar < 0.58 || th.ar > 3) return -1;
  let white = 0;
  const hist = new Uint16Array(16);
  for (let p = 0; p < 256; p++) { const v = th.g[p]; if (v >= 220) white++; hist[v >> 4]++; }
  let chroma = 0;
  for (let p = 0; p < 16; p++) chroma += Math.abs(th.c[p * 2] - 128) + Math.abs(th.c[p * 2 + 1] - 128);
  chroma /= 16;
  const flat = Math.max(...hist) / 256;
  white /= 256;
  return (white >= 0.4 && chroma < 10) || white >= 0.6 || (flat >= 0.55 && chroma < 6) ? -1 : 1;
}
/* The photos to choose from: moments first. O(pool). */
function memPhotoChoices(pool) {
  const looks = pool.map(i => memPhotoLook(state.messages[i].attachment));
  const good = pool.filter((_, k) => looks[k] > 0);
  if (good.length) return good;
  const ok = pool.filter((_, k) => looks[k] >= 0);
  return ok.length ? ok : pool;
}
/* Learn the photos' looks in the background once Memories is open: up to
   PHOTO_LOOK_PER_MONTH spread over each month (the fingerprints are kept with
   the cached previews, so a later visit decodes nothing), three at a time.
   Nothing on screen changes while the reader looks; what is learned is used
   from the next page drawn. */
const PHOTO_LOOK_PER_MONTH = 10;
let _photoLookGen = -1;
async function memLearnPhotoLooks() {
  const gen = dataGen();
  if (_photoLookGen === gen || typeof _copyThumb !== 'function') return;
  _photoLookGen = gen;
  const model = memModel(), names = [];
  for (const mon of model.months) {
    const pool = mon.photoPool.filter(i => hasMedia(state.messages[i].attachment));
    const step = Math.max(1, pool.length / PHOTO_LOOK_PER_MONTH);
    for (let x = 0; x < pool.length && names.length < 4000; x += step) names.push(state.messages[pool[Math.floor(x)]].attachment);
  }
  let next = 0;
  const worker = async () => {
    while (next < names.length) {
      if (gen !== dataGen()) return;
      const name = names[next++];
      try { await _copyThumb(name); } catch (_) { /* not a picture */ }
      await yieldToUI();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}
