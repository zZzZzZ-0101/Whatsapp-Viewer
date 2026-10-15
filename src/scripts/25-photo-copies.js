/* ============================================================
   PHOTOS THE EXPORT CONTAINS TWICE (Lai, 2026-10-14)

   Some exports hold the same picture twice: two files, two lines, a few
   seconds apart ("…-PHOTO-…-07-17-39.jpg" and "…-07-17-41.jpg"), although it
   was sent once (sending in HD is one likely cause). The viewer shows what
   the export says — so it finds these pairs and ASKS before hiding the
   second copy (Lai chose "find and ask once"). A hidden copy is the user's
   own correction (`copy: 'hidden'`): kept in the export, listed and undoable
   in My corrections, carried in backups; it becomes an invisible row like an
   album member, and albums, gallery, search, counts, Numbers, the
   full-screen list and Memories skip it.

   Finding: candidate pairs are photos from the same person at most
   COPY_WINDOW_S seconds apart with at most COPY_LOOKAHEAD messages between
   them — O(N). Each candidate picture is decoded once at 128 px wide and
   averaged down to a 16×16 grey thumbnail, plus its aspect ratio and file
   size. Two pictures are compared:
     same   the files are byte for byte identical (sizes equal, then bytes)
     sure   mean difference < 3 and no cell differs by 30 or more
     maybe  mean difference < 6 and no cell differs by 60 or more
   (out of 255). An HD and a normal copy of one photo differ by ~0–1 on
   average; two burst shots by far more — and a still scene where one thing
   moved has a low mean but a few very different cells, which the per-cell
   cap catches. Matches join into groups (union–find: a picture three times
   is one group). Each group keeps its SHARPEST copy — the largest file (Lai,
   2026-10-14: "keep the sharper one"; the HD copy is the bigger file), the
   earlier one on a tie — and offers to hide the others, except any copy
   with a caption or reactions of its own: hiding never hides words.
   "Show each once" hides only sure groups; maybe groups are listed,
   unticked, for the reader to look at. Cost: one small decode per
   candidate picture, in the background, never kept in memory.

   Transparent (Lai, 2026-10-15: "I don't know what the 150 duplicates
   removed are … make every operation transparent and readable"): while it
   looks, a quiet line says so with a percentage; the note says how many are
   sure AND how many only look alike; every hidden copy is listed in My
   corrections beside the photo that stayed, with why it was taken for a
   copy and its own "Show again"; Memories → Collections says the same; and
   "Copy numbers for a report" copies only numbers (seconds apart, sizes,
   differences) — never a picture, a name or a date.
   Speed: the pictures are decoded COPY_PARALLEL at a time (decoding and
   unzipping run off the main thread), each file once; the comparisons are
   then O(pairs). On Lai's export (~2,200 photos) one at a time took ~5 min.
   ============================================================ */
const COPY_WINDOW_S = 60, COPY_LOOKAHEAD = 6, COPY_PARALLEL = 4;
const COPY_SURE = { mean: 3, cell: 30 }, COPY_MAYBE = { mean: 6, cell: 60 };
const _copyThumbs = new Map();     // file name → { g: Uint8Array(256), ar } | null — for one chat
let _copyThumbsGen = -1;

/* A picture someone sent (not a sticker), the kind that can be a copy. */
function isCopyablePhoto(m) {
  return !!m && !m.isSystem && !m.isDeleted && !!m.attachment &&
    isImageExt(m.attachment) && !/STICKER|\.webp$/i.test(m.attachment);
}
function _copyCandidate(m) {
  return isCopyablePhoto(m) && !m.hiddenCopy && hasMedia(m.attachment);
}
/* Hiding it would hide nothing but the picture. */
function _copyBare(m) {
  return !(m.text && m.text.trim()) && !(m.reactions && m.reactions.length);
}
function _copyTime(m) { return parseDateMs(m.date) + timeOfDayMs(m.time); }

