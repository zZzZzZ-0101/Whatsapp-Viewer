/* ============================================================
   OPTION E STEP 2 (Lai, 2026-11-25): the time river and "This day".

   THE TIME RIVER — behind the timeline slider at the bottom: one bar per
   month, as tall as what was said that month (square root, so one very busy
   month does not flatten every other), the month being read in the accent
   colour, a ★ wherever a bookmark is. A bar is a button that opens its
   month; a ★ opens its message. Every position comes from the slider's own
   time space (state.scrub), so a bar sits exactly where the thumb goes for
   that month and the thumb and the river never disagree.
   Cost: built once per chat when idle — memModel() (already O(n), cached
   per data generation) + O(M) bars; following the reader is O(log M) per
   scroll frame (binary search on the months' first messages); bookmarks
   O(B) when they change.

   THIS DAY — the chat's name opens a panel about the day being read: what
   was said, its photos, the same day in earlier years, the bookmarks of
   that day, and under them this chat's numbers and Contact info. Beside the
   chat on a wide screen, over it on a phone. It follows the reading: rebuilt
   only when the top message's day changes (O(that day + years)).
   ============================================================ */
let _river = null;     // { first: Int32Array (message index per bar), bars: [], cur, gen }
function _riverPct(idx) {
  const s = state.scrub;
  return s && s.span ? (s.times[idx] - s.tMin) / s.span : 0;
}
function scheduleRiver() {
  const gen = state.loadGen;
  const later = wait => { if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1500 }); else setTimeout(run, wait || 0); };
  // The day model first, in slices of 8 ms, then the bars.
  const run = () => { if (gen !== state.loadGen) return; if (state.messages.length && state.scrub && !memModelStep(8)) later(); else buildRiver(); };
  later(300);
}
function buildRiver() {
  const host = $('tl-river');
  if (!host) return;
  host.replaceChildren();
  _river = null;
  if (!state.messages.length || !state.scrub || !state.scrub.span) return;
  const model = memModel();
  if (!model.D || !model.months.length) return;
  const months = model.months, M = months.length;
  const [y0, m0] = _memYMD(model.d0);
  const firstOf = new Int32Array(M).fill(-1);
  for (let k = 0; k < model.D; k++) {
    if (model.first[k] < 0) continue;
    const [y, mo] = _memYMD(model.d0 + k);
    const mk = (y - y0) * 12 + (mo - m0);
    if (mk >= 0 && mk < M && firstOf[mk] < 0) firstOf[mk] = model.first[k];
  }
  let max = 1;
  for (const mo of months) if (mo.said > max) max = mo.said;
  const used = [];
  for (let k = 0; k < M; k++) if (firstOf[k] >= 0) used.push(k);
  const frag = document.createDocumentFragment();
  const first = new Int32Array(used.length);
  const bars = [], years = [];
  let lastYear = null;
  used.forEach((k, j) => {
    const mo = months[k];
    const a = _riverPct(firstOf[k]);
    const b = j + 1 < used.length ? _riverPct(firstOf[used[j + 1]]) : 1;
    const bar = document.createElement('button');
    bar.type = 'button';
    bar.className = 'tl-bar';
    bar.tabIndex = -1;            // one Tab stop for the river: the month being read (riverFollow)
    bar.style.left = (a * 100).toFixed(3) + '%';
    bar.style.width = (Math.max(0.0005, b - a) * 100).toFixed(3) + '%';
    const h = mo.said ? Math.max(0.14, Math.sqrt(mo.said / max)) : 0.06;
    bar.style.setProperty('--h', h.toFixed(3));
    const label = memMonthLabel(mo.y, mo.mo, true);
    bar.title = t(mo.photos ? 'river.monthPhotos' : 'river.month', { month: label, n: mo.said.toLocaleString(), p: mo.photos.toLocaleString() });
    bar.dataset.baseTitle = bar.title;
    bar.dataset.monthLabel = label;
    bar.dataset.monthSaid = String(mo.said);
    bar.setAttribute('aria-label', bar.title);
    bar.dataset.idx = firstOf[k];
    if (mo.y !== lastYear) { years.push({ y: mo.y, pct: a }); lastYear = mo.y; }
    first[j] = firstOf[k];
    bars.push(bar);
    frag.appendChild(bar);
  });
  const yearRow = document.createElement('div');
  yearRow.className = 'tl-years';
  yearRow.setAttribute('aria-hidden', 'true');
  const marks = document.createElement('div');
  marks.className = 'tl-marks';
  frag.append(yearRow, marks);
  host.appendChild(frag);
  _river = { first, bars, years, yearRow, cur: -1, stop: -1, gen: state.loadGen, marks };
  riverMarks();                  // lays the years out too, after the ★
  if (state.matches && state.matches.length) riverSearchHits(state.matches);
  const top = typeof getTopVisibleMsgIdx === 'function' ? getTopVisibleMsgIdx() : -1;
  riverFollow(top >= 0 ? top : state.messages.length - 1);
}
/* Search heatmap on the Time River: buckets `matches` into month bars via
   binary search over `_river.first`. O(|matches| log M + M). Clicking a
   lit bar jumps directly to its first search hit. */
