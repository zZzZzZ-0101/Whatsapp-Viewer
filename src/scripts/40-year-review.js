/* ============================================================
   YEAR IN REVIEW (2026-12-03). Lai asked for a yearly recap, then: "the
   whole memory thing needs a boost in experience". One year of the chat as
   a short story, one card at a time, at the reader's pace (never moving by
   itself): the year in numbers, its first message, the month that talked
   most, the busiest day, the longest run of days, the year's own words, its
   photos, the day that mattered most, who talked (groups) and the last
   message of the year. Cards with nothing to show are left out.

   Every number is the same as Story's and Days' (memModel: hidden periods
   out, events not counted); muted days are not offered as a memory. The
   photos and the busiest day's lines are drawn afresh on each visit, so a
   reader who comes back meets other moments; the numbers stay put.

   Cost: O(days of the year + photos of the year) per open; nothing is
   computed until a year is opened. Opened from Story (each year), from
   Today in December and January, and from Ctrl+K ("year").
   ============================================================ */
const _yr = { y: null, i: 0, cards: [], kinds: [], quiz: new Map(), resume: false, el: null, gen: -1 };

function memYearData(y) {
  const model = memModel();
  if (!model.D) return null;
  const a = Math.max(_memDayNo(y, 0, 1), model.d0), b = Math.min(_memDayNo(y, 11, 31), model.d1);
  if (a > b) return null;
  let total = 0, talked = 0, run = 0, best = 0, bestEnd = -1, busy = -1, busyN = 0, firstDay = -1, lastDay = -1;
  for (let n = a; n <= b; n++) {
    const k = n - model.d0, v = model.hid[k] ? 0 : model.said[k];
    total += v;
    if (v) { talked++; run++; if (run > best) { best = run; bestEnd = n; } if (firstDay < 0) firstDay = n; lastDay = n; } else run = 0;
    if (v > busyN && !model.muted[k]) { busyN = v; busy = n; }
  }
  if (!total) return null;
  const months = model.months.filter(m => m.y === y);
  let photos = 0, voice = 0, topMonth = null;
  const pool = [];
  for (const m of months) {
    photos += m.photos; voice += m.voice;
    if (!topMonth || m.said > topMonth.said) topMonth = m;
    for (const i of m.photoPool) if (hasMedia(state.messages[i].attachment)) pool.push(i);
  }
  const bursts = model.bursts.filter(x => _memYMD(x.from)[0] === y && !model.muted[x.from - model.d0]);
  const people = model.people.map(p => ({ name: p.name, n: p.years.get(y) || 0 })).filter(p => p.n).sort((p, q) => q.n - p.n);
  const [yFirst] = _memYMD(model.d0);
  const joined = y > yFirst ? model.people.filter(p => _memYMD(model.msgDay[p.first])[0] === y).map(p => p.name) : [];
  const days = Math.round((_memDayNo(y + 1, 0, 1) - _memDayNo(y, 0, 1)));
  return { y, model, total, talked, days, photos, voice, streak: best, streakTo: bestEnd, busy, busyN, firstDay, lastDay, months, topMonth, pool, burst: bursts[0] || null, people, joined };
}
/* A few in a row from a list, starting somewhere new each visit. */
function _yrSome(list, n) {
  if (list.length <= n) return list.slice();
  const out = [], used = new Set();
  while (out.length < n) { const k = Math.floor(Math.random() * list.length); if (!used.has(k)) { used.add(k); out.push(list[k]); } }
  return out.sort((p, q) => p - q);
}
/* ---------- The year, read closer (2026-12-04) ----------
   Lai: "as outstanding and as advanced as the yearly recaps people love",
   then "don't copy them — keep our styles coherent". So: the app's own
   colours (the reader's accent and its neighbours), its own font and
   mascot, plain words; and things to read about talking, every one computed
   from this chat, nothing generated: when you talk (a 24-hour clock, the
   weekday), your emoji, who opened conversations and who answered fastest,
   the word of each month (its lift over the year), last year beside this
   one, and "the way you talk" — the one of seven ways of talking this year
   leaned furthest into, against a fixed bar for each.
   One pass over the year's messages: O(messages of the year + characters
   with emoji + 30 words × messages for the month words). */