async function _copyThumb(name) {
  if (_copyThumbsGen !== state.loadGen) { _copyThumbs.clear(); _copyThumbsGen = state.loadGen; }
  const key = name.toLowerCase();
  if (_copyThumbs.has(key)) return _copyThumbs.get(key);
  // Kept from an earlier search of this chat (cached previews): no decode.
  const kept = await cachedCopyThumb(name);
  if (kept) { _copyThumbs.set(key, kept); return kept; }
  let out = null;
  try {
    const blob = await getMediaBlob(name, { keep: false });   // not kept in memory after this
    if (blob) {
      // Decoded small (128 px wide, height in proportion), then averaged
      // ('high', not sampled at 16×16 points: a fine-textured 3000 px photo
      // and its 1200 px copy then agree).
      const mid = await createImageBitmap(blob, { resizeWidth: 128, resizeQuality: 'high' });
      const small = await createImageBitmap(mid, { resizeWidth: 16, resizeHeight: 16, resizeQuality: 'high' });
      const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(16, 16) : Object.assign(document.createElement('canvas'), { width: 16, height: 16 });
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(small, 0, 0);
      const d = ctx.getImageData(0, 0, 16, 16).data;
      const g = new Uint8Array(256);
      for (let p = 0; p < 256; p++) g[p] = (d[p * 4] * 299 + d[p * 4 + 1] * 587 + d[p * 4 + 2] * 114) / 1000;
      out = { g, ar: mid.width / Math.max(1, mid.height), size: blob.size };
      if (mid.close) mid.close();
      if (small.close) small.close();
    }
  } catch (_) { out = null; }       // not a decodable picture: never a copy
  _copyThumbs.set(key, out);
  storeCopyThumb(name, out);
  return out;
}
/* Byte for byte the same file? Read again (not kept) only when the sizes
   are equal, which for different photos almost never happens. O(size). */
async function _copyIdentical(nameA, nameB) {
  const [a, b] = await Promise.all([getMediaBlob(nameA, { keep: false }), getMediaBlob(nameB, { keep: false })]);
  if (!a || !b || a.size !== b.size) return false;
  const [x, y] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
  const u = new Uint8Array(x), v = new Uint8Array(y);
  for (let k = 0; k < u.length; k++) if (u[k] !== v[k]) return false;
  return true;
}
/* How different two thumbnails are: mean and largest cell difference (out
   of 255), and how far their shapes differ. O(256). */
function _copyDiff(a, b) {
  if (!a || !b) return null;
  let sum = 0, cell = 0;
  for (let p = 0; p < 256; p++) { const d = Math.abs(a.g[p] - b.g[p]); sum += d; if (d > cell) cell = d; }
  return { mean: sum / 256, cell, shape: Math.abs(a.ar / b.ar - 1) };
}
/* → 'sure' | 'maybe' | null */
function _copyMatch(a, b) {
  const d = _copyDiff(a, b);
  if (!d || d.shape > 0.03) return null;
  if (d.mean < COPY_SURE.mean && d.cell < COPY_SURE.cell) return 'sure';
  if (d.mean < COPY_MAYBE.mean && d.cell < COPY_MAYBE.cell) return 'maybe';
  return null;
}
/* The last search's numbers, for "Copy numbers for a report" (no picture,
   name or date in them). */
let _copyStats = null;

/* → [{ keep, copy, sure, same }] message indices, by copy in chat order, or
   null when another chat was opened meanwhile. `onProgress(done, of)`. */
