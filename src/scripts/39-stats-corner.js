/* ============================================================
   THE CHAT IN NUMBERS (2026-12-03). Lai: "the chat statistics — research the
   online tools and do a top-level statistics memory corner, such as the
   common words". The chat-analyzer apps of 2025–26 (WhatStats, Chatalyzer,
   Whally, Chatly, WaRecap, the Python analyzers) all lead with the same
   handful: messages per person, most used words and emoji, who texts
   first, who replies fastest, the longest streak, the favourite hour, the
   busiest day, laughs, calls, the longest message, media. Most of them
   upload the chat or sit behind a paywall; here it is on the device, and
   every number is a door: a tap goes to the day or the message it counts.

   Above the detailed charts of the Numbers page:
     facts      — big friendly tiles (span, streak with its dates, busiest
                  day, favourite hour, who says the first word of the day,
                  quickest reply, laughs, calls, longest message, words);
     what is said most — words, phrases, whole messages sent again and
                  again, emoji and expressions (41-word-stats.js), everyone
                  and each person, a tap searches;
     side by side — one row per measure, one column per person (≤ 6).
   Event lines never count (isEventKind), except calls in their own tile;
   hidden periods and hidden copies are left out, as everywhere.

   Cost: one message at a time inside the Numbers page's own pass
   (numbersStep, 10) + O(D) over the days (memModel's, cached); the words are
   read in the background (41-word-stats.js). Kept until the chat or a
   correction changes. What a message's own text gives (words, emoji,
   laughs) is kept per message (_stTextOf) — it does not change with a
   correction or the language. The pass runs ahead in idle time once
   Memories is opened (statsPrefill: never while the chat itself is being
   read or dragged).
   ============================================================ */
/* A call's length as WhatsApp writes it ("12 min", "1:02:03", "1 小时 5 分钟",
   "45 sec") → seconds, or 0 when it can't be read. */
function _stCallSecs(s) {
  if (!s) return 0;
  s = String(s);
  const c = s.match(/(\d+):(\d{2})(?::(\d{2}))?/);
  if (c) return c[3] !== undefined ? (+c[1]) * 3600 + (+c[2]) * 60 + (+c[3]) : (+c[1]) * 60 + (+c[2]);
  let secs = 0;
  const re = /(\d+(?:[.,]\d+)?)\s*([^\d\s,.·]+)/gu;
  let m;
  while ((m = re.exec(s)) !== null) {
    const v = parseFloat(m[1].replace(',', '.')), u = m[2].toLowerCase();
    if (/^(h|hr|hour|std|heure|ore|ora|uur|godz|saat|hora|小|時|时|시|ч|tim|óra|jam)/u.test(u)) secs += v * 3600;
    else if (/^(s|sec|seg|sek|秒|초|сек|det)/u.test(u)) secs += v;
    else secs += v * 60;
  }
  return Math.round(secs);
}
function _stHours(secs) {
  // Whole minutes first, so 59.5 minutes is "1 h", not "60 min"; no "6 h 0 min" (2026-12-16).
  const all = Math.round(secs / 60), h = Math.floor(all / 60), m = all % 60;
  if (!h) return t('st.m', { m });
  return m ? t('st.hm', { h: h.toLocaleString(), m }) : t('st.h', { h: h.toLocaleString() });
}
function _stName(s) { return getResolvedDisplayName(s) || s || ''; }
/* Words, emoji and laughs of one message's own text, kept on the message
   (checked against the text, so an edit of the text is seen). O(length) once. */
const _stText = new WeakMap();
function _stTextOf(m) {
  const tx = memOwnText(m);
  if (!tx) return null;
  let c = _stText.get(m);
  if (!c || c.tx !== tx) {
    const e = tx.match(EMOJI_RE);
    c = { tx, w: _countWords(tx), e: e ? e.length : 0, l: mcLaughCount(tx) };
    _stText.set(m, c);
  }
  return c;
}
/* Once per chat, from the first Memories open: the Numbers page's counts, in idle
   slices of ~8 ms (a newer chat stops it; Numbers finishes what is left itself). */
let _stPrefillGen = -1;
function statsPrefill() {
  if (_stPrefillGen === state.loadGen) return;
  _stPrefillGen = state.loadGen;
  const gen = state.loadGen;
  const later = f => (typeof requestIdleCallback === 'function' ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 200));
  const step = () => { if (gen === state.loadGen && !numbersStep(8)) later(step); };
  later(step);
}

