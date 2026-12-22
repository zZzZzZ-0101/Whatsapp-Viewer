/* ============================================================
   TODAY'S MEMORY (2026-12-03). Lai: "people may read it every day, and it
   feels boring after a few months". On this day is empty on most dates,
   and Firsts / Milestones never change, so a daily reader met the same
   page for weeks. Now Today opens with one real moment, different every
   morning and the same all day:

   - LENSES: eight ways into the past (on this day; this week years ago; a
     bookmark coming back; a day that mattered; a first; a photo; the first
     time a phrase of yours was said; an ordinary day). A seeded weighted
     draw picks one, never yesterday's, so neighbouring days feel different.
   - LEAST RECENTLY SEEN: inside a lens, a moment never shown wins; once
     all were shown, the one shown longest ago comes back. "Seen" is the
     Story's list (chatMeta.story.seen, in order, ≤ STORY_SEEN_MAX), so the
     headline also avoids what the Story wall already showed.
   - KEPT, COMING BACK: a bookmark returns about a week, a month, three
     months and then every year after it was kept (spaced, like flash
     cards), so loved moments come back without being looked for.
   - The day's pick is stored (chatMeta.story.today) — stable across visits
     and in backups. "Another memory" puts it aside (seen) and draws again;
     ✕ hides it for good (a correction); "Memories show something different
     each day" off removes the headline (the fixed page some readers chose).

   Everything shown is a real message. Cost: candidates O(days + photos +
   bookmarks + phrases) once per chat, data generation and day; a draw is
   O(candidates); the phrase lens scans the messages once for its pick.
   ============================================================ */
// reunion and lunar (2026-12-04, 42-memories-deep.js): the message that broke
// a surprising silence; this lunar date / festival in earlier years.
// anniv: a date that comes back (a birthday, an anniversary) is today — its
// wishes from earlier years come first that day.
const DAILY_LENSES = ['otd', 'week', 'kept', 'burst', 'first', 'photo', 'said', 'quiet', 'reunion', 'lunar', 'anniv'];
const _DAILY_W = { otd: 4, week: 2, kept: 6, burst: 2, first: 1, photo: 2, said: 2, quiet: 2, reunion: 3, lunar: 3, anniv: 40 };
const _DAILY_ICON = { otd: 'calendar', week: 'calendar', kept: 'heart', burst: 'sparkle', first: 'star', photo: 'camera', said: 'words', quiet: 'chat', reunion: 'chat', lunar: 'calendar', anniv: 'star' };
function _dailyKey(i) { return 'f' + state.fps[i].toString(36); }
/* The message a key stands for, if it may still be shown, else -1. O(N). */
function _dailyIdx(model, key) {
  const fp = parseInt(String(key).slice(1), 36);
  for (let i = 0; i < model.N; i++) if (state.fps[i] === fp) return _memKeptMsg(model, i) && _memSaid(state.messages[i]) && !state.messages[i].isDeleted ? i : -1;
  return -1;
}
/* A busy or an ordinary day's five lines and its topics: chosen once a day. The engine picks
   better ones when it is ready (salientMoments), but a card that changes while it is being
   read is worse (2026-12-22: the engine now starts when Memories opens). Kept in the
   chat's own record beside today's pick; what is hidden since is left out. */
function _dailyDay(model, p) {
  const meta = state.chatMeta, cur = meta && meta.story && meta.story.today;
  const mine = cur && typeof cur === 'object' && cur.day === _memToday() && cur.key === p.key ? cur : null;
  const pool = memDayItems(model, p.day, 30), hid = hiddenTextTest(hiddenWords(), _mc.raw);
  if (mine && Array.isArray(mine.lines)) {
    const items = pool.filter(i => mine.lines.includes(_dailyKey(i)));
    if (items.length) return { items, topics: (mine.topics || []).filter(x => !hid.anyWord(x)) };
  }
  const mc = memCoreReady();
  const items = pool.length <= 5 ? pool : mc ? mc.salientMoments(pool, 5).sort((a, b) => a - b) : memDayItems(model, p.day, 5);
  const topics = p.lens === 'burst' && p.burst.topics ? p.burst.topics.slice() : [];
  if (mine) {
    meta.story = { ...meta.story, today: { ...mine, lines: items.map(_dailyKey), topics } };
    dbUpdate(meta.chatId, rec => { rec.story = meta.story; });
  }
  return { items, topics };
}
/* Is a kept moment due today? About 1 week, 1 month, 3 months, then each
   year after it was kept (windows of a few days, so a reader who skips a
   day still meets it). */
