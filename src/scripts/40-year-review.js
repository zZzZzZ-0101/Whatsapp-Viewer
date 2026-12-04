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
const _yr = { y: null, i: 0, cards: [], resume: false, el: null, gen: -1 };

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
function memYearCards(d) {
  const { y, model } = d, cards = [];
  const big = (n, sub) => `<div class="yr-big">${_ME(n)}</div><div class="yr-sub">${_ME(sub)}</div>`;
  const head = s => `<h3 class="yr-h">${_ME(s)}</h3>`;
  const media = [];
  if (d.photos) media.push(`${d.photos.toLocaleString()} ${t('st.photos')}`);
  if (d.voice) media.push(`${t('st.row.voice')} ${d.voice.toLocaleString()}`);
  cards.push(`<div class="yr-year">${y}</div>` + big(d.total.toLocaleString(), t('yr.introSub', { talked: d.talked.toLocaleString(), days: d.days })) +
    (media.length ? `<div class="yr-sub">${_ME(media.join(' · '))}</div>` : ''));
  const first = memDayItems(model, d.firstDay, 1)[0];
  if (first !== undefined) cards.push(head(t('yr.first', { y })) + `<div class="mem-dim yr-when">${_ME(memDayLabel(d.firstDay, true))}</div>` +
    `<div class="mem-bubbles">${memAround(model, first, 0, 2).map(i => memBubble(i)).join('')}</div>`);
  if (d.months.length > 1 && d.topMonth && d.topMonth.said) {
    const max = Math.max(...d.months.map(m => m.said));
    const bars = Array.from({ length: 12 }, (_, mo) => {
      const m = d.months.find(x => x.mo === mo), v = m ? m.said : 0;
      return `<span class="yr-bar${m === d.topMonth ? ' on' : ''}"><i style="height:${v ? Math.max(4, Math.round(v / max * 100)) : 0}%"></i><b>${_ME(memMonthLabel(y, mo).slice(0, 3))}</b></span>`;
    }).join('');
    cards.push(head(t('yr.month', { month: memMonthLabel(y, d.topMonth.mo, true) })) + `<div class="yr-sub">${_ME(memNMsgs(d.topMonth.said))}</div><div class="yr-bars" aria-hidden="true">${bars}</div>`);
  }
  if (d.busy >= 0) {
    const items = memDayItems(model, d.busy, 40);
    const start = items.length > 3 ? Math.floor(Math.random() * (items.length - 2)) : 0;
    cards.push(head(t('yr.busiest')) + big(memDayLabel(d.busy), memNMsgs(d.busyN)) +
      `<div class="mem-bubbles">${items.slice(start, start + 3).map(i => memBubble(i)).join('')}</div>` +
      `<div class="mem-acts"><button type="button" class="mem-link" data-mem-day="${d.busy}">${_ME(t('mem.openDay'))} →</button></div>`);
  }
  if (d.streak > 1) cards.push(head(t('yr.streak')) + big(t('st.nDays', { n: d.streak.toLocaleString() }),
    t('mem.range', { from: memDayLabel(d.streakTo - d.streak + 1), to: memDayLabel(d.streakTo) })) +
    `<div class="mem-acts"><button type="button" class="mem-link" data-mem-day="${d.streakTo - d.streak + 1}">${_ME(t('mem.openDay'))} →</button></div>`);
  const w = memWordsReady(), part = w && w.parts.find(p => p.kind === 'year' && p.label === String(y));
  if (part && part.items.length) cards.push(head(t('yr.words', { y })) + '<ol class="st-wl yr-wl">' + part.items.slice(0, 5).map(it =>
    `<li><button type="button" class="mem-phrase" data-mem-search="${_ME(it.text)}" title="${_ME(t('mem.words.searchIt'))}">${_ME(it.text)}</button></li>`).join('') + '</ol>');
  if (d.pool.length) cards.push(head(t('yr.photos', { y })) + '<div class="yr-photos">' + _yrSome(memPhotoChoices(d.pool), 6).map(i => {
    const f = state.messages[i].attachment;
    return `<img alt="" data-mem-src="${escapeHtml(f)}" data-mem-photo="${_ME(f)}">`;
  }).join('') + '</div>');
  if (d.burst) cards.push(head(t('yr.burst')) + big(memBurstLabel(d.burst), t('mem.burstSub', { n: d.burst.msgs.toLocaleString(), x: d.burst.ratio >= 10 ? Math.round(d.burst.ratio) : d.burst.ratio.toFixed(1) })) +
    (d.burst.topics && d.burst.topics.length ? `<div class="yr-sub">${_ME(d.burst.topics.join(' · '))}</div>` : '') +
    `<div class="mem-acts"><button type="button" class="mem-link" data-mem-day="${d.burst.from}">${_ME(t('mem.openDay'))} →</button></div>`);
  if (isGroupChat() && d.people.length > 1) cards.push(head(t('yr.people')) + '<ol class="st-wl yr-wl">' + d.people.slice(0, 5).map(p =>
    `<li><span class="mem-phrase">${_ME(getResolvedDisplayName(p.name) || p.name)}</span><span class="mem-dim">${p.n.toLocaleString()}</span></li>`).join('') + '</ol>' +
    (d.joined.length ? `<div class="yr-sub">${_ME(t('yr.joined', { names: d.joined.slice(0, 8).map(n => getResolvedDisplayName(n) || n).join(', ') }))}</div>` : ''));
  const lastItems = memDayItems(model, d.lastDay, 1e6);
  if (lastItems.length && d.lastDay !== d.firstDay) {
    const last = lastItems[lastItems.length - 1];
    cards.push(head(t('yr.last', { y })) + `<div class="mem-dim yr-when">${_ME(memDayLabel(d.lastDay, true))}</div>` +
      `<div class="mem-bubbles">${memAround(model, last, 2, 0).map(i => memBubble(i)).join('')}</div>` +
      `<div class="mem-acts"><button type="button" class="mem-link" data-mem-go="${last}">${_ME(t('yr.readOn'))} →</button></div>`);
  }
  return cards;
}
/* Years that have something said, newest first. */
function memReviewYears() {
  const model = memModel();
  return model.years.filter(y => y.said > 0).map(y => y.y).reverse();
}
function yrOpen(y, at) {
  const d = memYearData(y);
  if (!d) return;
  memWords();                                  // warm "Our words" for the words card next time
  const host = $('analytics');
  yrClose(true);
  _yr.y = y; _yr.cards = memYearCards(d); _yr.i = Math.min(Math.max(0, at || 0), _yr.cards.length - 1); _yr.resume = false; _yr.gen = state.loadGen;
  const v = _yr.el = document.createElement('div');
  v.className = 'yr-view';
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
  _yr.i = Math.min(Math.max(0, i), _yr.cards.length - 1);
  const card = _yr.el.querySelector('#yr-card');
  card.innerHTML = _yr.cards[_yr.i];
  card.dataset.card = String(_yr.i);
  _yr.el.querySelectorAll('.yr-seg').forEach((s, k) => { s.classList.toggle('done', k < _yr.i); s.classList.toggle('on', k === _yr.i); s.setAttribute('aria-current', k === _yr.i ? 'step' : 'false'); });
  _yr.el.querySelector('[data-yr-step="-1"]').disabled = _yr.i === 0;
  _yr.el.querySelector('[data-yr-step="1"]').disabled = _yr.i === _yr.cards.length - 1;
  $('yr-count').textContent = t('yr.card', { i: _yr.i + 1, n: _yr.cards.length });
  card.querySelectorAll('img[data-mem-src], video[data-mem-video]').forEach(_memLoadImg);
  // Focus stays in the year: on the card when it was elsewhere, or on a ‹ ›
  // that has just been disabled at the first / last card (a disabled button
  // drops focus to <body>, and the keys and Esc would then go to Memories).
  const ae = document.activeElement;
  if (!ae || ae.disabled || !_yr.el.contains(ae)) card.focus({ preventScroll: true });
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