function riverSearchHits(matches) {
  const host = $('tl-river');
  if (!host || !_river || _river.gen !== state.loadGen) return;
  const bars = _river.bars, first = _river.first, M = bars.length;
  const active = Array.isArray(matches) && matches.length > 0;
  host.classList.toggle('has-search', active);
  if (!active) {
    for (let j = 0; j < M; j++) {
      const b = bars[j];
      b.classList.remove('has-hits');
      b.style.removeProperty('--hit-h');
      delete b.dataset.hitMatchPos;
      if (b.dataset.baseTitle) {
        b.title = b.dataset.baseTitle;
        b.setAttribute('aria-label', b.dataset.baseTitle);
      }
    }
    return;
  }
  const counts = new Int32Array(M);
  const firstPos = new Int32Array(M).fill(-1);
  let maxCnt = 0;
  for (let p = 0; p < matches.length; p++) {
    const idx = matches[p];
    let lo = 0, hi = M - 1, at = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (first[mid] <= idx) { at = mid; lo = mid + 1; } else hi = mid - 1;
    }
    counts[at]++;
    if (firstPos[at] < 0) firstPos[at] = p;
    if (counts[at] > maxCnt) maxCnt = counts[at];
  }
  for (let j = 0; j < M; j++) {
    const b = bars[j], cnt = counts[j];
    if (cnt > 0) {
      b.classList.add('has-hits');
      const hh = Math.max(0.22, Math.sqrt(cnt / maxCnt));
      b.style.setProperty('--hit-h', hh.toFixed(3));
      b.dataset.hitMatchPos = String(firstPos[j]);
      const title = t(cnt === 1 ? 'river.monthHitOne' : 'river.monthHits', {
        month: b.dataset.monthLabel || '',
        hits: cnt.toLocaleString(),
        n: (+(b.dataset.monthSaid || 0)).toLocaleString(),
      });
      b.title = title;
      b.setAttribute('aria-label', title);
    } else {
      b.classList.remove('has-hits');
      b.style.removeProperty('--hit-h');
      delete b.dataset.hitMatchPos;
      if (b.dataset.baseTitle) {
        b.title = b.dataset.baseTitle;
        b.setAttribute('aria-label', b.dataset.baseTitle);
      }
    }
  }
}
/* A line where each year starts (≥ 44 px apart; the first year is the start
   date beside the river) and its number under the slider, like an axis —
   its own row, so a year never fights a ★ (2026-11-29). The number sits
   right of its line, or left of it at the river's end; none where the
   start / end dates share that row (a phone) or where it would touch the
   year before. O(years). */