/* The keys, written out so the i18n check can see them. */
const _YR_CLUB_KEY = { owl: 'yr.club.owl', bird: 'yr.club.bird', marathon: 'yr.club.marathon', quick: 'yr.club.quick', story: 'yr.club.story', emoji: 'yr.club.emoji', steady: 'yr.club.steady' };
const _YR_WHY_KEY = { owl: 'yr.why.owl', bird: 'yr.why.bird', marathon: 'yr.why.marathon', quick: 'yr.why.quick', story: 'yr.why.story', emoji: 'yr.why.emoji', steady: 'yr.why.steady' };
const _YR_CLUBS = [
  // key, emoji, how far past its bar the year went (≥ 1: in the club)
  ['owl', '🦉', x => x.night / 0.25], ['bird', '🐦', x => x.morning / 0.2], ['marathon', '🏃', x => x.perDay / 60],
  ['quick', '⚡', x => (x.replyMs ? 120000 / x.replyMs : 0)], ['story', '📖', x => x.chars / 80],
  ['emoji', '🎨', x => x.emojiPer / 0.4], ['steady', '🌱', x => x.dayShare / 0.6],
];
function memYearMore(d) {
  const { y, model } = d, msgs = state.messages;
  const a = Math.max(_memDayNo(y, 0, 1), model.d0), b = Math.min(_memDayNo(y, 11, 31), model.d1);
  const hours = new Array(24).fill(0), wdays = new Array(7).fill(0), byMonth = new Array(12).fill(0);
  const who = new Map(), emo = new Map(), texts = [];
  let n = 0, chars = 0, emoN = 0, night = 0, morning = 0, prevTs = 0, prevWho = null;
  const sess = memSessions(), cut = (sess.cut || 3600) * 1000, replies = [];
  const seg = _graphemeSeg;
  for (let i = 0; i < model.N; i++) {
    const day = model.msgDay[i];
    if (day < a || day > b || !_deepMsgOk(model, i)) continue;
    const m = msgs[i], ts = _msgTimestampMs(m);
    n++;
    const p = who.get(m.sender) || who.set(m.sender, { n: 0, chars: 0, emoji: 0, opens: 0, replies: [] }).get(m.sender);
    p.n++;
    const tx = memOwnText(m) || '';
    if (tx) { chars += tx.length; p.chars += tx.length; texts.push([tx.toLowerCase(), _memYMD(day)[1]]); }
    if (ts) {
      const dt = new Date(ts), h = dt.getHours();
      hours[h]++; wdays[dt.getDay()]++;
      if (h >= 22 || h < 4) night++;
      if (h >= 5 && h < 10) morning++;
      if (prevWho !== null && m.sender !== prevWho && ts >= prevTs && ts - prevTs <= cut) { p.replies.push(ts - prevTs); replies.push(ts - prevTs); }
      prevTs = ts; prevWho = m.sender;
    }
    byMonth[_memYMD(day)[1]]++;
    if (tx && _WS_EMOJI_TEST.test(tx) && seg) for (const g of seg.segment(tx)) {
      if (!_WS_ISEMOJI.test(g.segment)) continue;
      const k = g.segment.replace(/️/g, '');
      emo.set(k, (emo.get(k) || 0) + 1); emoN++; p.emoji++;
    }
  }
  for (const s of sess.sessions) if (s.two && model.msgDay[s.a] >= a && model.msgDay[s.a] <= b && who.has(s.opener)) who.get(s.opener).opens++;
  const med = v => { if (!v.length) return 0; const x = v.slice().sort((p, q) => p - q); return x[x.length >> 1]; };
  const people = [...who].map(([name, p]) => ({ name, n: p.n, chars: p.n ? p.chars / p.n : 0, emoji: p.n ? p.emoji / p.n : 0, opens: p.opens, replyMs: med(p.replies) })).sort((p, q) => q.n - p.n);
  const emoji = [...emo].filter(e => e[1] >= 2).sort((p, q) => q[1] - p[1]).slice(0, 5).map(([k, c]) => [_wsEmojiShow(k), c]);
  // The club: how far past its bar each way of talking went.
  const x = { night: n ? night / n : 0, morning: n ? morning / n : 0, perDay: d.talked ? n / d.talked : 0, replyMs: med(replies), chars: n ? chars / n : 0, emojiPer: n ? emoN / n : 0, dayShare: d.days ? d.talked / d.days : 0 };
  const clubs = n >= 30 ? _YR_CLUBS.map(([k, e, f]) => ({ k, e, s: f(x) })).sort((p, q) => q.s - p.s) : [];
  // The year's words, counted in the year itself. Candidates: the chat's
  // top words from the word engine (41-word-stats.js) and the words that
  // set this year apart from the others (Our words' year part, log-odds);
  // each is counted in this year's messages and ranked by that count, so
  // "the word you said most in {y}" is true — also in a chat of one year,
  // which has no year part. O(≤ 70 words × messages of the year).
  const w = memWordsReady(), part = w && w.parts.find(q => q.kind === 'year' && q.label === String(y));
  const ws = wordStatsReady();
  const yearWords = [...new Set([...(part ? part.items.slice(0, 30).map(it => it.text) : []), ...(ws ? ws.all.words.slice(0, 40).map(x => x[0]) : [])])];
  const months = [];
  let words = [];
  if (yearWords.length) {
    const tests = yearWords.map(wd => {
      const lw = wd.toLowerCase();
      if (/\p{Script=Han}/u.test(lw)) return tx => tx.includes(lw);
      const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])${lw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^\\p{L}\\p{N}])`, 'u');
      return tx => tx.includes(lw) && re.test(tx);
    });
    const cnt = yearWords.map(() => new Array(12).fill(0)), tot = yearWords.map(() => 0);
    for (const [tx, mo] of texts) for (let k = 0; k < tests.length; k++) if (tests[k](tx)) { cnt[k][mo]++; tot[k]++; }
    words = yearWords.map((text, k) => ({ text, n: tot[k] })).filter(x => x.n >= 3).sort((p, q) => q.n - p.n).slice(0, 5);
    // Words of the month: the one each month said most above its share of
    // the year (lift = month count / expected), in ≥ 3 of its messages.
    for (let mo = 0; mo < 12 && yearWords.length >= 3; mo++) {
      if (!byMonth[mo]) continue;
      let best = -1, lift = 0;
      for (let k = 0; k < yearWords.length; k++) {
        if (cnt[k][mo] < 3 || !tot[k]) continue;
        const l = cnt[k][mo] / (tot[k] * byMonth[mo] / n);
        if (l > lift) { lift = l; best = k; }
      }
      if (best >= 0) months.push({ mo, word: yearWords[best], n: cnt[best][mo], lift });
    }
  }
  const prev = memYearData(y - 1);
  return { n, hours, wdays, people, emoji, clubs, x, months, words, prev, ready: !!ws };
}
/* The words for one card part, escaped. */
function _yrEye(s) { return `<p class="yr-eye">${_ME(s)}</p>`; }
function _yrNum(n) { return `<span class="yr-n" data-mo-n="${n}">${n.toLocaleString()}</span>`; }
function _yrName(n) { return getResolvedDisplayName(n) || n; }
function _yrWeekday(k) { return new Intl.DateTimeFormat(_memLocale(), { weekday: 'long' }).format(new Date(2024, 0, 7 + k)); }
function _yrHour(h) { return new Intl.DateTimeFormat(_memLocale(), { hour: 'numeric' }).format(new Date(2024, 0, 1, h)); }
/* 24 bars round a dial, the busiest hour lit: SVG, O(24). */
function _yrClock(hours) {
  const max = Math.max(1, ...hours), top = hours.indexOf(max), c = 110, r0 = 38, r1 = 100;
  let bars = '';
  for (let h = 0; h < 24; h++) {
    const a = (h / 24) * 2 * Math.PI, r = r0 + (r1 - r0) * Math.max(0.04, hours[h] / max);
    const x0 = c + r0 * Math.sin(a), y0 = c - r0 * Math.cos(a), x1 = c + r * Math.sin(a), y1 = c - r * Math.cos(a);
    bars += `<line class="${h === top ? 'on' : ''}" style="--mo-i:${h}" x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}"/>`;
  }
  const lab = [0, 6, 12, 18].map(h => { const a = (h / 24) * 2 * Math.PI; return `<text x="${(c + 22 * Math.sin(a)).toFixed(1)}" y="${(c - 22 * Math.cos(a) + 4).toFixed(1)}">${h}</text>`; }).join('');
  return `<svg class="yr-clock" viewBox="0 0 220 220" aria-hidden="true">${bars}${lab}</svg>`;
}
/* The year as dots, a column a week, the days you talked lit. O(days). */
function _yrDots(d) {
  const { y, model } = d, j0 = _memDayNo(y, 0, 1), lead = new Date(y, 0, 1).getDay();
  let h = '';
  for (let k = 0; k < lead; k++) h += '<i class="x"></i>';
  for (let k = 0; k < d.days; k++) {
    const n = j0 + k, kk = n - model.d0, on = kk >= 0 && kk < model.D && !model.hid[kk] && model.said[kk] > 0;
    h += `<i${on ? ` class="on" style="--c:${Math.floor((k + lead) / 7)}"` : ''}></i>`;
  }
  return `<div class="yr-dots" aria-hidden="true">${h}</div>`;
}
function memYearCards(d) {
  const { y, model } = d, cards = [], kinds = [];
  const add = (kind, html) => { cards.push(html); kinds.push(kind); };
  const more = (d.more && d.more.ready) ? d.more : (d.more = memYearMore(d));   // again once the word lists are ready
  const big = (n, sub) => `<div class="yr-big">${_ME(n)}</div><div class="yr-sub">${_ME(sub)}</div>`;
  const head = s => `<h3 class="yr-h">${_ME(s)}</h3>`;
  const two = !isGroupChat() && more.people.length === 2;
  // 1. The title.
  const names = two ? t('yr.and', { a: _yrName(more.people[0].name), b: _yrName(more.people[1].name) }) : more.people.length > 2 ? t('yr.introGroup', { n: more.people.length }) : more.people.length ? _yrName(more.people[0].name) : '';
  // The reader's mascot, when they chose one (Settings → Look → Skin): the
  // year is told in the app's own voice.
  const pet = settings.skin && settings.skin !== 'none' ? sz => `<div class="yr-pet" aria-hidden="true">${mascotSVG(mascotLook(settings), sz, false)}</div>` : () => '';
  add('intro', pet(84) + _yrEye(names) + `<div class="yr-year">${[...String(y)].map((c, k) => `<span style="--mo-i:${k}">${c}</span>`).join('')}</div><h3 class="yr-h">${_ME(t('yr.title', { y }))}</h3><p class="yr-go">${_ME(t('yr.go'))} →</p>`);
  // 2. The count, and the year as dots.
  const media = [];
  if (d.photos) media.push(`${d.photos.toLocaleString()} ${t('st.photos')}`);
  if (d.voice) media.push(`${t('st.row.voice')} ${d.voice.toLocaleString()}`);
  add('count', _yrEye(t('yr.sent')) + `<div class="yr-bubble"><div class="yr-big">${_yrNum(d.total)}</div><div class="yr-sub">${_ME(t('yr.msgs'))}<span class="yr-ticks" aria-hidden="true">✓✓</span></div></div>` + _yrDots(d) +
    `<div class="yr-sub">${_ME(t('yr.dots', { talked: d.talked.toLocaleString(), days: d.days }))}</div>` + (media.length ? `<div class="yr-sub">${_ME(media.join(' · '))}</div>` : ''));
  // 3. The first message.
  const first = memDayItems(model, d.firstDay, 1)[0];
  if (first !== undefined) add('first', _yrEye(memDayLabel(d.firstDay, true)) + head(t('yr.first', { y })) +
    `<div class="mem-bubbles">${memAround(model, first, 0, 2).map(i => memBubble(i)).join('')}</div>`);
  // 4. When you talk.
  if (more.n >= 20) {
    const top = more.hours.indexOf(Math.max(...more.hours)), wd = more.wdays.indexOf(Math.max(...more.wdays));
    add('clock', _yrEye(t('yr.clockEye')) + head(t('yr.clockH', { h: _yrHour(top) })) + _yrClock(more.hours) + `<div class="yr-sub">${_ME(t('yr.clockSub', { day: _yrWeekday(wd) }))}</div>`);
  }
  // 5. Month by month.
  if (d.months.length > 1 && d.topMonth && d.topMonth.said) {
    const max = Math.max(...d.months.map(m => m.said));
    const bars = Array.from({ length: 12 }, (_, mo) => {
      const m = d.months.find(x => x.mo === mo), v = m ? m.said : 0;
      return `<span class="yr-bar${m === d.topMonth ? ' on' : ''}" style="--mo-i:${mo}"><i style="height:${v ? Math.max(4, Math.round(v / max * 100)) : 0}%"></i><b>${_ME(memMonthLabel(y, mo).slice(0, 3))}</b></span>`;
    }).join('');
    add('months', _yrEye(t('yr.monthEye')) + head(t('yr.month', { month: memMonthLabel(y, d.topMonth.mo, true) })) + `<div class="yr-sub">${_ME(memNMsgs(d.topMonth.said))}</div><div class="yr-bars" aria-hidden="true">${bars}</div>`);
  }
  // 6. The word quiz (four choices from the year's own words), or the list.
  const words = more.words;
  if (words.length) {
    const list = '<ol class="yr-top5">' + words.map((it, k) => `<li style="--mo-i:${k}"><span class="yr-rank">${k + 1}</span><button type="button" class="mem-phrase" data-mem-search="${_ME(it.text)}" title="${_ME(t('mem.words.searchIt'))}">${_ME(it.text)}</button></li>`).join('') + '</ol>';
    if (words.length >= 4) {
      const opts = [0, 1, 2, 3].map(k => words[k]);
      for (let k = opts.length - 1; k > 0; k--) { const j = (y * 7 + k * 13) % (k + 1); [opts[k], opts[j]] = [opts[j], opts[k]]; }
      const ans = words[0], said = ans.n || ans.count || 0;
      add('quiz', _yrEye(t('yr.quizEye')) + head(t('yr.quizQ', { y })) + '<div class="yr-opts">' + opts.map((it, k) =>
        `<button type="button" class="yr-opt" data-yr-quiz="${it === ans ? 1 : 0}" style="--mo-i:${k}">${_ME(it.text)}</button>`).join('') + '</div>' +
        `<div class="yr-ans"><p class="yr-ans-t" data-ok="${_ME(t('yr.quizRight', { w: ans.text, n: said.toLocaleString() }))}" data-no="${_ME(t('yr.quizWrong', { w: ans.text, n: said.toLocaleString() }))}"></p>${_yrEye(t('yr.quizTop'))}${list}</div>`);
    } else add('words', _yrEye(t('yr.quizTop')) + head(t('yr.words', { y })) + list);
  }
  // 7. The word of each month.
  if (more.months.length >= 3) {
    const max = Math.max(...more.months.map(m => m.n));
    add('sprint', _yrEye(t('yr.sprintEye')) + head(t('yr.sprintH')) + `<div class="yr-sub">${_ME(t('yr.sprintSub'))}</div><ol class="yr-sprint">` + more.months.map((m, k) =>
      `<li style="--mo-i:${k}"><b>${_ME(memMonthLabel(y, m.mo))}</b><button type="button" class="mem-phrase" data-mem-search="${_ME(m.word)}">${_ME(m.word)}</button><span class="yr-spr"><i style="--w:${Math.max(6, Math.round(m.n / max * 100))}%"></i></span><span class="yr-c">${m.n.toLocaleString()}</span></li>`).join('') + '</ol>');
  }
  // 8. Emoji.
  if (more.emoji.length) {
    const [e0, n0] = more.emoji[0];
    add('emoji', _yrEye(t('yr.emojiEye')) + `<div class="yr-emo1">${_ME(e0)}</div>` + head(t('yr.emojiH', { e: e0 })) + `<div class="yr-sub">${_ME(t('yr.emojiSub', { n: n0.toLocaleString() }))}</div>` +
      (more.emoji.length > 1 ? '<div class="yr-emos">' + more.emoji.slice(1).map(([e, c], k) => `<span style="--mo-i:${k}"><b>${_ME(e)}</b><small>${c.toLocaleString()}</small></span>`).join('') + '</div>' : ''));
  }
  // 9. The busiest day.
  if (d.busy >= 0) {
    const items = memDayItems(model, d.busy, 40);
    const start = items.length > 3 ? Math.floor(Math.random() * (items.length - 2)) : 0;
    add('busy', _yrEye(t('yr.busiest')) + `<div class="yr-big">${_ME(memDayLabel(d.busy))}</div><div class="yr-sub">${_yrNum(d.busyN)} ${_ME(t('yr.msgs'))}</div>` +
      `<div class="mem-bubbles">${items.slice(start, start + 3).map(i => memBubble(i)).join('')}</div>` +
      `<div class="mem-acts"><button type="button" class="mem-link" data-mem-day="${d.busy}">${_ME(t('mem.openDay'))} →</button></div>`);
  }
  // 10. The longest run.
  if (d.streak > 1) add('streak', _yrEye(t('yr.streak')) + `<div class="yr-big">${_yrNum(d.streak)}</div><div class="yr-sub">${_ME(t('yr.daysInRow'))}</div><div class="yr-sub">${_ME(t('mem.range', { from: memDayLabel(d.streakTo - d.streak + 1), to: memDayLabel(d.streakTo) }))}</div>` +
    `<div class="mem-acts"><button type="button" class="mem-link" data-mem-day="${d.streakTo - d.streak + 1}">${_ME(t('mem.openDay'))} →</button></div>`);
  // 11. The club.
  if (more.clubs.length) {
    const c = more.clubs[0], x = more.x;
    const why = { owl: { p: Math.round(x.night * 100) }, bird: { p: Math.round(x.morning * 100) }, marathon: { n: Math.round(x.perDay) }, quick: { t: humaniseDuration(x.replyMs || 0) },
      story: { n: Math.round(x.chars) }, emoji: { n: Math.round(x.emojiPer * 10) }, steady: { p: Math.round(x.dayShare * 100) } }[c.k];
    const also = more.clubs.slice(1, 3).filter(q => q.s >= 0.8).map(q => q.e + ' ' + t(_YR_CLUB_KEY[q.k]));
    add('club', _yrEye(t('yr.clubEye')) + `<div class="yr-emo1 yr-badge">${c.e}</div>` + head(t(_YR_CLUB_KEY[c.k])) + `<div class="yr-sub">${_ME(t(_YR_WHY_KEY[c.k], why))}</div>` +
      (also.length ? `<div class="yr-sub yr-also">${_ME(t('yr.clubAlso', { list: also.join(' · ') }))}</div>` : ''));
  }
  // 12. The day that mattered most.
  if (d.burst) add('burst', _yrEye(t('yr.burst')) + big(memBurstLabel(d.burst), t('mem.burstSub', { n: d.burst.msgs.toLocaleString(), x: d.burst.ratio >= 10 ? Math.round(d.burst.ratio) : d.burst.ratio.toFixed(1) })) +
    (d.burst.topics && d.burst.topics.length ? `<div class="yr-sub">${_ME(d.burst.topics.join(' · '))}</div>` : '') +
    `<div class="mem-acts"><button type="button" class="mem-link" data-mem-day="${d.burst.from}">${_ME(t('mem.openDay'))} →</button></div>`);
  // 13. You two (or who talked most, in a group).
  if (two) {
    const [p, q] = more.people, tot = p.n + q.n, pp = Math.round(p.n / tot * 100);
    const row = (key, a, b, val, lowWins) => {
      const vp = val(p), vq = val(q);
      if ((!a && !b) || (vp === vq && /^0(?:\.0)?$/.test(vp))) return '';   // nothing to compare
      // Equal as shown is a tie — nobody "wins" by a rounding.
      const win = vp === vq ? t('yr.tie') : _yrName(((lowWins ? a < b : a > b) ? p : q).name);
      return `<li><span>${_ME(t(key))}</span><b>${_ME(win)}</b><small>${_ME(vp)} · ${_ME(vq)}</small></li>`;
    };
    add('two', _yrEye(t('yr.partyEye')) + `<div class="yr-split" style="--p:${pp}%" aria-hidden="true"><i></i></div>` +
      `<div class="yr-split-l"><span>${_ME(_yrName(p.name))} ${pp}%</span><span>${_ME(_yrName(q.name))} ${100 - pp}%</span></div><ul class="yr-facts">` +
      row('yr.partyStart', p.opens, q.opens, z => z.opens.toLocaleString()) +
      (p.replyMs && q.replyMs ? row('yr.partyFast', p.replyMs, q.replyMs, z => humaniseDuration(z.replyMs), true) : '') +
      row('yr.partyLong', p.chars, q.chars, z => t('yr.chars', { n: Math.round(z.chars) })) +
      row('yr.partyEmoji', p.emoji, q.emoji, z => (z.emoji * 10).toFixed(1)) + '</ul>');
  } else if (isGroupChat() && d.people.length > 1) add('people', _yrEye(t('yr.people')) + '<ol class="yr-top5">' + d.people.slice(0, 5).map((p, k) =>
    `<li style="--mo-i:${k}"><span class="yr-rank">${k + 1}</span><span class="mem-phrase">${_ME(_yrName(p.name))}</span><span class="yr-c">${p.n.toLocaleString()}</span></li>`).join('') + '</ol>' +
    (d.joined.length ? `<div class="yr-sub">${_ME(t('yr.joined', { names: d.joined.slice(0, 8).map(_yrName).join(', ') }))}</div>` : ''));
  // 14. Photos.
  if (d.pool.length) add('photos', _yrEye(t('yr.photos', { y })) + '<div class="yr-photos">' + _yrSome(memPhotoChoices(d.pool), 6).map((i, k) => {
    const f = state.messages[i].attachment;
    return `<img alt="" style="--mo-i:${k}" data-mem-src="${escapeHtml(f)}" data-mem-photo="${_ME(f)}">`;
  }).join('') + '</div>');
  // 15. Beside last year.
  if (more.prev && more.prev.total >= 20) {
    const pc = Math.round((d.total - more.prev.total) / more.prev.total * 100), dd = d.talked - more.prev.talked;
    add('vs', _yrEye(t('yr.vsEye', { y: y - 1 })) + `<div class="yr-big">${pc > 0 ? '+' : ''}${pc}%</div>` +
      head(t(Math.abs(pc) < 3 ? 'yr.vsSame' : pc > 0 ? 'yr.vsMore' : 'yr.vsLess', { p: Math.abs(pc) })) +
      `<div class="yr-sub">${_ME(t('yr.vsDays', { n: d.talked.toLocaleString(), d: (dd > 0 ? '+' : '') + dd }))}</div>`);
  }
  // 16. The last message.
  const lastItems = memDayItems(model, d.lastDay, 1e6);
  if (lastItems.length && d.lastDay !== d.firstDay) {
    const last = lastItems[lastItems.length - 1];
    add('last', _yrEye(memDayLabel(d.lastDay, true)) + head(t('yr.last', { y })) +
      `<div class="mem-bubbles">${memAround(model, last, 2, 0).map(i => memBubble(i)).join('')}</div>` +
      `<div class="mem-acts"><button type="button" class="mem-link" data-mem-go="${last}">${_ME(t('yr.readOn'))} →</button></div>`);
  }
  // 17. The whole year on one card, to keep.
  const sum = memYearSummary(d);
  add('sum', pet(56) + _yrEye(t('yr.sumEye', { y })) + '<dl class="yr-poster">' + sum.map(([k, v], i) => `<div style="--mo-i:${i}"><dt>${_ME(k)}</dt><dd>${_ME(v)}</dd></div>`).join('') + '</dl>' +
    `<div class="mem-acts"><button type="button" class="mem-link" data-yr-png="1">${icon('download')} ${_ME(t('yr.png'))}</button></div>`);
  _yr.kinds = kinds;
  return cards;
}
/* The summary's lines, [label, value]: the poster card and the picture. */
function memYearSummary(d) {
  const more = (d.more && d.more.ready) ? d.more : (d.more = memYearMore(d)), out = [];
  out.push([t('yr.sumMsgs'), d.total.toLocaleString()], [t('yr.sumDays'), `${d.talked.toLocaleString()} / ${d.days}`]);
  if (more.words.length) out.push([t('yr.sumWord'), more.words[0].text]);
  if (more.emoji.length) out.push([t('yr.sumEmoji'), more.emoji[0][0]]);
  if (more.n >= 20) out.push([t('yr.sumHour'), _yrHour(more.hours.indexOf(Math.max(...more.hours)))]);
  if (d.topMonth && d.months.length > 1) out.push([t('yr.sumMonth'), memMonthLabel(d.y, d.topMonth.mo, true)]);
  if (d.streak > 1) out.push([t('yr.sumStreak'), t('st.nDays', { n: d.streak.toLocaleString() })]);
  if (more.clubs.length) out.push([t('yr.sumClub'), more.clubs[0].e + ' ' + t(_YR_CLUB_KEY[more.clubs[0].k])]);
  return out;
}
/* "Save picture": the summary drawn on a canvas, 1080 × 1350, in the year's
   colours — made here, saved here (saveBlobAs), never sent anywhere. */