async function findPhotoCopies(onProgress) {
  const msgs = state.messages, gen = state.loadGen;
  const pairs = [];
  for (let i = 0; i < msgs.length; i++) {
    if (!_copyCandidate(msgs[i])) continue;
    const ti = _copyTime(msgs[i]);
    for (let j = i + 1; j < msgs.length && j <= i + COPY_LOOKAHEAD; j++) {
      const n = msgs[j];
      if (_copyTime(n) - ti > COPY_WINDOW_S * 1000) break;
      if (_copyCandidate(n) && n.sender === msgs[i].sender) pairs.push([i, j]);
    }
  }
  // Decode every picture that takes part, COPY_PARALLEL at a time, each
  // once (the thumbnails are cached for this chat). This is the slow part.
  const t0 = performance.now();
  const files = [...new Set(pairs.flat().map(i => msgs[i].attachment))];
  let next = 0, decoded = 0, last = performance.now();
  if (onProgress) onProgress(0, files.length);
  const worker = async () => {
    while (next < files.length && gen === state.loadGen) {
      await _copyThumb(files[next++]);
      decoded++;
      if (onProgress && performance.now() - last > 150) { onProgress(decoded, files.length); last = performance.now(); }
    }
  };
  await Promise.all(Array.from({ length: COPY_PARALLEL }, worker));
  if (gen !== state.loadGen) return null;
  if (onProgress) onProgress(files.length, files.length);
  const stats = { pairs: pairs.length, files: files.length, ms: 0, rows: [] };
  // Union–find over the matches; per group: are all links sure / identical?
  const parent = new Map(), weak = new Set(), notSame = new Set();
  const root = x => { while (parent.has(x) && parent.get(x) !== x) x = parent.get(x); return x; };
  for (const [i, j] of pairs) {
    if (gen !== state.loadGen) return null;
    const ti = await _copyThumb(msgs[i].attachment), tj = await _copyThumb(msgs[j].attachment);
    const match = _copyMatch(ti, tj), d = _copyDiff(ti, tj);
    stats.rows.push({ dt: Math.round((_copyTime(msgs[j]) - _copyTime(msgs[i])) / 1000), dm: j - i,
      sa: ti ? ti.size : 0, sb: tj ? tj.size : 0, d, match: match || 'no' });
    if (match) {
      const same = ti.size === tj.size && await _copyIdentical(msgs[i].attachment, msgs[j].attachment);
      for (const x of [i, j]) if (!parent.has(x)) parent.set(x, x);
      const a = root(i), b = root(j), r = Math.min(a, b);
      parent.set(a, r); parent.set(b, r);
      if ((weak.has(a) || weak.has(b)) || (match !== 'sure' && !same)) weak.add(r);
      if (notSame.has(a) || notSame.has(b) || !same) notSame.add(r);
    }
  }
  if (gen !== state.loadGen) return null;
  stats.ms = Math.round(performance.now() - t0);
  _copyStats = { gen, ...stats };
  const groups = new Map();
  for (const x of parent.keys()) { const r = root(x); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(x); }
  const out = [];
  for (const [r, members] of groups) {
    members.sort((a, b) => a - b);
    // The sharpest copy stays: the largest file, the earlier one on a tie.
    let keep = members[0];
    for (const x of members) if (_copyThumbs.get(msgs[x].attachment.toLowerCase()).size > _copyThumbs.get(msgs[keep].attachment.toLowerCase()).size) keep = x;
    for (const x of members) if (x !== keep && _copyBare(msgs[x])) out.push({ keep, copy: x, sure: !weak.has(r), same: !notSame.has(r) });
  }
  return out.sort((a, b) => a.copy - b.copy);
}

function hidePhotoCopies(list) {
  if (!list.length) return Promise.resolve();
  return changeCorrections(c => {
    for (const { keep, copy, sure, same } of list) {
      const fp = fpOf(copy);
      const r = c.msgs[fp] || (c.msgs[fp] = { at: Date.now(), snippet: _snippet(state.messages[copy]) });
      r.copy = 'hidden'; r.at = Date.now();
      // Remembered so the reader can see which photo stayed, and why.
      r.keep = fpOf(keep); r.why = same ? 'same' : sure ? 'sure' : 'maybe';
    }
  }, t(list.length === 1 ? 'copies.hiddenOne' : 'copies.hidden', { n: list.length.toLocaleString() }),
  { label: t('copies.seeThem'), run: openHiddenCopies });
}
function setCopyHidden(idx, hide) {
  const fp = fpOf(idx);
  return changeCorrections(c => {
    const r = c.msgs[fp] || (c.msgs[fp] = { at: Date.now(), snippet: _snippet(state.messages[idx]) });
    if (hide) { r.copy = 'hidden'; r.why = 'manual'; } else { delete r.copy; delete r.keep; delete r.why; }
    r.at = Date.now();
    _pruneMsgRecord(c, fp);
  });
}
/* My corrections, scrolled to the list of hidden copies. */
function openHiddenCopies() {
  openCorrModal();
  requestAnimationFrame(() => { const s = $('corr-copies-hidden') || $('corr-copies'); if (s) s.scrollIntoView({ block: 'start' }); });
}
function hiddenCopyCount() {
  let n = 0;
  for (const m of state.messages) if (m.hiddenCopy) n++;
  return n;
}