const YEAR_LABEL_W = 30;
function layoutRiverYears() {
  if (!_river) return;
  const rr = $('tl-river').getBoundingClientRect(), w = rr.width;
  const rowTop = rr.bottom + 15, rowBottom = rowTop + 11;
  const blocked = [];
  for (const id of ['tl-start', 'tl-end']) {
    const r = $(id) && $(id).getBoundingClientRect();
    if (r && r.width && r.top < rowBottom && r.bottom > rowTop) blocked.push([r.left - rr.left - 6, r.right - rr.left + 6]);
  }
  const free = (from, to) => from >= 0 && to <= w && blocked.every(([a, b]) => to <= a || from >= b);
  const frag = document.createDocumentFragment();
  let lastX = -Infinity, lastEnd = -Infinity;
  _river.years.forEach((yr, j) => {
    const x = yr.pct * w;
    if (j === 0 || x - lastX < 44) return;
    lastX = x;
    const s = document.createElement('span');
    s.className = 'tl-year';
    s.style.left = (yr.pct * 100).toFixed(3) + '%';
    const n = document.createElement('span');
    n.className = 'tl-year-n';
    n.textContent = yr.y;
    if (free(x, x + YEAR_LABEL_W) && x > lastEnd + 4) { s.appendChild(n); lastEnd = x + YEAR_LABEL_W; }
    else if (free(x - YEAR_LABEL_W, x) && x - YEAR_LABEL_W > lastEnd + 4) { n.classList.add('left'); s.appendChild(n); lastEnd = x; }
    s.dataset.year = yr.y;
    frag.appendChild(s);
  });
  _river.yearRow.replaceChildren(frag);
}
/* The month being read. O(log M). */
function riverFollow(idx) {
  if (!_river || idx < 0 || _river.gen !== state.loadGen) return;
  const f = _river.first;
  let lo = 0, hi = f.length - 1, at = 0;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (f[mid] <= idx) { at = mid; lo = mid + 1; } else hi = mid - 1; }
  if (at === _river.cur) return;
  if (_river.cur >= 0 && _river.bars[_river.cur]) { _river.bars[_river.cur].classList.remove('on'); _river.bars[_river.cur].removeAttribute('aria-current'); }
  _river.cur = at;
  _river.bars[at].classList.add('on');
  _river.bars[at].setAttribute('aria-current', 'date');
  // The one Tab stop follows the reading, unless the keys are in the river.
  if (!$('tl-river').contains(document.activeElement)) _riverStop(at);
}
/* ★ for the bookmarks. Several in one place (one busy month, a long chat on
   a narrow screen, a reader who stars hundreds) are one ★ with how many —
   "★3" — instead of stars stacked on one another (2026-11-29, Lai: "will
   they fight?"). Greedy in time order: a bookmark less than MARK_GAP px from
   its group's first one joins it. O(B log B) for the sort (bookmarks are
   kept by index, not in order); at most width / MARK_GAP buttons whatever B
   is (5,000 bookmarks on 520 px: ~40 buttons, not 5,000). Re-laid when the
   river's width changes. A group's ★ opens a short list of its bookmarks. */