async function yrSavePicture() {
  const d = memYearData(_yr.y);
  if (!d) return;
  const W = 1080, H = 1350, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  // The theme's own colours: its background, a card in its panel colour,
  // its text, and the accent where Memories puts it.
  const cs = getComputedStyle(_yr.el || document.body), tok = (k, f) => (cs.getPropertyValue(k) || '').trim() || f;
  const bg = getComputedStyle(document.getElementById('analytics')).backgroundColor || '#f0f2f5';
  const card = tok('--bg-2', '#ffffff'), ink = tok('--text', '#111b21'), dim = tok('--text-dim', '#5c6c75'), acc = tok('--accent-ink', tok('--accent-2', '#128C7E'));
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const box = (x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.fill(); };   // older Safari: square corners
  g.fillStyle = card; box(40, 40, W - 80, H - 80, 48);
  g.fillStyle = tok('--accent', '#25D366'); box(100, 88, 96, 10, 5);
  const face = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';   // the app's own font
  const font = (w, px) => `${w} ${px}px ${face}`;
  g.textBaseline = 'alphabetic';
  g.fillStyle = dim; g.font = font(600, 40); g.fillText(t('yr.sumEye', { y: d.y }), 100, 160);
  g.fillStyle = acc; g.font = font(700, 200); g.fillText(String(d.y), 92, 360);
  // The summary as the page shows it: tiles in two columns.
  const lines = memYearSummary(d).slice(0, 8), TW = 420, TH = 150, GAP = 40, ROW = 24;
  lines.forEach(([k, v], i) => {
    const x = 100 + (i % 2) * (TW + GAP), y = 440 + Math.floor(i / 2) * (TH + ROW);
    g.globalAlpha = 0.06; g.fillStyle = ink; box(x, y, TW, TH, 24); g.globalAlpha = 1;
    g.fillStyle = dim; g.font = font(500, 32); g.fillText(truncateText(k, 22), x + 28, y + 54);
    // A long value gets smaller before it is shortened (whole characters).
    let px = 52, val = v;
    g.font = font(700, px);
    while (g.measureText(val).width > TW - 56 && px > 32) g.font = font(700, px -= 2);
    while (g.measureText(val).width > TW - 56 && [...val].length > 2) val = truncateText(val, [...val].length - 2);
    g.fillStyle = ink; g.fillText(val, x + 28, y + 118);
  });
  g.fillStyle = dim; g.font = font(500, 26); g.fillText(t('yr.pngFoot'), 100, H - 90);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  if (blob) await saveBlobAs(blob, `${t('yr.title', { y: d.y })}.png`);
}
/* One of the app's own doodles in a corner of each card, drawn in as the
   card arrives (with motion on); the cover and the last page wear the
   reader's mascot face when a skin is chosen. Built from DOODLE_MOTIFS
   (constants, never user data). O(1). */
