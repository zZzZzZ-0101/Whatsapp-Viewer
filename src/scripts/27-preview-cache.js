/* ============================================================
   CACHED PREVIEWS (Lai, 2026-10-15: "I'm willing for it to cache for some
   time to ensure a fast and stable experience later on … viewing thousands
   of photos"; chose "small previews, auto-forgotten").

   What is kept, per chat, in a database of its own (never in a backup, never
   mixed with names, bookmarks or corrections):
     - a small preview of each photo shown in a grid (gallery, Collections,
       albums, Memories) — JPEG, at most PREVIEW_W px wide, ~15–30 KB;
     - each photo's real width and height (so a reopened chat gives every
       photo its exact box before it loads: nothing moves under the reader);
     - the photo-copies search's fingerprint (16×16 + 32×32 grey, colour)
       (so it is instant later).
   Full photos (the chat, the full-screen viewer, downloads) still come from
   the export, at full quality.
   Forgotten by itself: a chat's previews go when it hasn't been opened for
   PREVIEW_TTL_DAYS; Settings → Your data shows the size and can forget them
   all at once (they are a copy the viewer made, not the reader's memories —
   rule 3 is about the export and what the reader saved).
   Key: chat id + file name + file size, so another export's file of the same
   name never gets this one's preview. Grid previews are made from one decode
   each, PREVIEW_PARALLEL at a time.
   ============================================================ */