const MARK_GAP = 14;
function riverMarks() {
  if (!_river || !_river.marks) return;
  const bm = (state.chatMeta && state.chatMeta.bookmarks) || {};
  const w = $('tl-river').getBoundingClientRect().width || 1;
  const idxs = [];
  for (const k of Object.keys(bm)) { const i = +k; if (i >= 0 && i < state.messages.length) idxs.push(i); }
  idxs.sort((x, y) => x - y);
  const groups = [];
  for (const i of idxs) {
    const x = _riverPct(i) * w, g = groups[groups.length - 1];
    if (g && x - g.x0 < MARK_GAP) { g.items.push(i); g.x1 = x; } else groups.push({ x0: x, x1: x, items: [i] });
  }
  // "★12" is wider than "★": a group whose button would touch the one
  // before it joins it (a stack, so a join that widens a group is checked
  // against the one before again). O(groups) amortised.
  const wid = g => g.items.length === 1 ? 13 : 15 + 5.5 * (g.items.length > 99 ? 3 : String(g.items.length).length);
  const mid = g => (g.x0 + g.x1) / 2;
  const merged = [];
  for (const g of groups) {
    let cur = g;
    while (merged.length) {
      const p = merged[merged.length - 1];
      if (mid(p) + wid(p) / 2 + 2 <= mid(cur) - wid(cur) / 2) break;
      merged.pop();
      cur = { x0: p.x0, x1: cur.x1, items: p.items.concat(cur.items) };
    }
    merged.push(cur);
  }
  groups.length = 0;
  groups.push(...merged);
  const frag = document.createDocumentFragment();
  _river.markGroups = groups;
  groups.forEach((g, j) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tl-mark' + (g.items.length > 1 ? ' many' : '');
    b.tabIndex = -1;              // by keyboard, bookmarks are in Bookmarks (B); not a Tab stop each
    b.style.left = (((g.x0 + g.x1) / 2) / w * 100).toFixed(3) + '%';
    b.dataset.idx = g.items[0];
    b.dataset.group = j;
    if (g.items.length === 1) {
      b.title = _riverMarkLabel(g.items[0], bm);
      b.textContent = '★';
    } else {
      const d0 = state.messages[g.items[0]].date, d1 = state.messages[g.items[g.items.length - 1]].date;
      const days = formatDate(d0) === formatDate(d1) ? formatDate(d0) : formatDate(d0) + ' – ' + formatDate(d1);
      b.title = t('river.bookmarks', { n: g.items.length.toLocaleString(), dates: days });
      b.textContent = '★';
      const n = document.createElement('span');
      n.className = 'tl-mark-n';
      n.textContent = g.items.length > 99 ? '99+' : String(g.items.length);
      b.appendChild(n);
    }
    b.setAttribute('aria-label', b.title);
    frag.appendChild(b);
  });
  _river.marks.replaceChildren(frag);
  _river.markW = w;
  layoutRiverYears();
}
function _riverMarkLabel(i, bm) {
  const m = state.messages[i];
  const what = truncateText(String(bm[i].note || bm[i].preview || positionPreview(m) || ''), 60);
  return t('river.bookmark', { date: formatDate(m.date), what });
}
/* A group's ★: its bookmarks in a short list (the first 8, then "All …"
   opens Bookmarks). One bookmark opens at once. */
function _riverOpenGroup(btn) {
  const g = _river && _river.markGroups && _river.markGroups[+btn.dataset.group];
  if (!g) return;
  if (g.items.length === 1) { navigateTo(g.items[0], { block: 'start', flashMs: 700 }); return; }
  const bm = (state.chatMeta && state.chatMeta.bookmarks) || {};
  const items = g.items.slice(0, 8).filter(i => bm[i]).map(i => ({ label: _riverMarkLabel(i, bm), run: () => navigateTo(i, { block: 'start', flashMs: 700 }) }));
  if (g.items.length > 8) items.push({ label: t('river.allBookmarks', { n: g.items.length.toLocaleString() }), run: () => openBookmarks() });
  const r = btn.getBoundingClientRect();
  openMiniMenu(items, r.left, r.top);
  const menu = $('msg-menu');
  menu.style.top = Math.max(8, r.top - menu.offsetHeight - 6) + 'px';
}
$('tl-river').addEventListener('click', e => {
  const el = e.target.closest('.tl-bar, .tl-mark');
  if (!el || !state.messages.length) return;
  if (el.classList.contains('tl-mark')) { e.stopPropagation(); _riverOpenGroup(el); return; }
  if (el.classList.contains('has-hits') && el.dataset.hitMatchPos != null && typeof goToMatch === 'function') {
    goToMatch(+el.dataset.hitMatchPos);
    return;
  }
  const i = +el.dataset.idx;
  if (i >= 0) navigateTo(i, { block: 'start', flashMs: 700 });
});
/* The keyboard: the river is one Tab stop (a roving tabindex — a ten-year
   chat had 120 stops in the timeline); ← → Home End move between months,
   Enter or Space opens one (a button's own click). test:review V7. */