/* The tiles' own counts, fed one message at a time by the Numbers pass (_numCount). */
function statsCornerStart() {
  return { per: new Map(), laughs: 0, calls: 0, callSecs: 0, longest: -1, longestLen: 0, total: 0, words: 0, photos: 0, voice: 0, stickers: 0, videos: 0, lastDay: null };
}
function statsCornerAdd(c, m, i, periods) {
  if (periods && inHiddenPeriod(m, periods)) return;
  if (m.kind === 'call') {
    const o = m.meta && m.meta.outcome;
    if (o !== 'missed' && o !== 'no-answer' && o !== 'cancelled') { c.calls++; c.callSecs += _stCallSecs(m.meta && m.meta.duration); }
    return;
  }
  if (m.isSystem || isEventKind(m) || m.hiddenCopy || m._isReactionRecord) return;
  const s = m.sender || '';
  let p = c.per.get(s);
  if (!p) { p = { name: s, n: 0, words: 0, textN: 0, emoji: 0, laughs: 0, photos: 0, voice: 0, stickers: 0, videos: 0, firstOfDay: 0 }; c.per.set(s, p); }
  p.n++; c.total++;
  if (m.date !== c.lastDay) { c.lastDay = m.date; p.firstOfDay++; }
  if (m.isDeleted) return;
  const mt = memMediaType(m);
  if (mt === 'photo') { p.photos++; c.photos++; } else if (mt === 'audio') { p.voice++; c.voice++; }
  else if (mt === 'sticker') { p.stickers++; c.stickers++; } else if (mt === 'video') { p.videos++; c.videos++; }
  const x = _stTextOf(m);
  if (!x) return;
  p.words += x.w; p.textN++; c.words += x.w;
  p.emoji += x.e;
  if (x.l) { p.laughs += x.l; c.laughs += x.l; }
  if (x.tx.length > c.longestLen && m.kind === 'text') { c.longestLen = x.tx.length; c.longest = i; }
}
/* Every message counted: the tiles' facts. J = the Numbers counts (hours, weekdays, replies). */
function statsCornerEnd(c, J) {
  const model = memModel();
  // The longest run of days in a row, and the busiest day (memModel's days:
  // hidden periods already out).
  let run = 0, best = 0, bestEnd = -1, busy = -1, busyN = 0, talked = 0;
  for (let k = 0; k < model.D; k++) {
    const v = model.hid[k] ? 0 : model.said[k];
    if (v) { talked++; run++; if (run > best) { best = run; bestEnd = k; } } else run = 0;
    if (v > busyN) { busyN = v; busy = k; }
  }
  let hour = -1, hourN = 0, dow = -1, dowN = 0;
  J.hourCounts.forEach((v, h) => { if (v > hourN) { hourN = v; hour = h; } });
  J.dowCounts.forEach((v, d) => { if (v > dowN) { dowN = v; dow = d; } });
  const people = [...c.per.values()].filter(p => p.n).sort((a, b) => b.n - a.n);
  return {
    total: c.total, words: c.words, talked, photos: c.photos, voice: c.voice, stickers: c.stickers, videos: c.videos, laughs: c.laughs,
    calls: c.calls, callSecs: c.callSecs, longest: c.longest, longestLen: c.longestLen, hour, dow, people,
    reply: new Map(J.responseStats.map(r => [r.sender, r.medianMs])), fastest: J.responseStats[0] || null,
    streak: best, streakFrom: bestEnd >= 0 ? bestEnd - best + 1 + model.d0 : -1, streakTo: bestEnd + model.d0,
    busy: busy >= 0 ? busy + model.d0 : -1, busyN,
  };
}