function memKeptDue(age) {
  return (age >= 7 && age <= 9) || (age >= 30 && age <= 33) || (age >= 91 && age <= 97) || (age >= 360 && age % 365 <= 6);
}

function memDailyCandidates(model, now) {
  const todayNo = _memDayNo(now.getFullYear(), now.getMonth(), now.getDate());
  const words = memWordsReady();
  const bms = (state.chatMeta && state.chatMeta.bookmarks) || {};
  // Bookmarks don't change the data generation: their keys are part of the key.
  const ck = `${model.gen}|${todayNo}|${words ? 1 : 0}|${cyrb53(Object.keys(bms).join(','))}`;
  if (_mem.dailyC && _mem.dailyC.ck === ck) return _mem.dailyC.c;
  const c = Object.create(null);
  for (const l of DAILY_LENSES) c[l] = [];
  const hidFp = i => model.hidFp.size > 0 && model.hidFp.has(state.fps[i]);
  const dayOk = n => { const k = n - model.d0; return k >= 0 && k < model.D && model.said[k] > 0 && !model.hid[k] && !model.muted[k]; };
  const dayCand = (lens, n, extra) => {
    if (!dayOk(n)) return;
    const it = memDayItems(model, n, 1);
    if (it.length) c[lens].push({ key: _dailyKey(it[0]), idx: it[0], day: n, ...extra });
  };
  const burstDay = new Set();
  for (const b of model.bursts) { for (let n = b.from; n <= b.to; n++) burstDay.add(n); dayCand('burst', b.from, { burst: b }); }
  // On this day, and the rest of the same week in earlier years.
  const otdDays = new Set();
  for (const e of memOnThisDay(model, now)) { otdDays.add(e.day); dayCand('otd', e.day, { ago: e.ago }); }
  const [yFirst] = _memYMD(model.d0);
  for (let y = now.getFullYear() - 1; y >= yFirst; y--) {
    const target = _memDayNo(y, now.getMonth(), now.getDate());   // Feb 29 in another year: Mar 1, inside the week
    for (let off = -7; off <= 7; off++) {
      const n = target + off, k = n - model.d0;
      if (otdDays.has(n) || k < 0 || k >= model.D || model.said[k] < 3) continue;
      dayCand('week', n, { ago: now.getFullYear() - y });
    }
  }
  for (const f of model.firsts) if (!hidFp(f.idx) && dayOk(model.msgDay[f.idx])) c.first.push({ key: _dailyKey(f.idx), idx: f.idx, day: model.msgDay[f.idx], first: f.key });
  for (const mon of model.months) for (const i of mon.photoPool) {
    // A screenshot or a photographed page is not a morning's memory (42-memories-deep.js).
    if (hasMedia(state.messages[i].attachment) && dayOk(model.msgDay[i]) && memPhotoLook(state.messages[i].attachment) >= 0) c.photo.push({ key: _dailyKey(i), idx: i, day: model.msgDay[i] });
  }
  for (const k of Object.keys(bms)) {
    const i = parseInt(k, 10), b = bms[k];
    if (!b || !b.added || !(i >= 0 && i < model.N) || hidFp(i) || !dayOk(model.msgDay[i])) continue;
    const age = todayNo - _memDayOfTs(b.added);
    // One key per return (a week, a month, three months, each year), so a kept
    // moment is "unseen" again each time it is due.
    const when = age <= 9 ? 'w' : age <= 33 ? 'm' : age <= 97 ? 'q' : 'y' + Math.floor((age + 6) / 365);
    if (memKeptDue(age)) c.kept.push({ key: 'k' + when + _dailyKey(i), idx: i, day: model.msgDay[i], age });
  }
  if (words) for (const it of words.recurring) c.said.push({ key: 'w:' + it.text, phrase: it.text });
  for (const r of memReunions()) {
    if (!dayOk(r.day)) continue;
    const m = state.messages[r.idx];
    c.reunion.push({ key: _dailyKey(r.idx), idx: r.idx, day: r.day, days: r.days, name: getResolvedDisplayName(m.sender) || m.sender || '' });
  }
  for (const e of memLunarDays(model, now)) dayCand('lunar', e.day, { ago: e.ago, fest: e.fest, lunar: e.lunar });
  {
    const todayNo2 = _memDayNo(now.getFullYear(), now.getMonth(), now.getDate()), a = memAnnivOn(todayNo2, memAnniversaries());
    if (a) for (const x of a.years) if (x.y < now.getFullYear() && dayOk(x.day) && !hidFp(x.idx)) c.anniv.push({ key: 'a' + x.y + _dailyKey(x.idx), idx: x.idx, day: x.day, ago: now.getFullYear() - x.y, anniv: a });
  }
  // An ordinary day: a real exchange (4–30 lines), not an important day.
  for (let k = 0; k < model.D; k++) {
    const n = k + model.d0;
    if (model.said[k] >= 4 && model.said[k] <= 30 && !burstDay.has(n)) dayCand('quiet', n, {});
  }
  _mem.dailyC = { ck, c };
  return c;
}

