/* ============================================================
   PHOTOS SENT TWICE — the copies panel (Lai, 2026-11-27: "refine the UI for
   the duplicate detector: more accurate, flexible and more advanced")

   The finding itself is 25-photo-copies.js. This is where the reader looks
   and decides, in one place instead of a section of My corrections:
     · the rule: Strict / Balanced / Loose, how far apart (10 s, 30 s or
       1 minute — at most a minute since 2026-12-04: copies in an export are
       seconds apart; 5 min, 30 min and a day only ever added different
       photos), same person only — changing one looks again (the
       fingerprints are kept for the chat, so a second look costs O(pairs),
       no decoding);
     · the last hide, with its own Undo at the top (#cp-undo, 2026-12-04):
       it undoes exactly that hide, and stays until the next one or OK;
     · filters with counts: all, identical files, the same picture, looks
       alike, hidden;
     · GROUPS, not pairs (a photo sent three times is one card): the photo
       that stays is marked, any other can be chosen to stay instead; each
       photo shows its time, real size in pixels and file size; a group says
       how alike and how far apart;
     · a tick per copy (identical / same picture ticked, look-alikes not),
       "Select all sure", "Select none", "Hide n selected";
     · Compare: the two big, side by side, a slider between them, or the
       differences lit up (|a − b| × 4 per colour, drawn on this device).
   Hiding stays what it was: the reader's own correction, listed, undoable,
   never a change to the export; a copy with words of its own never hides.
   ============================================================ */
const _cp = { filter: 'all', sort: 'chat', page: 40, sel: new Map(), keep: new Map(), busy: false, stop: false, gen: -1, urls: [] };
/* Cards are drawn CP_PAGE at a time (a chat can hold 100,000 copies: the
   counts, "Select all sure" and "Hide" still cover every group; only the
   drawing is paged — O(page) DOM, O(G log G) to sort). */
const CP_PAGE = 40;
const CP_FILTER_KEY = { all: 'cp.f.all', same: 'cp.f.same', sure: 'cp.f.sure', maybe: 'cp.f.maybe', hidden: 'cp.f.hidden' };
const CP_KIND_KEY = { same: 'cp.k.same', sure: 'cp.k.sure', maybe: 'cp.k.maybe' };

function openCopiesPanel(filter) {
  if (!state.messages.length) return;
  closeHeaderMenu(false);
  if ($('corr-modal').classList.contains('open')) closeCorrModal();
  if (filter) _cp.filter = filter;
  const r = copyRule();
  for (const el of document.querySelectorAll('input[name="cp-level"]')) el.checked = el.value === r.level;
  $('cp-window').value = String(r.win);
  $('cp-same').checked = r.same;
  $('cp-sort').value = _cp.sort;
  $('copies-modal').classList.add('open');
  trapFocus($('copies-modal'));
  if (_copyGroupsGen !== state.loadGen || _cp.gen !== state.loadGen) _cpSearch();
  else _cpRender();
}
function closeCopiesPanel() {
  closeCopyCompare();
  const m = $('copies-modal');
  if (!m.classList.contains('open')) return;
  releaseFocusFrom(m);
  m.classList.remove('open');
}

/* Look (again) under the current rule; the ticks start from the verdicts. */
async function _cpSearch() {
  if (_cp.busy) return;
  _cp.busy = true; _cp.stop = false;
  const gen = state.loadGen;
  const status = $('cp-status');
  // While it looks (thousands of photos take minutes): how far, and Stop.
  const text = _corrEl('span', null, t('copies.looking', { pct: 0 }));
  const stop = _corrEl('button', 'pm-btn cp-stop', t('cp.stop'));
  stop.type = 'button';
  stop.addEventListener('click', () => { _cp.stop = true; stop.disabled = true; });
  status.replaceChildren(text, stop);
  const list = await findPhotoCopies((d, n) => { text.textContent = t('copies.looking', { pct: Math.round(100 * d / Math.max(1, n)) }) + ` · ${d.toLocaleString()} / ${n.toLocaleString()}`; }, copyRule(), () => _cp.stop);
  _cp.busy = false;
  if (gen !== state.loadGen) return;
  if (!list) {        // stopped: what was found before stays
    status.textContent = t('cp.stopped');
    if ($('copies-modal').classList.contains('open')) _cpRender();
    return;
  }
  _copyFound = list; _copyFoundGen = gen;          // the note and Memories say the same
  _cp.gen = gen;
  _cp.sel.clear(); _cp.keep.clear(); _cp.page = CP_PAGE;
  for (const g of _copyGroups) for (const x of g.members) if (x !== g.keep) _cp.sel.set(x, g.kind !== 'maybe');
  status.textContent = '';
  if ($('copies-modal').classList.contains('open')) _cpRender();
}