function _stTile(num, sub, attr) {
  const inner = `<div class="an-stat-num">${_ME(num)}</div><div class="an-stat-sub">${_ME(sub)}</div>`;
  return attr ? `<button type="button" class="an-card st-tile" ${attr}>${inner}</button>` : `<div class="an-card st-tile">${inner}</div>`;
}
/* The top of the Numbers page. '' when nothing was said. */
function statsCorner(d) {
  if (!d.total) return '';
  const solo = d.people.length < 2;
  let h = `<div class="mem-head"><h2>${_ME(t('st.title'))}</h2></div><p class="mem-lead">${_ME(t('st.lead'))}</p><div class="st-facts">`;
  h += _stTile(d.total.toLocaleString(), d.total === 1 ? t('st.message1') : d.talked === 1 ? t('st.messagesDay1') : t('st.messages', { days: d.talked.toLocaleString(), rate: (d.total / Math.max(1, d.talked)).toFixed(1) }));
  if (d.streak > 1) h += _stTile(t('st.nDays', { n: d.streak.toLocaleString() }), t('st.streak', { range: t('mem.range', { from: memDayLabel(d.streakFrom), to: memDayLabel(d.streakTo) }) }), `data-mem-day="${d.streakFrom}"`);
  if (d.busy >= 0) h += _stTile(memDayLabel(d.busy), (d.busyN === 1 ? t('st.busiest1') : t('st.busiest', { n: d.busyN.toLocaleString() })), `data-mem-day="${d.busy}"`);
  if (d.hour >= 0) {
    const part = d.hour >= 5 && d.hour < 12 ? 'st.morning' : d.hour >= 12 && d.hour < 17 ? 'st.afternoon' : d.hour >= 17 && d.hour < 22 ? 'st.evening' : 'st.night';
    const dows = [t('analytics.dowSun'), t('analytics.dowMon'), t('analytics.dowTue'), t('analytics.dowWed'), t('analytics.dowThu'), t('analytics.dowFri'), t('analytics.dowSat')];
    // The hour as the year says it (8 PM, 晚上8点), not a clock time (2026-12-16).
    h += _stTile(_yrHour(d.hour), t('st.hour', { part: t(part), dow: dows[d.dow] || '' }));
  }
  if (!solo) {
    const first = d.people.slice().sort((a, b) => b.firstOfDay - a.firstOfDay)[0];
    const days = d.people.reduce((s, p) => s + p.firstOfDay, 0);
    h += _stTile(_stName(first.name), t('st.firstWord', { pct: Math.round(first.firstOfDay / Math.max(1, days) * 100) }));
    const fast = d.fastest;
    if (fast) h += _stTile(humaniseDuration(fast.medianMs), t('st.reply', { name: _stName(fast.sender) }));
  }
  // Conversations (42-memories-deep.js: the chat cut where a silence is longer
  // than this chat's own "a new conversation" gap, learnt by a 2-part mixture).
  const ss = memSessions();
  if (ss.two && ss.longest) h += _stTile(ss.two.toLocaleString(), t('st.convs', { time: humaniseDuration(ss.longest.t1 - ss.longest.t0), date: memDayLabel(memModel().msgDay[ss.longest.a]) }), `data-mem-go="${ss.longest.a}"`);
  if (!solo && ss.two >= 5) {
    const top = [...ss.opens.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top) h += _stTile(_stName(top[0]), t('st.opens', { pct: Math.round(top[1] / ss.two * 100) }));
  }
  if (d.laughs) h += _stTile(d.laughs.toLocaleString(), t('st.laughs'));
  if (d.calls) h += _stTile(d.calls.toLocaleString(), d.callSecs ? t(d.calls === 1 ? 'st.callTime1' : 'st.callsTime', { time: _stHours(d.callSecs) }) : t(d.calls === 1 ? 'st.call1' : 'st.calls'));
  if (d.longest >= 0 && d.longestLen >= 40) h += _stTile(t('st.chars', { n: d.longestLen.toLocaleString() }), t('st.longest', { name: _stName(state.messages[d.longest].sender), date: memDayLabel(memModel().msgDay[d.longest]) }), `data-mem-go="${d.longest}"`);
  if (d.words) h += _stTile(d.words.toLocaleString(), t('st.words', { pages: Math.max(1, Math.round(d.words / 300)).toLocaleString() }));
  if (d.photos + d.voice + d.stickers + d.videos) {
    // "33 photos · voice messages 1 · videos 2" — the rest only when there are any.
    const more = [['st.row.voice', d.voice], ['st.row.stickers', d.stickers], ['st.row.videos', d.videos]].filter(x => x[1]).map(([k, n]) => `${t(k)} ${n.toLocaleString()}`);
    h += _stTile(d.photos.toLocaleString(), [t(d.photos === 1 ? 'st.photo1' : 'st.photos')].concat(more).join(' · '), 'data-mem-page="collections"');
  }
  h += '</div>';
  // What is said most: words, phrases, whole messages, emoji, laughs (41-word-stats.js).
  h += statsSay();
  // Side by side: one column per person (≤ 6), one row per measure.
  if (!solo) {
    const ps = d.people.slice(0, 6);
    const rows = [
      ['st.row.msgs', p => `${p.n.toLocaleString()} · ${Math.round(p.n / d.total * 100)}%`],
      ['st.row.wpm', p => (p.textN ? (p.words / p.textN).toFixed(1) : '—')],
      ['st.row.first', p => p.firstOfDay.toLocaleString()],
      ['st.row.opens', p => (memSessions().opens.get(p.name) || 0).toLocaleString()],
      ['st.row.reply', p => (d.reply.has(p.name) ? humaniseDuration(d.reply.get(p.name)) : '—')],
      ['st.row.laughs', p => p.laughs.toLocaleString()],
      ['st.row.emoji', p => p.emoji.toLocaleString()],
      ['st.row.photos', p => p.photos.toLocaleString()],
      ['st.row.voice', p => p.voice.toLocaleString()],
      ['st.row.stickers', p => p.stickers.toLocaleString()],
    ].filter(([k]) => { // a count nobody has ("Laughs 0 · 0") is left out
      const f = { 'st.row.laughs': 'laughs', 'st.row.emoji': 'emoji', 'st.row.photos': 'photos', 'st.row.voice': 'voice', 'st.row.stickers': 'stickers' }[k];
      return !f || ps.some(p => p[f]);
    });
    h += `<h3 class="mem-h3">${_ME(t('st.side'))}</h3><div class="an-card st-side"><table><thead><tr><th scope="col"><span class="sr-only">${_ME(t('st.side'))}</span></th>` +
      ps.map(p => `<th scope="col">${_ME(_stName(p.name))}</th>`).join('') + '</tr></thead><tbody>' +
      rows.map(([k, f]) => `<tr><th scope="row">${_ME(t(k))}</th>${ps.map(p => `<td>${_ME(f(p))}</td>`).join('')}</tr>`).join('') + '</tbody></table></div>';
  }
  return h + `<h3 class="mem-h3 st-all">${_ME(t('st.all'))}</h3>`;
}