const _YR_MOTIF = { count: 'bubble', first: 'heart', clock: 'zzz', months: 'leaf', quiz: 'star', words: 'star', sprint: 'flower', emoji: 'heart', busy: 'star', streak: 'bamboo', club: 'paw', burst: 'star', two: 'heart', people: 'paw', photos: 'flower', vs: 'leaf', last: 'zzz', sum: 'bubble' };
function _yrMotif(kind) {
  const face = settings.skin === 'pig' ? 'pigFace' : settings.skin === 'panda' ? 'pandaFace' : 'heart';
  const m = kind === 'intro' ? face : _YR_MOTIF[kind] || 'star';
  return `<svg class="yr-motif" viewBox="-24 -24 48 48" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${DOODLE_MOTIFS[m]}</g></svg>`;
}
/* Years that have something said, newest first. */
function memReviewYears() {
  const model = memModel();
  return model.years.filter(y => y.said > 0).map(y => y.y).reverse();
}
function yrOpen(y, at) {
  const d = memYearData(y);
  if (!d) return;
  memWords(); wordStats();                     // warm the word lists for the words card next time
  const host = $('analytics');
  yrClose(true);
  _yr.y = y; _yr.cards = memYearCards(d); _yr.i = Math.min(Math.max(0, at || 0), _yr.cards.length - 1); _yr.resume = false; _yr.gen = state.loadGen;
  if (_yr.quizGen !== state.loadGen) { _yr.quiz = new Map(); _yr.quizGen = state.loadGen; }
  const v = _yr.el = document.createElement('div');
  v.className = 'yr-view';
  // The chat's own doodle wallpaper, faint, when the reader chose a skin.
  if (settings.skin === 'panda' || settings.skin === 'pig') v.style.setProperty('--yr-doodle', doodleTile(settings.skin, accentColours(settings).a, 1.6, 0.16));
  v.dataset.ownEsc = '1';                     // Esc closes the year, not Memories (06-focus-and-keys.js)
  v.setAttribute('role', 'dialog');
  v.setAttribute('aria-modal', 'true');
  v.setAttribute('aria-label', t('yr.title', { y }));
  v.innerHTML = `<div class="yr-top"><div class="yr-segs">${_yr.cards.map((_, k) => `<button type="button" class="yr-seg" data-yr-to="${k}" aria-label="${_ME(t('yr.card', { i: k + 1, n: _yr.cards.length }))}"><i></i></button>`).join('')}</div>` +
    `<button type="button" class="icon-btn yr-close" data-yr-close="1" title="${_ME(t('btn.close'))}" aria-label="${_ME(t('btn.close'))}">${icon('close')}</button></div>` +
    `<div class="yr-stage"><button type="button" class="yr-nav" data-yr-step="-1" aria-label="${_ME(t('yr.prev'))}">‹</button>` +
    `<section class="yr-card" id="yr-card" tabindex="-1" aria-live="polite"></section>` +
    `<button type="button" class="yr-nav" data-yr-step="1" aria-label="${_ME(t('yr.next'))}">›</button></div>` +
    `<div class="yr-foot"><span class="mem-dim" id="yr-count"></span><button type="button" class="mem-link" data-yr-print="1">${icon('print')} ${_ME(t('yr.print'))}</button></div>`;
  for (const el of host.children) if (el !== v) el.inert = true;      // the rest of Memories waits underneath
  host.appendChild(v);
  v.addEventListener('click', yrClick);
  v.addEventListener('keydown', yrKey);
  v.addEventListener('pointerdown', e => { _yr.px = e.clientX; _yr.py = e.clientY; });
  v.addEventListener('pointerup', e => {
    if (_yr.px == null || e.pointerType === 'mouse') return;
    const dx = e.clientX - _yr.px, dy = e.clientY - _yr.py;
    _yr.px = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { _yr.swiped = true; yrShow(_yr.i + (dx < 0 ? 1 : -1)); }
  });
  yrShow(_yr.i);
}
function yrShow(i) {
  if (!_yr.el) return;
  const was = _yr.i, to = Math.min(Math.max(0, i), _yr.cards.length - 1);
  const card = _yr.el.querySelector('#yr-card');
  // What leaves slides away as a ghost; the new card is in place at once.
  if (card.dataset.card !== undefined && to !== was) motionGhost(card, to > was ? 1 : -1, card.innerHTML);
  _yr.i = to;
  card.innerHTML = _yr.cards[_yr.i];
  card.dataset.card = String(_yr.i);
  card.dataset.kind = _yr.kinds[_yr.i] || '';
  // Each card its own tone of the theme's surfaces and its own doodle; the
  // wallpaper behind drifts a step with every card (depth, not colour).
  card.dataset.tone = String(_yr.i % 3);
  _yr.el.style.backgroundPosition = `${-_yr.i * 36}px ${_yr.i * 12}px`;
  _yr.el.dataset.kind = card.dataset.kind;
  _yr.el.querySelectorAll('.yr-seg').forEach((s, k) => { s.classList.toggle('done', k < _yr.i); s.classList.toggle('on', k === _yr.i); s.setAttribute('aria-current', k === _yr.i ? 'step' : 'false'); });
  _yr.el.querySelector('[data-yr-step="-1"]').disabled = _yr.i === 0;
  _yr.el.querySelector('[data-yr-step="1"]').disabled = _yr.i === _yr.cards.length - 1;
  $('yr-count').textContent = t('yr.card', { i: _yr.i + 1, n: _yr.cards.length });
  card.querySelectorAll('img[data-mem-src], video[data-mem-video]').forEach(_memLoadImg);
  const chose = _yr.quiz.get(_yr.y);
  if (card.dataset.kind === 'quiz' && chose !== undefined) yrQuizShow(card, chose, false);
  motionCascade(card, 12);
  motionCount(card);
  card.insertAdjacentHTML('afterbegin', _yrMotif(card.dataset.kind));   // after the cascade: it draws itself in
  // Focus stays in the year: on the card when it was elsewhere, or on a ‹ ›
  // that has just been disabled at the first / last card (a disabled button
  // drops focus to <body>, and the keys and Esc would then go to Memories).
  const ae = document.activeElement;
  if (!ae || ae.disabled || !_yr.el.contains(ae)) card.focus({ preventScroll: true });
}
/* The quiz answered: the chosen word marked, the right one shown, the top
   five below. Remembered for this year until another chat opens. */