$('tl-river').addEventListener('keydown', e => {
  if (!_river || !e.target.classList.contains('tl-bar')) return;
  const bars = _river.bars, i = bars.indexOf(e.target);
  let j = -1;
  if (e.key === 'ArrowLeft') j = Math.max(0, i - 1);
  else if (e.key === 'ArrowRight') j = Math.min(bars.length - 1, i + 1);
  else if (e.key === 'Home') j = 0;
  else if (e.key === 'End') j = bars.length - 1;
  if (j < 0) return;
  e.preventDefault();
  e.stopPropagation();
  _riverStop(j);
  bars[j].focus();
});
function _riverStop(j) {
  const b = _river.bars;
  if (_river.stop >= 0 && b[_river.stop]) b[_river.stop].tabIndex = -1;
  _river.stop = j;
  b[j].tabIndex = 0;
}
if (window.ResizeObserver) {
  let _rRaf = 0;
  new ResizeObserver(() => {
    if (_rRaf) return;
    _rRaf = requestAnimationFrame(() => {
      _rRaf = 0;
      // The ★ groups depend on the width in pixels; the years are laid after them.
      if (_river && Math.abs(($('tl-river').getBoundingClientRect().width || 0) - (_river.markW || 0)) >= 1) riverMarks(); else layoutRiverYears();
    });
  }).observe($('tl-river'));
}
/* What sits at the very bottom of the screen — the timeline, or in
   immersive reading the dock — as --tl-h, so everything that floats there
   stacks above it instead of under or over it (2026-11-29 scan: the ↓
   button was hidden under the timeline since it moved to the bottom; the
   "Undo" message lay on the river). From the bottom up: the floating notes
   (--float-h, 25-photo-copies.js), "Back to …" (--pill-h, 24), "Undo";
   ↓ at the right, above the notes. */
function _bottomChrome() {
  const tl = $('timeline-bar'), dock = $('imm-dock'), root = document.documentElement.style;
  let h = tl.offsetParent !== null || getComputedStyle(tl).position === 'fixed' ? tl.getBoundingClientRect().height : 0;
  if (dock && !dock.hidden) { const r = dock.getBoundingClientRect(); if (r.height) h = Math.max(h, innerHeight - r.top); }
  root.setProperty('--tl-h', Math.round(h) + 'px');
  // The chat column: with the search panel or This day open beside it, the
  // stack is centred over the chat and ↓ keeps to its right edge (2026-11-29:
  // ↓ sat on This day, "Back to results" across the search panel).
  // What is left of the chat once the search panel and This day, which can
  // lie over it, are taken away.
  const ca = $('chat-area'), r = ca && ca.getBoundingClientRect();
  if (r && r.width) {
    let left = r.left, right = r.right;
    const sp = $('search-panel'), dp = $('day-panel');
    if (sp && document.body.classList.contains('search-open')) { const q = sp.getBoundingClientRect(); if (q.width && q.right > left && q.left <= left + 1) left = Math.max(left, q.right); }
    if (dp && !dp.hidden) { const q = dp.getBoundingClientRect(); if (q.width && q.left < right && q.right >= right - 1) right = Math.min(right, q.left); }
    if (right - left < 160) { left = r.left; right = r.right; }      // a phone: the panel covers the chat; leave it be
    root.setProperty('--chat-mid', Math.round((left + right) / 2) + 'px');
    root.setProperty('--chat-rgap', Math.max(0, Math.round(innerWidth - right)) + 'px');
  } else { root.removeProperty('--chat-mid'); root.removeProperty('--chat-rgap'); }
}
if (window.ResizeObserver) {
  let _bcRaf = 0;
  const ro = new ResizeObserver(() => {
    if (_bcRaf) return;
    _bcRaf = requestAnimationFrame(() => { _bcRaf = 0; _bottomChrome(); });
  });
  for (const id of ['timeline-bar', 'imm-dock', 'chat-area', 'search-panel', 'day-panel']) if ($(id)) ro.observe($(id));
}
addEventListener('resize', _bottomChrome);
/* Bookmarks change in several places; all of them save the chat's record —
   one cheap re-draw of the ★ after any save (dbPut calls this). */
let _riverMarkTimer = 0;
function riverBookmarksChanged() {
  clearTimeout(_riverMarkTimer);
  _riverMarkTimer = setTimeout(() => { riverMarks(); if (_day.open) dayRender(true); }, 60);
}