/* A phrase's first use (and how often since): O(1) from MemCore when ready,
   otherwise one pass over the messages (cached per model and phrase). */
function _memFirstSaid(model, phrase) {
  const fk = `${model.gen}|${phrase}`;
  if (_mem.firstSaid && _mem.firstSaid.k === fk) return _mem.firstSaid.r;
  const mc = typeof memCoreReady === 'function' ? memCoreReady() : null;
  let r = null;
  if (mc && typeof mc.firstMsgOf === 'function') {
    const hit = mc.firstMsgOf(phrase);
    if (hit && hit.idx >= 0 && hit.idx < model.N) {
      const k = model.msgDay[hit.idx] - model.d0;
      if (k >= 0 && k < model.D && !model.hid[k] && !(model.hidFp.size && model.hidFp.has(state.fps[hit.idx]))) {
        r = { idx: hit.idx, day: model.msgDay[hit.idx], since: hit.since };
      }
    }
  }
  if (!r) r = _memFirstSaidScan(model, phrase);
  _mem.firstSaid = { k: fk, r };
  return r;
}
function _memFirstSaidScan(model, phrase) {
  const p = phrase.toLowerCase();
  let first = -1, n = 0;
  for (let i = 0; i < model.N; i++) {
    const m = state.messages[i];
    if (!m.text || !_memSaid(m) || m.isDeleted || m.text.toLowerCase().indexOf(p) < 0) continue;
    const k = model.msgDay[i] - model.d0;
    if (k < 0 || k >= model.D || model.hid[k] || (model.hidFp.size && model.hidFp.has(state.fps[i]))) continue;
    if (first < 0) first = i;
    n++;
  }
  return first < 0 ? null : { idx: first, day: model.msgDay[first], since: n - 1 };
}
/* A day lens's moment must be a real exchange: two people (in a 1-on-1
   chat), at least 4 lines. */
function _memTwoVoices(model, day) {
  const it = memDayItems(model, day, 12);
  return it.length >= 4 && new Set(it.map(i => state.messages[i].sender)).size >= 2;
}

/* Today's pick: { lens, key, idx, day, … } or null. `another` puts the
   current one aside and draws again (same day). */