/* Once per chat, after it is on screen: look in the background, then ask. */
let _copyFound = null, _copyFoundGen = -1;   // last finding: [{keep, copy, sure}], and for which chat
let _copyScanGen = -1;                       // a scan is running (or ran) for this chat
let _copyProgress = null;                    // { gen, pct } while the background search runs
async function scanPhotoCopiesOnce() {
  const meta = state.chatMeta, gen = state.loadGen;
  if (!meta || meta.copyScan || _copyScanGen === gen || !state.messages.some(_copyCandidate)) return;
  _copyScanGen = gen;
  const list = await findPhotoCopies((d, n) => _copyShowProgress(gen, Math.round(100 * d / Math.max(1, n))));
  _copyShowProgress(gen, null);
  if (!list || gen !== state.loadGen || state.chatMeta !== meta) return;
  _copyFound = list; _copyFoundGen = gen;
  meta.copyScan = { at: Date.now(), n: list.length };
  // Add only our mark to what is stored NOW, in one transaction: the scan
  // can take a while, and writing back any earlier read would undo what was
  // saved meanwhile (a backup import, a new name or photo).
  await dbUpdate(meta.chatId, stored => { stored.copyScan = meta.copyScan; });   // false: asked again next time
  if (list.length) showCopyNote(list);
}
/* While the background search runs, a quiet line says so (it floats, so the
   chat doesn't move) — and Memories → Collections shows the same. */
function _copyShowProgress(gen, pct) {
  _copyProgress = pct === null || gen !== state.loadGen ? null : { gen, pct };
  let el = document.getElementById('copy-progress');
  if (!_copyProgress) { if (el) el.remove(); }
  else {
    if (!el) {
      el = _corrEl('div', 'copy-progress');
      el.id = 'copy-progress';
      el.setAttribute('role', 'status');
      mainStage.appendChild(el);
    }
    el.textContent = t('copies.scanning', { pct });
  }
  const col = document.getElementById('mem-copy-status');
  if (col && _copyProgress) col.textContent = t('copies.scanning', { pct });
}
/* A note floating over the bottom of the chat — it takes no room, so the
   messages being read don't move when it appears, however late the scan
   finishes. It lives in #main-stage, which a new chat clears. */
function showCopyNote(list) {
  const old = document.getElementById('copy-note');
  if (old) old.remove();
  if (!list.length) return;
  const sure = list.filter(p => p.sure);
  const gen = state.loadGen;
  const note = _corrEl('div', 'media-note copy-note');
  note.id = 'copy-note';
  note.setAttribute('role', 'group');
  note.setAttribute('aria-label', t('copies.section'));
  const n = sure.length || list.length;
  const key = sure.length ? (n === 1 ? 'copies.foundOne' : 'copies.found') : (n === 1 ? 'copies.maybeOne' : 'copies.maybe');
  // Both numbers, said plainly: what "Show each once" will hide, and what
  // only looks alike (left for the reader to check).
  const alike = sure.length ? list.length - sure.length : 0;
  note.appendChild(_corrEl('span', 'who-q', t(key, { n: n.toLocaleString() }) + (alike ? ' ' + t('copies.plusAlike', { m: alike.toLocaleString() }) : '')));
  const btn = (k, run) => {
    const b = _corrEl('button', 'pm-btn', t(k));
    b.type = 'button';
    b.addEventListener('click', () => { note.remove(); if (state.loadGen === gen) run(); });
    note.appendChild(b);
  };
  if (sure.length) btn('copies.showOnce', () => hidePhotoCopies(sure));
  btn('copies.review', () => { openCorrModal(); requestAnimationFrame(() => { const s = $('corr-copies'); if (s) s.scrollIntoView({ block: 'start' }); }); });
  btn('copies.notNow', () => {});
  mainStage.appendChild(note);
}