const PREVIEW_DB = 'wa-viewer-previews-v1', PREVIEW_W = 320, PREVIEW_TTL_DAYS = 30, PREVIEW_PARALLEL = 3;
let _pvDb = null;
const _pvUrls = new Map();       // name (lower case) → object URL, this chat
let _pvGen = -1;
function _pvOpen() {
  if (_pvDb) return _pvDb;
  _pvDb = new Promise(resolve => {
    try {
      const req = indexedDB.open(PREVIEW_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        const pics = db.createObjectStore('pics', { keyPath: 'k' });
        pics.createIndex('chat', 'chat');
        db.createObjectStore('chats', { keyPath: 'chat' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch (_) { resolve(null); }
  });
  return _pvDb;
}
/* A file's size, once per chat: File.size of a file picked from a folder
   can ask the file system each time (2 s of a 20 s timeline drag at 123k,
   profiled 2026-11-25), and every photo's key needs it. O(1) after the first. */
const _pvSizes = new Map();
let _pvSizesGen = -1;
function _pvSize(name) {
  if (_pvSizesGen !== state.loadGen) { _pvSizes.clear(); _pvSizesGen = state.loadGen; }
  const n = name.toLowerCase();
  let s = _pvSizes.get(n);
  if (s === undefined) {
    const v = state.fileMap.get(n);
    s = !v ? -1 : v instanceof Blob ? v.size : (v.usize || 0);
    _pvSizes.set(n, s);
  }
  return s;
}
function _pvKey(name) { return `${state.chatId}\u0001${name.toLowerCase()}\u0001${_pvSize(name)}`; }
function _pvReset() {
  if (_pvGen === state.loadGen) return;
  for (const u of _pvUrls.values()) URL.revokeObjectURL(u);
  _pvUrls.clear();
  _pvGen = state.loadGen;
}
/* Read one record (or null). */
async function _pvGet(name) {
  const db = await _pvOpen();
  if (!db || !state.chatId) return null;
  return new Promise(resolve => {
    try {
      const req = db.transaction('pics', 'readonly').objectStore('pics').get(_pvKey(name));
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch (_) { resolve(null); }
  });
}
/* Add fields to one record, in one transaction (read + write together). */
async function _pvMerge(name, fields) {
  const db = await _pvOpen();
  if (!db || !state.chatId || _pvSize(name) < 0) return;
  const k = _pvKey(name), chat = state.chatId, n = name.toLowerCase();
  await new Promise(resolve => {
    try {
      const tx = db.transaction('pics', 'readwrite'), st = tx.objectStore('pics');
      const req = st.get(k);
      req.onsuccess = () => st.put({ ...(req.result || { k, chat, n }), ...fields });
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch (_) { resolve(); }
  });
}

/* ---- previews for grids ---- */
let _pvRunning = 0;
const _pvQueue = [];
function _pvSlot(job) {
  return new Promise(resolve => {
    const run = async () => {
      _pvRunning++;
      try { resolve(await job()); } catch (_) { resolve(null); }
      _pvRunning--;
      const next = _pvQueue.shift();
      if (next) next();
    };
    if (_pvRunning < PREVIEW_PARALLEL) run(); else _pvQueue.push(run);
  });
}
/* A small picture for a grid tile: the cached preview, or one made now from
   the export (and kept), or — if it can't be made (a format the browser
   can't draw) — the full photo as before. Stickers keep their full file
   (their transparency). → object URL or null. */
async function getPreviewUrl(name) {
  if (!name || !hasMedia(name)) return null;
  _pvReset();
  const key = name.toLowerCase();
  if (_pvUrls.has(key)) return _pvUrls.get(key);
  if (!isImageExt(name) || /STICKER|\.webp$/i.test(name)) return getMediaUrlAsync(name);
  const gen = state.loadGen;
  const rec = await _pvGet(name);
  let blob = rec && rec.blob;
  if (rec && rec.w) _rememberShape(name, rec.w, rec.h);
  if (!blob) blob = await _pvSlot(() => _pvMake(name));
  if (gen !== state.loadGen) return null;
  if (!blob) return getMediaUrlAsync(name);
  if (_pvUrls.has(key)) return _pvUrls.get(key);
  const url = URL.createObjectURL(blob);
  _pvUrls.set(key, url);
  return url;
}
async function _pvMake(name) {
  const src = await getMediaBlob(name, { keep: false });
  if (!src) return null;
  let bmp;
  try { bmp = await createImageBitmap(src); } catch (_) { return null; }
  const w = bmp.width, h = bmp.height;
  const pw = Math.min(PREVIEW_W, w), ph = Math.max(1, Math.round(h * pw / w));
  const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(pw, ph) : Object.assign(document.createElement('canvas'), { width: pw, height: ph });
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, pw, ph);
  if (bmp.close) bmp.close();
  const blob = c.convertToBlob ? await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
    : await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8));
  if (!blob) return null;
  _rememberShape(name, w, h);
  await _pvMerge(name, { blob, w, h, at: Date.now() });
  return blob;
}

/* ---- the photo-copies fingerprint ---- */
/* A fingerprint kept from an earlier search. One from before the colour
   cells (2026-11-27) or the finer 32×32 grid (2026-12-04) is not used: the
   picture is read once more, and the fuller one replaces it. */
async function cachedCopyThumb(name) {
  const rec = await _pvGet(name);
  return rec && rec.g && rec.c && rec.f && rec.f.length === COPY_FINE * COPY_FINE ? { g: rec.g, c: rec.c, f: rec.f, ar: rec.ar, size: rec.size, w: rec.cw || 0, h: rec.ch || 0 } : null;
}
function storeCopyThumb(name, th) {
  if (th) _pvMerge(name, { g: th.g, c: th.c, f: th.f, ar: th.ar, size: th.size, cw: th.w, ch: th.h });
}

/* ---- voice-note waveform peaks cache (32 Uint8 peaks + duration) ---- */
async function cachedWaveform(name) {
  const rec = await _pvGet(name);
  return rec && rec.wf ? { wf: rec.wf, dur: rec.dur || 0 } : null;
}
function storeWaveform(name, wf, dur) {
  if (wf && wf.length) _pvMerge(name, { wf: Array.from(wf), dur: dur || 0, at: Date.now() });
}

/* ---- photo shapes: remembered as the chat shows them, read on open ---- */
const _pvShapesPending = new Map();
let _pvShapesTimer = 0;
function rememberShapeForLater(name, w, h) {
  if (!state.chatId || !(w > 0 && h > 0)) return;
  _pvShapesPending.set(name, [w, h]);
  if (!_pvShapesTimer) _pvShapesTimer = setTimeout(_pvFlushShapes, 2000);
}
async function _pvFlushShapes() {
  _pvShapesTimer = 0;
  const batch = [..._pvShapesPending];
  _pvShapesPending.clear();
  for (const [name, [w, h]] of batch) await _pvMerge(name, { w, h });
}
/* On opening a chat: mark it used now, and give every photo already known
   its real shape before the chat is drawn. O(records of this chat). */
async function previewsOpenChat() {
  _pvReset();
  const db = await _pvOpen();
  if (!db || !state.chatId) return;
  const chat = state.chatId;
  await new Promise(resolve => {
    try {
      const tx = db.transaction(['pics', 'chats'], 'readwrite');
      tx.objectStore('chats').put({ chat, used: Date.now() });
      const req = tx.objectStore('pics').index('chat').openCursor(IDBKeyRange.only(chat));
      req.onsuccess = () => {
        const c = req.result;
        if (!c) return;
        const r = c.value;
        if (r.w && r.h && r.n) _mediaShape.set(r.n, { w: r.w, h: r.h });
        c.continue();
      };
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch (_) { resolve(); }
  });
}
/* Forget the previews of chats not opened for PREVIEW_TTL_DAYS (or all of
   them). → number of pictures forgotten. */
async function forgetPreviews(all) {
  const db = await _pvOpen();
  if (!db) return 0;
  const cutoff = Date.now() - PREVIEW_TTL_DAYS * 86400000;
  let n = 0;
  await new Promise(resolve => {
    try {
      const tx = db.transaction(['pics', 'chats'], 'readwrite');
      const chats = tx.objectStore('chats'), pics = tx.objectStore('pics');
      const used = new Map();
      chats.openCursor().onsuccess = e => {
        const c = e.target.result;
        if (c) { used.set(c.value.chat, c.value.used); c.continue(); return; }
        pics.openCursor().onsuccess = ev => {
          const p = ev.target.result;
          if (!p) return;
          const u = used.get(p.value.chat);
          if (all || !(u >= cutoff)) { p.delete(); n++; }
          p.continue();
        };
        for (const [chat, u] of used) if (all || !(u >= cutoff)) chats.delete(chat);
      };
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch (_) { resolve(); }
  });
  if (all) _pvReset();
  return n;
}
/* What is kept, for Settings: pictures, bytes, chats. O(records). */
async function previewStats() {
  const db = await _pvOpen();
  const out = { pics: 0, bytes: 0, chats: 0 };
  if (!db) return out;
  await new Promise(resolve => {
    try {
      const tx = db.transaction(['pics', 'chats'], 'readonly');
      tx.objectStore('chats').count().onsuccess = e => { out.chats = e.target.result; };
      tx.objectStore('pics').openCursor().onsuccess = e => {
        const c = e.target.result;
        if (!c) return;
        if (c.value.blob) { out.pics++; out.bytes += c.value.blob.size; }
        c.continue();
      };
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch (_) { resolve(); }
  });
  return out;
}
async function refreshPreviewLine() {
  const el = $('preview-line');
  if (!el) return;
  const s = await previewStats();
  el.textContent = s.pics
    ? t(s.chats === 1 ? 'cache.lineOne' : 'cache.line', { mb: (s.bytes / 1048576).toFixed(1), n: s.pics.toLocaleString(), chats: s.chats.toLocaleString(), days: PREVIEW_TTL_DAYS })
    : t('cache.none', { days: PREVIEW_TTL_DAYS });
  $('preview-forget').hidden = !s.pics;
}
$('preview-forget').addEventListener('click', async () => {
  const n = await forgetPreviews(true);
  await refreshPreviewLine();
  showCorrToast(t('cache.forgotten', { n: n.toLocaleString() }));
});
// Once per page load, when idle: forget chats not opened for a while.
(typeof requestIdleCallback === 'function' ? requestIdleCallback : f => setTimeout(f, 3000))(() => forgetPreviews(false));