function memDailyPick(model, another) {
  if (!model.D || settings.storyChanges === false) return null;
  const now = new Date(), today = _memToday();
  const C = memDailyCandidates(model, now);
  const meta = state.chatMeta, st = (meta && meta.story) || {};
  const cur = st.today && typeof st.today === 'object' ? st.today : null;
  const save = story => { if (meta) { meta.story = story; dbUpdate(meta.chatId, rec => { rec.story = story; }); } };
  const saidAs = r => ({ at: _dailyKey(r.idx), since: r.since, ck: state.corrKey });
  const resolve = (lens, cand) => {
    if (lens === 'said') {
      // The first use and the count as the card first gave them today, wherever they came
      // from — until a correction changes what is counted.
      const kept = cur && cur.day === today && cur.key === cand.key && cur.at && cur.ck === state.corrKey ? _dailyIdx(model, cur.at) : -1;
      if (kept >= 0) return { ...cand, idx: kept, day: model.msgDay[kept], since: cur.since || 0 };
      const r = _memFirstSaid(model, cand.phrase);
      return r ? { ...cand, ...r } : null;
    }
    if (lens === 'quiet' && !_memTwoVoices(model, cand.day)) return null;
    return cand;
  };
  if (cur && cur.day === today && !another && C[cur.lens]) {
    let c = C[cur.lens].find(x => x.key === cur.key);
    // Today's phrase stays today's while the engine is still reading (its list is not there yet).
    if (!c && cur.lens === 'said' && !memWordsReady() && typeof cur.key === 'string') {
      const phrase = cur.key.slice(2);
      if (phrase && !hiddenTextTest(hiddenWords(), _mc.raw).anyWord(phrase)) c = { key: cur.key, phrase };
    }
    const r = c && resolve(cur.lens, c);
    if (r && cur.lens === 'said' && cur.ck !== state.corrKey) save({ ...st, today: { ...cur, ...saidAs(r) } });
    if (r) return { lens: cur.lens, ...r };
  }
  // What was on show before (yesterday's, or the one put aside) is the most
  // recently seen.
  let seen = Array.isArray(st.seen) ? st.seen.filter(k => typeof k === 'string') : [];
  if (cur && cur.key) { seen = seen.filter(k => k !== cur.key); seen.push(cur.key); seen = seen.slice(-STORY_SEEN_MAX); }
  const pos = new Map();
  seen.forEach((k, i) => pos.set(k, i));
  const n = cur && cur.day === today ? (cur.n || 0) + (another ? 1 : 0) : 0;
  const rnd = _mulberry32(cyrb53(`${state.chatId}|${today}|daily|${n}`));
  const avoid = cur ? cur.lens : null;
  const tried = new Set();
  for (let guard = 0; guard < 40; guard++) {
    let lenses = DAILY_LENSES.filter(l => C[l].some(x => !tried.has(l + x.key)));
    if (!lenses.length) return null;
    // While anything is still unseen, only lenses with something unseen take
    // part: nothing repeats until everything was shown once.
    const fresh = lenses.filter(l => C[l].some(x => !pos.has(x.key) && !tried.has(l + x.key)));
    if (fresh.length) lenses = fresh;
    if (lenses.length > 1) lenses = lenses.filter(l => l !== avoid);
    // Each lens's weight, times what this reader made of it (42-memories-deep.js);
    // on a festival its memories come first.
    const w = lenses.map(l => _DAILY_W[l] * memLensWeight(l) * (l === 'lunar' && C.lunar.some(x => x.fest) ? 4 : 1));
    let r = rnd() * w.reduce((a, b) => a + b, 0), lens = lenses[lenses.length - 1];
    for (let k = 0; k < lenses.length; k++) { if ((r -= w[k]) < 0) { lens = lenses[k]; break; } }
    // Least recently seen (never seen = -1); ties by a seeded reservoir draw.
    let best = null, bestPos = Infinity, ties = 0;
    for (const x of C[lens]) {
      if (tried.has(lens + x.key)) continue;
      const p = pos.has(x.key) ? pos.get(x.key) : -1;
      if (p < bestPos) { best = x; bestPos = p; ties = 1; } else if (p === bestPos && rnd() * ++ties < 1) best = x;
    }
    tried.add(lens + best.key);
    const res = resolve(lens, best);
    if (!res) continue;
    save({ ...st, seen, today: { day: today, lens, key: best.key, n, ...(lens === 'said' ? saidAs(res) : {}) } });
    return { lens, ...res };
  }
  return null;
}