/* A pair's two pictures, loaded only when they scroll into view and never
   kept: the blob URL is let go once the picture is on screen. */
let _copyPairObserver = null;
function _copyPairImg(name) {
  const img = _corrEl('img', 'copy-thumb');
  img.alt = '';
  img.dataset.copyName = name;
  if (!_copyPairObserver) {
    _copyPairObserver = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target;
        _copyPairObserver.unobserve(el);
        const gen = state.loadGen;
        getMediaBlob(el.dataset.copyName, { keep: false }).then(b => {
          if (!b || gen !== state.loadGen || !el.isConnected) return;
          const u = URL.createObjectURL(b);
          el.addEventListener('load', () => URL.revokeObjectURL(u), { once: true });
          el.addEventListener('error', () => URL.revokeObjectURL(u), { once: true });
          el.src = u;
        });
      }
    }, { rootMargin: '200px' });
  }
  _copyPairObserver.observe(img);
  return img;
}

/* The "Photos the export contains twice" section of My corrections: what is
   hidden (undo all), and — after a search — every pair found, side by side,
   each with a tick (sure pairs ticked, look-alikes not), to hide only the
   ones that really are the same photo. */
function renderCopiesSection(inner) {
  const sec = _corrEl('div', 'corr-sec');
  sec.id = 'corr-copies';
  sec.appendChild(_corrEl('h4', null, t('copies.section')));
  sec.appendChild(_corrEl('div', 'corr-hint', t('copies.hint')));
  const hidden = hiddenCopyCount();
  const row = _corrEl('div', 'corr-row');
  if (hidden) {
    row.appendChild(_corrEl('span', null, t(hidden === 1 ? 'copies.hiddenNOne' : 'copies.hiddenN', { n: hidden.toLocaleString() })));
    const all = _corrEl('button', 'pm-btn', t('copies.showAll'));
    all.type = 'button';
    all.addEventListener('click', () => changeCorrections(c => {
      for (const [fp, r] of Object.entries(c.msgs)) if (r.copy) { delete r.copy; delete r.keep; delete r.why; _pruneMsgRecord(c, fp); }
    }).then(renderCorrModal));
    row.appendChild(all);
  }
  const find = _corrEl('button', 'pm-btn', t('copies.find'));
  find.type = 'button';
  find.addEventListener('click', async () => {
    find.disabled = true;
    const status = _corrEl('span', 'corr-hint', t('copies.looking', { pct: 0 }));
    row.appendChild(status);
    const gen = state.loadGen;
    const list = await findPhotoCopies((d, n) => { status.textContent = t('copies.looking', { pct: Math.round(100 * d / Math.max(1, n)) }); });
    status.remove();
    find.disabled = false;
    if (!list || gen !== state.loadGen) return;        // another chat opened meanwhile
    _copyFound = list; _copyFoundGen = gen;
    if ($('corr-modal').classList.contains('open')) renderCorrModal();
  });
  row.appendChild(find);
  if (_copyStats && _copyStats.gen === state.loadGen) {
    const rep = _corrEl('button', 'pm-btn', t('copies.report'));
    rep.type = 'button';
    rep.addEventListener('click', async () => showCorrToast(t(await copyToClipboard(copyReport()) ? 'copies.reportCopied' : 'corr.copyFailed')));
    row.appendChild(rep);
  }
  sec.appendChild(row);
  if (hidden) sec.appendChild(renderHiddenCopies());
  const last = _copyFoundGen === state.loadGen ? _copyFound : null;
  const found = (last || []).filter(p => state.messages[p.copy] && !state.messages[p.copy].hiddenCopy);
  if (last && !found.length) sec.appendChild(_corrEl('div', 'corr-hint', t('copies.noneFound')));
  if (found.length) {
    const grid = _corrEl('div', 'copy-pairs');
    const ticks = [];
    for (const p of found) {
      const item = _corrEl('label', 'copy-pair');
      const cb = _corrEl('input');
      cb.type = 'checkbox'; cb.checked = p.sure; cb.name = 'copy-pair';
      cb.setAttribute('aria-label', t('copies.pairLabel', { date: formatDate(state.messages[p.copy].date), time: formatTime(state.messages[p.copy].time) }));
      ticks.push([cb, p]);
      item.appendChild(cb);
      for (const k of [p.keep, p.copy]) item.appendChild(_copyPairImg(state.messages[k].attachment));
      item.appendChild(_corrEl('span', 'corr-hint', `${formatDate(state.messages[p.copy].date)} ${formatTime(state.messages[p.keep].time)} · ${formatTime(state.messages[p.copy].time)}` + (p.same ? ' · ' + t('copies.identical') : p.sure ? '' : ' · ' + t('copies.lookAlike'))));
      grid.appendChild(item);
    }
    sec.appendChild(grid);
    const go = _corrEl('button', 'pm-btn primary', t('copies.hideTicked'));
    go.type = 'button';
    go.addEventListener('click', () => hidePhotoCopies(ticks.filter(([cb]) => cb.checked).map(([, p]) => p)).then(renderCorrModal));
    sec.appendChild(go);
  }
  inner.appendChild(sec);
}