/* A group as the reader sees it now: who stays (their choice or the
   finder's), and its copies still shown. */
function _cpKeeper(g) { return _cp.keep.has(g.members[0]) ? _cp.keep.get(g.members[0]) : g.keep; }
function _cpOpenCopies(g) {
  const k = _cpKeeper(g);
  return g.members.filter(x => x !== k && !state.messages[x].hiddenCopy);
}
/* Listed: groups with something that can be hidden (a copy with words of
   its own never hides, so a group of only those has nothing to choose). */
function _cpGroupsShown() {
  if (_copyGroupsGen !== state.loadGen) return [];
  return _copyGroups.filter(g => g.members.some(x => !state.messages[x].hiddenCopy && _copyBare(state.messages[x]) && x !== _cpKeeper(g)) ||
    (_cp.keep.has(g.members[0]) && _cpOpenCopies(g).length));
}

function _cpRender() {
  cpRenderUndo();
  const groups = _cpGroupsShown();
  const count = { all: groups.length, same: 0, sure: 0, maybe: 0, hidden: hiddenCopyCount() };
  for (const g of groups) count[g.kind]++;
  const bar = $('cp-filters');
  bar.replaceChildren();
  for (const f of ['all', 'same', 'sure', 'maybe', 'hidden']) {
    const b = _corrEl('button', 'cp-filter' + (_cp.filter === f ? ' on' : ''), `${t(CP_FILTER_KEY[f])} · ${count[f].toLocaleString()}`);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(_cp.filter === f));
    b.addEventListener('click', () => { _cp.filter = f; _cp.page = CP_PAGE; _cpRender(); });
    bar.appendChild(b);
  }
  const list = $('cp-list');
  list.replaceChildren();
  const foot = $('copies-modal').querySelector('.cp-foot');
  if (_cp.filter === 'hidden') {
    foot.hidden = true;
    if (!count.hidden) list.appendChild(_corrEl('p', 'corr-hint', t('cp.noneHidden')));
    else list.appendChild(renderHiddenCopies({ noId: true, after: _cpRender }));
    return;
  }
  foot.hidden = false;
  const shown = _cpSorted(groups.filter(g => _cp.filter === 'all' || g.kind === _cp.filter));
  if (!shown.length) list.appendChild(_corrEl('p', 'corr-hint', t(groups.length ? 'cp.noneHere' : 'cp.noneAll')));
  const frag = document.createDocumentFragment();
  for (const g of shown.slice(0, _cp.page)) frag.appendChild(_cpCard(g));
  list.appendChild(frag);
  if (shown.length > _cp.page) {
    // More: a button, pressed by itself when it scrolls into view.
    const more = _corrEl('button', 'pm-btn cp-more', t('cp.more', { n: Math.min(CP_PAGE, shown.length - _cp.page).toLocaleString(), left: (shown.length - _cp.page).toLocaleString() }));
    more.type = 'button';
    const go = () => { if (!more.isConnected) return; const y = list.scrollTop; _cp.page += CP_PAGE; _cpRender(); list.scrollTop = y; };
    more.addEventListener('click', go);
    list.appendChild(more);
    if (window.IntersectionObserver) { const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); go(); } }, { root: list }); io.observe(more); }
  }
  _cpFoot();
}
/* The order of the cards: in the chat (oldest first), newest first, most
   copies first, least alike first (the ones worth a look), or most space
   their copies take. O(G log G). */
function _cpBytesOf(g) {
  const k = _cpKeeper(g);
  let n = 0;
  for (const x of g.members) if (x !== k) { const f = copyThumbFacts(state.messages[x].attachment); if (f) n += f.size; }
  return n;
}
function _cpSorted(list) {
  const by = {
    chat: (a, b) => a.members[0] - b.members[0],
    newest: (a, b) => b.members[0] - a.members[0],
    most: (a, b) => b.members.length - a.members.length || a.members[0] - b.members[0],
    least: (a, b) => a.alike - b.alike || a.members[0] - b.members[0],
    biggest: null,
  }[_cp.sort];
  if (_cp.sort === 'biggest') {
    const size = new Map(list.map(g => [g, _cpBytesOf(g)]));
    return list.slice().sort((a, b) => size.get(b) - size.get(a) || a.members[0] - b.members[0]);
  }
  return list.slice().sort(by || ((a, b) => a.members[0] - b.members[0]));
}