function yrQuizShow(card, k, fresh) {
  const opts = [...card.querySelectorAll('.yr-opt')];
  if (!opts[k]) return;
  const ok = opts[k].dataset.yrQuiz === '1';
  opts.forEach((b, j) => { b.classList.toggle('right', b.dataset.yrQuiz === '1'); b.classList.toggle('wrong', j === k && !ok); b.setAttribute('aria-pressed', j === k ? 'true' : 'false'); });
  const a = card.querySelector('.yr-ans-t');
  a.textContent = ok ? a.dataset.ok : a.dataset.no;
  card.classList.add('answered');
  if (fresh) { motionCascade(card.querySelector('.yr-ans'), 8); motionCascade(card.querySelector('.yr-top5'), 5); }
}
function yrClose(quiet) {
  if (!_yr.el) return;
  const host = $('analytics');
  _yr.el.remove();
  _yr.el = null;
  for (const el of host.children) el.inert = false;
  if (!quiet) { const b = $('an-body').querySelector(`[data-mem-year="${_yr.y}"]`); if (b) b.focus(); }
}
function yrClick(e) {
  const el = e.target.closest('button, a, [data-mem-go], [data-mem-day], [data-mem-photo], video, audio');
  if (el && el.dataset) {
    const d = el.dataset;
    if (d.yrClose) { yrClose(); return; }
    if (d.yrStep) { yrShow(_yr.i + parseInt(d.yrStep, 10)); return; }
    if (d.yrTo) { yrShow(parseInt(d.yrTo, 10)); return; }
    if (d.yrPrint) { yrPrint(); return; }
    if (d.yrPng) { yrSavePicture(); return; }
    if (d.yrQuiz !== undefined) {
      const card = el.closest('.yr-card'), k = [...card.querySelectorAll('.yr-opt')].indexOf(el);
      if (k >= 0 && !card.classList.contains('answered')) { _yr.quiz.set(_yr.y, k); yrQuizShow(card, k, true); }
      return;
    }
    // A door to the chat: "Back to Memories" comes back to this card.
    if (d.memGo !== undefined || d.memDay !== undefined) _yr.resume = true;
    if (typeof _mem.click === 'function') _mem.click(e);
    if (_yr.el) _yr.resume = false;            // still here: the door went nowhere (memGoTo closes Memories at once)
    return;
  }
  if (_yr.swiped) { _yr.swiped = false; return; }
  // A tap on the card itself: the left third goes back, the rest forward (as stories do).
  const card = e.target.closest('.yr-card');
  if (!card) return;
  const r = card.getBoundingClientRect();
  yrShow(_yr.i + (e.clientX < r.left + r.width / 3 ? -1 : 1));
}
function yrKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); yrClose(); return; }
  if (e.target.matches && e.target.matches('input, textarea')) return;
  if (e.key === 'ArrowRight' || (e.key === ' ' && !e.target.closest('button, a'))) { e.preventDefault(); yrShow(_yr.i + 1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); yrShow(_yr.i - 1); }
  else if (e.key === 'Home') { e.preventDefault(); yrShow(0); }
  else if (e.key === 'End') { e.preventDefault(); yrShow(_yr.cards.length - 1); }
}
/* Save as PDF: every card, one after another. */
async function yrPrint() {
  if (!_yr.el) return;
  const all = document.createElement('div');
  all.className = 'yr-all';
  all.innerHTML = _yr.cards.map(c => `<section class="yr-card">${c}</section>`).join('');
  _yr.el.appendChild(all);
  all.querySelectorAll('.yr-ans-t').forEach(a => { a.textContent = a.dataset.no; });   // the quiz, answered, on paper
  await Promise.all([...all.querySelectorAll('img[data-mem-src]')].map(_memLoadImg));
  document.body.classList.add('print-analytics', 'print-year');
  window.addEventListener('afterprint', () => { document.body.classList.remove('print-analytics', 'print-year'); all.remove(); }, { once: true });
  window.print();
}
/* Memories opening again after "Open in the chat" from a card: back to that card. */
function yrResume() {
  if (_yr.resume && _yr.y != null && _yr.gen === state.loadGen) { const y = _yr.y, i = _yr.i; _yr.resume = false; yrOpen(y, i); }
  else _yr.resume = false;                      // another chat since: its own Memories, not this year
}
/* Ctrl+K "year": the newest year with something said (last year in January). */
function yrOpenLatest() {
  openAnalytics('story');
  const ys = memReviewYears();
  const now = new Date();
  const y = ys.includes(now.getFullYear()) && now.getMonth() >= 11 ? now.getFullYear() : ys.find(v => v < now.getFullYear()) || ys[0];
  if (y != null) setTimeout(() => yrOpen(y), 80);
}