/* Every hidden copy, beside the photo that stayed: when, why it was taken
   for a copy, and "Show again" for that one. Rows are built 30 at a time
   and pictures load only when they scroll into view. O(N) to list + O(rows). */
let _copyHiddenShown = 30;
const COPY_WHY = { same: 'copies.why.same', sure: 'copies.why.sure', maybe: 'copies.why.maybe', manual: 'copies.why.manual' };
function renderHiddenCopies() {
  const box = _corrEl('div', 'copy-hidden');
  box.id = 'corr-copies-hidden';
  box.appendChild(_corrEl('div', 'corr-hint', t('copies.hiddenListHint')));
  const c = corrStore(false), msgs = state.messages;
  const idx = [];
  for (let i = 0; i < msgs.length; i++) if (msgs[i].hiddenCopy) idx.push(i);
  let byFp = null;
  const keptOf = i => {
    const r = c && c.msgs[fpOf(i)];
    if (r && r.keep) {
      if (!byFp) { byFp = new Map(); for (let k = 0; k < msgs.length; k++) { const f = fpOf(k); if (!byFp.has(f)) byFp.set(f, k); } }
      if (byFp.has(r.keep)) return byFp.get(r.keep);
    }
    // Older records don't name it: the nearest shown photo from the same person.
    for (let d = 1; d <= COPY_LOOKAHEAD; d++) for (const k of [i - d, i + d]) {
      const m = msgs[k];
      if (m && !m.hiddenCopy && isCopyablePhoto(m) && m.sender === msgs[i].sender) return k;
    }
    return -1;
  };
  const list = _corrEl('div', 'copy-pairs');
  for (const i of idx.slice(0, _copyHiddenShown)) {
    const r = c && c.msgs[fpOf(i)];
    const why = r && r.why ? r.why : 'manual';
    const k = keptOf(i);
    const item = _corrEl('div', 'copy-pair copy-pair-hidden');
    item.appendChild(k >= 0 ? _copyPairImg(msgs[k].attachment) : _corrEl('span', 'copy-thumb copy-thumb-none'));
    const gone = _copyPairImg(msgs[i].attachment);
    gone.classList.add('copy-thumb-hidden');
    item.appendChild(gone);
    item.appendChild(_corrEl('span', 'corr-hint', `${formatDate(msgs[i].date)} ${formatTime(msgs[i].time)} · ${t(COPY_WHY[why] || COPY_WHY.manual)}`));
    const back = _corrEl('button', 'pm-btn', t('copies.showAgain'));
    back.type = 'button';
    back.setAttribute('aria-label', t('copies.showAgainLabel', { date: formatDate(msgs[i].date), time: formatTime(msgs[i].time) }));
    back.addEventListener('click', () => setCopyHidden(i, false).then(renderCorrModal));
    item.appendChild(back);
    list.appendChild(item);
  }
  box.appendChild(list);
  if (idx.length > _copyHiddenShown) {
    const more = _corrEl('button', 'pm-btn', t('copies.showMore', { n: Math.min(30, idx.length - _copyHiddenShown).toLocaleString() }));
    more.type = 'button';
    more.addEventListener('click', () => { _copyHiddenShown += 30; renderCorrModal(); });
    box.appendChild(more);
  }
  return box;
}