/* The moment and the lines around it, as said that day (≤ before + 1 + after). */
function memAround(model, idx, before, after) {
  const day = model.msgDay[idx], out = [idx];
  const ok = i => { const m = state.messages[i]; return _memSaid(m) && !m.isDeleted && !(model.hidFp.size && model.hidFp.has(state.fps[i])) && (m.text || m.attachment || kindPreview(m)); };
  for (let i = idx - 1, k = 0; i >= 0 && k < before && model.msgDay[i] === day; i--) if (ok(i)) { out.unshift(i); k++; }
  for (let i = idx + 1, k = 0; i < model.N && k < after && model.msgDay[i] === day; i++) if (ok(i)) { out.push(i); k++; }
  return out;
}
function _memAgo(n) { return t(n === 1 ? 'mem.otd.yearAgo' : 'mem.otd.yearsAgo', { n }); }
function memDailyEyebrow(p, model) {
  switch (p.lens) {
    case 'otd': return t('mem.daily.otd', { ago: _memAgo(p.ago) });
    case 'week': return t('mem.daily.week', { ago: _memAgo(p.ago) });
    case 'kept': return t(p.age < 20 ? 'mem.daily.keptWeek' : p.age < 60 ? 'mem.daily.keptMonth' : p.age < 300 ? 'mem.daily.kept3' : 'mem.daily.keptYears');
    case 'burst': return t('mem.daily.burst');
    case 'first': return memFirstLabel(p.first);
    case 'photo': { const [y, mo] = _memYMD(p.day); return t('mem.daily.photo', { month: memMonthLabel(y, mo, true) }); }
    case 'said': return t('mem.daily.said', { w: truncateText(p.phrase, 40) });
    case 'reunion': return t('mem.daily.reunion', { n: p.days.toLocaleString(), name: truncateText(p.name, 30) });
    case 'anniv': return t('mem.daily.anniv', { what: memAnnivLabel(p.anniv), ago: _memAgo(p.ago) });
    case 'lunar': return p.fest ? t('mem.daily.festival', { name: t(_FEST_KEY[p.fest]), ago: _memAgo(p.ago) }) : t('mem.daily.lunar', { date: memLunarLabel(p.lunar), ago: _memAgo(p.ago) });
    default: return t('mem.daily.quiet');
  }
}
function memDailyCard() {
  const model = memModel();
  const p = memDailyPick(model, false);
  if (!p) return '';
  const dayLens = p.lens === 'otd' || p.lens === 'week' || p.lens === 'burst' || p.lens === 'quiet' || p.lens === 'lunar';
  let items, topics = [];
  if (p.lens === 'burst' || p.lens === 'quiet') ({ items, topics } = _dailyDay(model, p));
  else items = dayLens ? memDayItems(model, p.day, 5) : memAround(model, p.idx, 1, 3);
  const k = p.day - model.d0;
  let sub = memDayLabel(p.day, true);
  if (dayLens && k >= 0 && k < model.D) sub += ' · ' + memNMsgs(model.said[k]);
  const hide = p.lens === 'said' ? memHideBtn('data-mem-hide-word', p.phrase, 'mem.words.hide')
    : dayLens ? memHideBtn('data-mem-hide-day', _memIso(p.day), 'mem.hideDay') : memHideBtn('data-mem-hide-idx', p.idx, 'corr.rewindHide');
  let h = `<section class="an-card mem-daily" data-lens="${p.lens}" aria-labelledby="mem-daily-eye">${hide}` +
    `<div class="mem-daily-eye" id="mem-daily-eye">${icon(_DAILY_ICON[p.lens])} <b>${_ME(memDailyEyebrow(p, model))}</b></div>` +
    `<div class="mem-dim">${_ME(sub)}</div>`;
  if (topics.length) h += `<div class="mem-daily-x">${_ME(topics.join(' · '))}</div>`;
  h += '<div class="mem-bubbles">' + items.map(i => memBubble(i)).join('') + '</div>';
  if (p.lens === 'said' && p.since > 0) h += `<div class="mem-daily-x">${_ME(t('mem.daily.saidSince', { n: p.since.toLocaleString() }))}</div>`;
  if (p.lens === 'quiet') h += `<div class="mem-daily-x">${_ME(t('mem.daily.quietSub'))}</div>`;
  const open = dayLens ? `data-mem-day="${p.day}"` : `data-mem-go="${p.idx}"`;
  h += `<div class="mem-acts"><button type="button" class="mem-link" ${open}>${_ME(t(dayLens ? 'mem.openDay' : 'mem.daily.open'))} →</button>` +
    `<button type="button" class="mem-link" data-mem-another="1">${icon('shuffle')} ${_ME(t('mem.daily.another'))}</button></div></section>`;
  return h;
}
function memDailyAnother() {
  const body = $('an-body'), y = body.scrollTop;
  const prev = body.querySelector('.mem-daily'), prevHtml = prev ? prev.innerHTML : '';
  if (prev && typeof motionGhost === 'function') motionGhost(prev, 1, prevHtml);
  memDailyPick(memModel(), true);
  renderMemPage();
  body.scrollTop = y;
  const next = body.querySelector('.mem-daily');
  if (next && typeof motionEnter === 'function') motionEnter(next, 1);
  const a = body.querySelector('[data-mem-another]');
  if (a) a.focus();
}