/* ---------------- This day ---------------- */
const _day = { open: false, dayNo: null, gen: -1, timer: 0 };
function _dayWide() { return innerWidth >= 1000; }
function openDayPanel() {
  if (!state.messages.length) return;
  const p = $('day-panel');
  _day.open = true;
  p.hidden = false;
  p.classList.add('open');
  document.body.classList.add('day-open');
  $('contact-info').setAttribute('aria-expanded', 'true');
  if (_dayWide() && settings.dayPanel !== true) { settings.dayPanel = true; saveSettings(settings); }
  dayRender(true);
  if (!_dayWide()) trapFocus(p);
}
function closeDayPanel(keepChoice) {
  const p = $('day-panel');
  if (!p.classList.contains('open')) return;
  if (!keepChoice && _dayWide() && settings.dayPanel !== false) { settings.dayPanel = false; saveSettings(settings); }
  _day.open = false;
  p.classList.remove('open');
  p.hidden = true;
  document.body.classList.remove('day-open');
  $('contact-info').setAttribute('aria-expanded', 'false');
  releaseFocusFrom(p);
}
function toggleDayPanel() { if (_day.open) closeDayPanel(); else openDayPanel(); }
/* The reader moved: the panel follows the day (debounced; only a new day
   rebuilds it). */
function dayFollow() {
  if (!_day.open) return;
  clearTimeout(_day.timer);
  _day.timer = setTimeout(() => dayRender(false), 160);
}
/* The message being read: the first row below the floating "where am I"
   pill (it covers the top ~56 px of the chat), so a jump to a day shows
   that day — not the end of the day before, peeking under the pill.
   O(log W) over the rendered window. */