/* Memories → Collections → Photos says the same, where the doubles show:
   still looking (live %), found and not yet answered, or hidden — each with
   its action. */
function copyCollectionsLine() {
  if (_copyProgress && _copyProgress.gen === state.loadGen)
    return `<div class="mem-copies" id="mem-copy-status" role="status">${_ME(t('copies.scanning', { pct: _copyProgress.pct }))}</div>`;
  const open = (_copyFoundGen === state.loadGen && _copyFound ? _copyFound : []).filter(p => state.messages[p.copy] && !state.messages[p.copy].hiddenCopy);
  const sure = open.filter(p => p.sure).length, hidden = hiddenCopyCount();
  let h = '';
  if (open.length) {
    h += `<span>${_ME(t('copies.colFound', { n: open.length.toLocaleString() }))}</span>`;
    if (sure) h += `<button type="button" class="mem-link" data-mem-copies="once">${_ME(t('copies.showOnce'))}</button>`;
    h += `<button type="button" class="mem-link" data-mem-copies="check">${_ME(t('copies.review'))}</button>`;
  }
  if (hidden) h += `<span>${_ME(t(hidden === 1 ? 'copies.hiddenNOne' : 'copies.hiddenN', { n: hidden.toLocaleString() }))}</span>` +
    `<button type="button" class="mem-link" data-mem-copies="see">${_ME(t('copies.seeThem'))}</button>`;
  return h ? `<div class="mem-copies" id="mem-copy-status">${h}</div>` : '';
}
function copyCollectionsAction(what) {
  if (what === 'once') {
    const sure = (_copyFoundGen === state.loadGen && _copyFound ? _copyFound : []).filter(p => p.sure && state.messages[p.copy] && !state.messages[p.copy].hiddenCopy);
    hidePhotoCopies(sure).then(() => { if ($('analytics').classList.contains('open')) refreshAnalyticsBody(); });
  } else openHiddenCopies();
}

/* Numbers only, to calibrate the rule on real exports without sharing them:
   per compared pair the seconds and messages apart, both file sizes, the
   shape difference and the two picture differences, and the verdict. No
   picture, file name, person or date. */
function copyReport() {
  const s = _copyStats;
  const meta = state.chatMeta || {};
  const head = [`photo copies · ${s.pairs} pairs compared · ${s.files} pictures · ${s.ms} ms · ${COPY_PARALLEL} at a time`,
    `rule: sure mean<${COPY_SURE.mean} & cell<${COPY_SURE.cell}; maybe mean<${COPY_MAYBE.mean} & cell<${COPY_MAYBE.cell}; shape ≤ 3 %`,
    `hidden now: ${hiddenCopyCount()} · asked before: ${meta.copyScan ? 'yes' : 'no'}`, ''];
  const kb = n => Math.round(n / 1024);
  const rows = s.rows.slice(0, 5000).map(r => r.d
    ? `${r.dt}s ${r.dm}msg ${kb(r.sa)}/${kb(r.sb)}KB shape ${(r.d.shape * 100).toFixed(1)}% mean ${r.d.mean.toFixed(1)} cell ${r.d.cell} → ${r.match}`
    : `${r.dt}s ${r.dm}msg (a picture could not be read) → no`);
  return head.concat(rows).join('\n');
}
