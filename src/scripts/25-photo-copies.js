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
   ============================================================ */
const COPY_WINDOW_S = 60, COPY_LOOKAHEAD = 6;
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
/* → 'sure' | 'maybe' | null */
function _copyMatch(a, b) {
  if (!a || !b || Math.abs(a.ar / b.ar - 1) > 0.03) return null;
  let sum = 0, cell = 0;
  for (let p = 0; p < 256; p++) { const d = Math.abs(a.g[p] - b.g[p]); sum += d; if (d > cell) cell = d; }
  const mean = sum / 256;
  if (mean < COPY_SURE.mean && cell < COPY_SURE.cell) return 'sure';
  if (mean < COPY_MAYBE.mean && cell < COPY_MAYBE.cell) return 'maybe';
  return null;
}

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
  // Union–find over the matches; per group: are all links sure / identical?
  const parent = new Map(), weak = new Set(), notSame = new Set();
  const root = x => { while (parent.has(x) && parent.get(x) !== x) x = parent.get(x); return x; };
  let done = 0, last = performance.now();
  for (const [i, j] of pairs) {
    if (gen !== state.loadGen) return null;
    const ti = await _copyThumb(msgs[i].attachment), tj = await _copyThumb(msgs[j].attachment);
    const match = _copyMatch(ti, tj);
    if (match) {
      const same = ti.size === tj.size && await _copyIdentical(msgs[i].attachment, msgs[j].attachment);
      for (const x of [i, j]) if (!parent.has(x)) parent.set(x, x);
      const a = root(i), b = root(j), r = Math.min(a, b);
      parent.set(a, r); parent.set(b, r);
      if ((weak.has(a) || weak.has(b)) || (match !== 'sure' && !same)) weak.add(r);
      if (notSame.has(a) || notSame.has(b) || !same) notSame.add(r);
    }
    done++;
    if (performance.now() - last > 120) { if (onProgress) onProgress(done, pairs.length); last = performance.now(); await new Promise(r => setTimeout(r, 0)); }
  }
  if (gen !== state.loadGen) return null;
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
    for (const { copy } of list) {
      const fp = fpOf(copy);
      const r = c.msgs[fp] || (c.msgs[fp] = { at: Date.now(), snippet: _snippet(state.messages[copy]) });
      r.copy = 'hidden'; r.at = Date.now();
    }
  }, t(list.length === 1 ? 'copies.hiddenOne' : 'copies.hidden', { n: list.length.toLocaleString() }));
}
function setCopyHidden(idx, hide) {
  const fp = fpOf(idx);
  return changeCorrections(c => {
    const r = c.msgs[fp] || (c.msgs[fp] = { at: Date.now(), snippet: _snippet(state.messages[idx]) });
    if (hide) r.copy = 'hidden'; else delete r.copy;
    r.at = Date.now();
    _pruneMsgRecord(c, fp);
  });
}
function hiddenCopyCount() {
  let n = 0;
  for (const m of state.messages) if (m.hiddenCopy) n++;
  return n;
}

/* Once per chat, after it is on screen: look in the background, then ask. */
let _copyFound = null, _copyFoundGen = -1;   // last finding: [{keep, copy, sure}], and for which chat
let _copyScanGen = -1;                       // a scan is running (or ran) for this chat
async function scanPhotoCopiesOnce() {
  const meta = state.chatMeta, gen = state.loadGen;
  if (!meta || meta.copyScan || _copyScanGen === gen || !state.messages.some(_copyCandidate)) return;
  _copyScanGen = gen;
  const list = await findPhotoCopies();
  if (!list || gen !== state.loadGen || state.chatMeta !== meta) return;
  _copyFound = list; _copyFoundGen = gen;
  meta.copyScan = { at: Date.now(), n: list.length };
  // Add only our mark to what is stored NOW: the scan can take a while, and
  // writing back the record it started with would undo anything saved
  // meanwhile (a backup import, a new name or photo).
  try {
    const stored = await dbGet(meta.chatId);
    if (stored) { stored.copyScan = meta.copyScan; await dbPut(stored); }
  } catch (_) { /* asked again next time */ }
  if (list.length) showCopyNote(list);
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
  note.appendChild(_corrEl('span', 'who-q', t(key, { n: n.toLocaleString() })));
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
      for (const [fp, r] of Object.entries(c.msgs)) if (r.copy) { delete r.copy; _pruneMsgRecord(c, fp); }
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
  sec.appendChild(row);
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