function _cpApart(s) {
  return s < 60 ? t('cp.apartS', { n: s }) : s < 3600 ? t('cp.apartM', { n: Math.round(s / 60) }) : t('cp.apartH', { n: Math.round(s / 3600) });
}
function _cpBytes(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
function _cpFacts(idx) {
  const m = state.messages[idx], f = copyThumbFacts(m.attachment);
  const parts = [formatTime(m.time)];
  if (f && f.w && f.h) parts.push(`${f.w}×${f.h}`);
  if (f && f.size) parts.push(_cpBytes(f.size));
  return parts.join(' · ');
}

function _cpCard(g) {
  const msgs = state.messages, keeper = _cpKeeper(g);
  const card = _corrEl('section', 'cp-card cp-' + g.kind);
  card.setAttribute('aria-label', t('cp.groupLabel', { n: g.members.length, date: formatDate(msgs[g.members[0]].date) }));
  const head = _corrEl('div', 'cp-card-head');
  head.appendChild(_corrEl('span', 'cp-kind', t(CP_KIND_KEY[g.kind])));
  const meta = [formatDate(msgs[g.members[0]].date)];
  if (g.kind !== 'same') meta.push(t('cp.alike', { n: g.alike }));
  meta.push(_cpApart(g.dt));
  if (msgs[g.members[0]].sender !== msgs[g.members[g.members.length - 1]].sender) meta.push(t('cp.twoPeople'));
  head.appendChild(_corrEl('span', 'cp-meta', meta.join(' · ')));
  const cmp = _corrEl('button', 'pm-btn cp-compare-btn', t('cp.compare'));
  cmp.type = 'button';
  cmp.addEventListener('click', () => openCopyCompare(g));
  head.appendChild(cmp);
  card.appendChild(head);
  const row = _corrEl('div', 'cp-tiles');
  for (const x of g.members) {
    if (msgs[x].hiddenCopy) continue;
    const tile = _corrEl('figure', 'cp-tile' + (x === keeper ? ' cp-keep' : ''));
    tile.appendChild(_copyPairImg(msgs[x].attachment));
    const cap = _corrEl('figcaption', 'cp-cap');
    cap.appendChild(_corrEl('span', 'cp-facts', _cpFacts(x)));
    if (x === keeper) cap.appendChild(_corrEl('span', 'cp-badge', t('cp.stays')));
    else if (!_copyBare(msgs[x])) cap.appendChild(_corrEl('span', 'cp-words', t('cp.hasWords')));
    else {
      const lab = _corrEl('label', 'cp-tick');
      const cb = _corrEl('input');
      cb.type = 'checkbox';
      cb.checked = !!_cp.sel.get(x);
      cb.setAttribute('aria-label', t('cp.hideLabel', { time: formatTime(msgs[x].time), date: formatDate(msgs[x].date) }));
      cb.addEventListener('change', () => { _cp.sel.set(x, cb.checked); _cpFoot(); });
      lab.append(cb, _corrEl('span', null, t('cp.hide')));
      cap.appendChild(lab);
      const kb = _corrEl('button', 'cp-keep-btn', t('cp.keepThis'));
      kb.type = 'button';
      kb.addEventListener('click', () => {
        // This one stays instead; the one that stayed becomes a copy, ticked
        // as the group's verdict says.
        _cp.keep.set(g.members[0], x);
        _cp.sel.set(keeper, g.kind !== 'maybe' && _copyBare(msgs[keeper]));
        _cp.sel.delete(x);
        _cpRender();
      });
      cap.appendChild(kb);
    }
    tile.appendChild(cap);
    row.appendChild(tile);
  }
  card.appendChild(row);
  return card;
}

/* The last hide, undoable from the top of the panel (2026-12-04): "Last
   change: hid n copies at 10:42 · Undo — show these n again · OK". It
   stays through filters, Compare and re-looks until the next hide, an
   Undo (then the one before is offered) or OK (25-photo-copies.js). */
function cpRenderUndo() {
  const bar = $('cp-undo');
  const acts = _copyActsNow(), act = acts[acts.length - 1];
  bar.replaceChildren();
  bar.hidden = !act;
  if (!act) return;
  const when = new Date(act.at).toLocaleTimeString(CURRENT_LANG === 'zh' ? 'zh-CN' : undefined, { hour: '2-digit', minute: '2-digit' });
  bar.appendChild(_corrEl('span', 'cp-undo-text', t(act.n === 1 ? 'cp.lastOne' : 'cp.lastN', { n: act.n.toLocaleString(), time: when })));
  for (const b of _copyUndoButtons(act, state.loadGen, () => { bar.hidden = true; }, true)) bar.appendChild(b);
}
/* What "Hide" will hide: every ticked copy of a shown group, beside the
   photo that stays. */
function _cpSelected() {
  const out = [];
  for (const g of _cpGroupsShown()) {
    const keep = _cpKeeper(g);
    for (const x of _cpOpenCopies(g)) if (_cp.sel.get(x) && _copyBare(state.messages[x])) out.push({ keep, copy: x, sure: g.kind !== 'maybe', same: g.kind === 'same' });
  }
  return out;
}
function _cpFoot() {
  const n = _cpSelected().length;
  const b = $('cp-hide');
  b.textContent = t('cp.hideN', { n: n.toLocaleString() });
  b.disabled = n === 0;
}
$('cp-hide').addEventListener('click', async () => {
  const list = _cpSelected();
  if (!list.length) return;
  await hidePhotoCopies(list);
  _cpRender();
});
$('cp-sel-sure').addEventListener('click', () => {
  for (const g of _cpGroupsShown()) for (const x of _cpOpenCopies(g)) _cp.sel.set(x, g.kind !== 'maybe');
  _cpRender();
});
$('cp-sel-none').addEventListener('click', () => { _cp.sel.clear(); _cpRender(); });
$('copies-close').addEventListener('click', closeCopiesPanel);
$('copies-modal').addEventListener('click', e => { if (e.target === $('copies-modal')) closeCopiesPanel(); });
/* The rule: saved as the reader's choice, then a fresh look. */
function _cpRuleChanged() {
  const level = (document.querySelector('input[name="cp-level"]:checked') || {}).value || 'balanced';
  settings.copyRule = { level, win: +$('cp-window').value, same: $('cp-same').checked };
  saveSettings(settings);
  _cpSearch();
}
for (const el of document.querySelectorAll('input[name="cp-level"]')) el.addEventListener('change', _cpRuleChanged);
$('cp-window').addEventListener('change', _cpRuleChanged);
$('cp-sort').addEventListener('change', () => { _cp.sort = $('cp-sort').value; _cp.page = CP_PAGE; _cpRender(); });
$('cp-same').addEventListener('change', _cpRuleChanged);

/* ---------------- Compare ----------------
   The photo that stays beside one copy (chips switch between copies when
   there are more). Three ways to look: side by side; one over the other
   with a slider; the differences lit up. Pictures are read for this view
   only and let go when it closes. */
const _cmp = { g: null, a: -1, b: -1, mode: 'side', bmpA: null, bmpB: null, gen: 0 };
function _cmpFree() {
  for (const u of _cp.urls) URL.revokeObjectURL(u);
  _cp.urls = [];
  for (const k of ['bmpA', 'bmpB']) { if (_cmp[k] && _cmp[k].close) _cmp[k].close(); _cmp[k] = null; }
}
async function openCopyCompare(g, other) {
  const keeper = _cpKeeper(g);
  const copies = g.members.filter(x => x !== keeper && !state.messages[x].hiddenCopy);
  _cmp.g = g; _cmp.a = keeper; _cmp.b = other != null ? other : copies[0];
  _cmpFree();
  const gen = ++_cmp.gen;
  const box = $('cp-compare');
  box.classList.add('open');
  trapFocus(box);
  const chips = $('cp-compare-chips');
  chips.replaceChildren();
  if (copies.length > 1) for (const x of copies) {
    const c = _corrEl('button', 'cp-filter' + (x === _cmp.b ? ' on' : ''), formatTime(state.messages[x].time));
    c.type = 'button';
    c.setAttribute('aria-pressed', String(x === _cmp.b));
    c.addEventListener('click', () => openCopyCompare(g, x));
    chips.appendChild(c);
  }
  $('cp-stage').replaceChildren(_corrEl('p', 'corr-hint', t('cp.loading')));
  const [ba, bb] = await Promise.all([getMediaBlob(state.messages[_cmp.a].attachment, { keep: false }), getMediaBlob(state.messages[_cmp.b].attachment, { keep: false })]);
  if (gen !== _cmp.gen || !ba || !bb) return;
  _cp.urls = [URL.createObjectURL(ba), URL.createObjectURL(bb)];
  try { [_cmp.bmpA, _cmp.bmpB] = await Promise.all([createImageBitmap(ba), createImageBitmap(bb)]); } catch (_) { _cmp.bmpA = _cmp.bmpB = null; }
  if (gen !== _cmp.gen) return;
  $('cp-compare-facts').textContent = `${t('cp.stays')}: ${_cpFacts(_cmp.a)}  ·  ${t('cp.copy')}: ${_cpFacts(_cmp.b)}` + (g.kind === 'same' ? '  ·  ' + t('cp.k.same') : '  ·  ' + t('cp.alike', { n: g.alike }));
  _cmpShow(_cmp.mode);
}
function _cmpShow(mode) {
  _cmp.mode = mode;
  for (const b of document.querySelectorAll('#cp-compare [data-cp-mode]')) b.setAttribute('aria-pressed', String(b.dataset.cpMode === mode));
  const stage = $('cp-stage');
  if (_cp.urls.length < 2) return;
  const img = (u, cls) => { const i = _corrEl('img', cls); i.alt = ''; i.src = u; return i; };
  if (mode === 'side') {
    // Each picture says which it is.
    const fig = (u, label, idx) => { const f = _corrEl('figure', 'cp-big-fig'); f.append(img(u, 'cp-big'), _corrEl('figcaption', 'cp-big-cap', `${label} · ${_cpFacts(idx)}`)); return f; };
    stage.replaceChildren(fig(_cp.urls[0], t('cp.stays'), _cmp.a), fig(_cp.urls[1], t('cp.copy'), _cmp.b));
  } else if (mode === 'wipe') {
    const wrap = _corrEl('div', 'cp-wipe');
    const under = img(_cp.urls[0], 'cp-wipe-img'), over = img(_cp.urls[1], 'cp-wipe-img cp-wipe-over');
    const range = _corrEl('input', 'cp-wipe-range');
    range.type = 'range'; range.min = '0'; range.max = '100'; range.value = '50';
    range.setAttribute('aria-label', t('cp.wipeLabel'));
    const set = () => { over.style.clipPath = `inset(0 0 0 ${range.value}%)`; };
    range.addEventListener('input', set);
    set();
    wrap.append(under, over);
    stage.replaceChildren(wrap, range);
  } else {
    stage.replaceChildren(_cmpDiffCanvas() || _corrEl('p', 'corr-hint', t('cp.noDiff')), _corrEl('p', 'corr-hint cp-diff-hint', t('cp.diffHint')));
  }
}
/* The differences, lit up: both pictures drawn at the same size (≤ 720 px
   wide), each pixel |a − b| per colour × 4 — black where they agree. O(pixels). */
function _cmpDiffCanvas() {
  const A = _cmp.bmpA, B = _cmp.bmpB;
  if (!A || !B) return null;
  const w = Math.min(720, A.width), h = Math.max(1, Math.round(w * A.height / A.width));
  const draw = bmp => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, w, h); return x.getImageData(0, 0, w, h); };
  const da = draw(A), db = draw(B);
  const out = document.createElement('canvas');
  out.width = w; out.height = h; out.className = 'cp-big cp-diff';
  const ctx = out.getContext('2d');
  const res = ctx.createImageData(w, h), p = res.data, a = da.data, b = db.data;
  for (let i = 0; i < p.length; i += 4) {
    p[i] = Math.min(255, Math.abs(a[i] - b[i]) * 4);
    p[i + 1] = Math.min(255, Math.abs(a[i + 1] - b[i + 1]) * 4);
    p[i + 2] = Math.min(255, Math.abs(a[i + 2] - b[i + 2]) * 4);
    p[i + 3] = 255;
  }
  ctx.putImageData(res, 0, 0);
  return out;
}
function closeCopyCompare() {
  const box = $('cp-compare');
  if (!box.classList.contains('open')) return;
  _cmp.gen++;
  _cmpFree();
  $('cp-stage').replaceChildren();
  releaseFocusFrom(box);
  box.classList.remove('open');
}
for (const b of document.querySelectorAll('#cp-compare [data-cp-mode]')) b.addEventListener('click', () => _cmpShow(b.dataset.cpMode));
$('cp-compare-close').addEventListener('click', closeCopyCompare);
$('cp-compare').addEventListener('click', e => { if (e.target === $('cp-compare')) closeCopyCompare(); });