function dayReadingIdx() {
  const ca = state.chatArea;
  if (!ca) return -1;
  checkPositionCaches();
  if (messageTopCache.dirty || !messageTopCache.list) refreshMessageTopCache();
  const list = messageTopCache.list;
  if (!list || !list.length) return -1;
  const y = ca.scrollTop + 56;
  let lo = 0, hi = list.length - 1, at = list.length - 1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (list[mid].top + list[mid].height > y) { at = mid; hi = mid - 1; } else lo = mid + 1; }
  return list[at] ? list[at].idx : -1;
}
function _dayNowNo(model) {
  const top = dayReadingIdx();
  const i = top >= 0 ? top : state.messages.length - 1;
  let d = model.msgDay[i];
  for (let j = i; d === -2147483648 && j < state.messages.length; j++) d = model.msgDay[j];
  return d;
}
function dayRender(force) {
  if (!_day.open || !state.messages.length) return;
  const model = memModel();
  const body = $('day-body');
  if (!model.D) { body.replaceChildren(); return; }
  const day = _dayNowNo(model);
  if (!force && day === _day.dayNo && _day.gen === state.loadGen) return;
  _day.dayNo = day; _day.gen = state.loadGen;
  const E = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const frag = document.createDocumentFragment();
  const k = day - model.d0;
  // What happened that day: O(that day).
  let said = 0, photos = [], calls = 0, firstIdx = -1;
  if (k >= 0 && k < model.D && model.first[k] >= 0) {
    firstIdx = model.first[k];
    for (let i = firstIdx; i < state.messages.length && model.msgDay[i] === day; i++) {
      const m = state.messages[i];
      if (m.kind === 'call') calls++;
      if (_memSaid(m)) said++;
      if (m.attachment && !m.hiddenCopy && isImageExt(m.attachment) && !/STICKER/i.test(m.attachment)) photos.push(m.attachment);
    }
  }
  const head = E('div', 'day-head');
  head.appendChild(E('div', 'day-date', memDayLabel(day, true)));
  const parts = [memNMsgs(said)];
  if (photos.length) parts.push(t(photos.length === 1 ? 'day.photo1' : 'day.photos', { n: photos.length.toLocaleString() }));
  if (calls) parts.push(t(calls === 1 ? 'day.call1' : 'day.calls', { n: calls.toLocaleString() }));
  head.appendChild(E('div', 'day-sub', parts.join(' · ')));
  frag.appendChild(head);
  // Its photos (first six; a tap opens the photo).
  if (photos.length) {
    const grid = E('div', 'day-photos');
    const shown = photos.filter(f => hasMedia(f)).slice(0, 6);
    for (const f of shown) {
      const b = E('button', 'day-photo');
      b.type = 'button';
      b.title = displayFileName(f);
      b.setAttribute('aria-label', t('day.openPhoto'));
      const img = document.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      b.appendChild(img);
      getPreviewUrl(f).then(u => { if (u) img.src = u; }).catch(() => {});
      b.addEventListener('click', () => openLightboxFor(f));
      grid.appendChild(b);
    }
    if (shown.length) frag.appendChild(grid);
    else frag.appendChild(E('div', 'day-hint', t('day.photosNotHere')));
  }
  // The same day in earlier years.
  const [y, mo, d] = _memYMD(day);
  const earlier = memOnThisDay(model, new Date(y, mo, d));
  const sec = (title) => { const s = E('section', 'day-sec'); s.appendChild(E('h3', 'day-h', title)); frag.appendChild(s); return s; };
  if (earlier.length) {
    const s = sec(t('day.otd'));
    for (const e of earlier.slice(0, 4)) {
      const card = E('button', 'day-card');
      card.type = 'button';
      card.appendChild(E('span', 'day-card-when', `${t(e.ago === 1 ? 'mem.otd.yearAgo' : 'mem.otd.yearsAgo', { n: e.ago })} · ${memDayLabel(e.day, false)} · ${memNMsgs(e.n)}`));
      const items = memDayItems(model, e.day, 1);
      if (items.length) {
        const m = state.messages[items[0]];
        card.appendChild(E('span', 'day-card-text', truncateText(positionPreview(m) || '', 120)));
      }
      card.appendChild(E('span', 'day-card-go', t('day.goThere')));
      const to = model.first[e.day - model.d0];
      card.addEventListener('click', () => { if (to >= 0) navigateTo(to, { block: 'start', flashMs: 700 }); });
      s.appendChild(card);
    }
  }
  // The bookmarks of that day.
  const bm = (state.chatMeta && state.chatMeta.bookmarks) || {};
  const mine = Object.keys(bm).map(Number).filter(i => i >= 0 && i < state.messages.length && model.msgDay[i] === day).sort((a, b) => a - b);
  if (mine.length) {
    const s = sec(t('day.bookmarks'));
    for (const i of mine) {
      const card = E('button', 'day-card day-bm');
      card.type = 'button';
      card.appendChild(E('span', 'day-card-text', '★ ' + truncateText(positionPreview(state.messages[i]) || '', 120)));
      if (bm[i].note) card.appendChild(E('span', 'day-card-note', truncateText(bm[i].note, 200)));
      card.addEventListener('click', () => navigateTo(i, { flashMs: 700 }));
      s.appendChild(card);
    }
  }
  if (!earlier.length && !mine.length && !photos.length) frag.appendChild(E('div', 'day-hint', t('day.quiet')));
  // This chat: its numbers and Contact / Group info.
  const s = sec(t(isGroupChat() ? 'day.groupInfo' : 'day.contactInfo'));
  const days = new Set(); for (let j = 0; j < model.D; j++) if (model.said[j]) days.add(j);
  s.appendChild(E('div', 'day-stats', [memNMsgs(state.saidCount), days.size === 1 ? t('day.day1') : t('day.days', { n: days.size.toLocaleString() }), state.mediaCount === 1 ? t('day.media1') : t('day.media', { n: (state.mediaCount || 0).toLocaleString() })].join(' · ')));
  const info = E('button', 'pm-btn day-info-btn', t(isGroupChat() ? 'day.openGroup' : 'day.openContact'));
  info.type = 'button';
  info.addEventListener('click', () => openProfileModal());
  s.appendChild(info);
  body.replaceChildren(frag);
}
$('day-close').addEventListener('click', () => closeDayPanel());
/* A new chat: the panel starts again from it (open on a wide screen if the
   reader left it open). Called after renderParsedChat. */
function dayAfterOpen() {
  _day.dayNo = null;
  if (_day.open) dayRender(true);
  else if (innerWidth >= 1500 && settings.dayPanel !== false) openDayPanel();
}
