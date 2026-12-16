/* ============================================================
   CHAT TEXT KEPT ON THIS DEVICE (Lai, 2026-11-25: option E, "聊天文字留在设备上")

   So that a chat in the list opens with one click, the chat's text — the
   export's .txt, byte for byte, never its photos or videos — is kept in a
   database of its own on this device. Like the cached previews (27) it is a
   copy the viewer made, not the export and not what the reader saved: it is
   never in a backup, nothing is ever sent anywhere, and a chat's copy goes
   when the reader removes that chat from the list (✕). Settings → Your data
   shows what is kept and can stop keeping new chats.

   Record (key: the chat id the list shows — after an L-26 link, the chat it
   was linked to, so the list always opens the newest export of that chat):
     { chatId, parts: [{ name, blob }], bytes, savedAt }
   One part for one export; several for a combined chat (16), reopened by
   the same combine. Cost: one put per opened chat (the blob is stored as
   is, no copy in JS memory); one get per open from the list.
   ============================================================ */
const TEXT_DB = 'wa-viewer-texts-v1';
let _txDb = null;
/* Version 2 (2026-11-27) adds `handles`: where the export is on this
   computer (a folder or .zip the browser lets the viewer read again), so a
   kept chat can reopen WITH its photos — see the end of this file.
   Version 3 (2026-12-12) adds `counts`: how many messages of a kept chat
   hold each of its words and phrases (MemCore's sketch, ≤ 18,000 keys), so
   Our words can tell this chat's own phrases from the reader's everyday
   ones by comparing with their other chats (45, R4). Goes with the text. */
function _txOpen() {
  if (_txDb) return _txDb;
  _txDb = new Promise(resolve => {
    try {
      const req = indexedDB.open(TEXT_DB, 3);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('texts')) db.createObjectStore('texts', { keyPath: 'chatId' });
        if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles', { keyPath: 'chatId' });
        if (!db.objectStoreNames.contains('counts')) db.createObjectStore('counts', { keyPath: 'chatId' });
      };
      req.onsuccess = () => { const db = req.result; db.onversionchange = () => { db.close(); _txDb = null; }; resolve(db); };
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch (_) { resolve(null); }
  });
  return _txDb;
}
function _txRun(mode, fn, store = 'texts') {
  return _txOpen().then(db => new Promise(resolve => {
    if (!db) { resolve(null); return; }
    try {
      const tx = db.transaction(store, mode);
      let out = null;
      fn(tx.objectStore(store), v => { out = v; });
      tx.oncomplete = () => resolve(out);
      tx.onerror = tx.onabort = () => resolve(null);
    } catch (_) { resolve(null); }
  }));
}
async function getChatText(chatId) {
  if (!chatId) return null;
  return _txRun('readonly', (st, done) => { st.get(chatId).onsuccess = e => done(e.target.result || null); });
}
async function forgetChatText(chatId) {
  if (!chatId) return;
  await _txRun('readwrite', st => st.delete(chatId));
  await _txRun('readwrite', st => st.delete(chatId), 'handles');   // where it was goes too
  await _txRun('readwrite', st => st.delete(chatId), 'counts');    // and its word counts (R4)
}

/* ---- A kept chat's word counts (MemCore R4) ----
   Record: { chatId, people, M, keys: [string], df: Int32Array, savedAt }.
   `people` is the chat's senders, lower-cased and sorted: two exports of the
   same conversation (same people) are never each other's background. */
async function keepChatCounts(rec) {
  if (!rec || !rec.chatId) return null;
  return _txRun('readwrite', (st, done) => { st.put(rec); done(true); }, 'counts');
}
/* The counts of the reader's OTHER chats: kept (their text is still in the
   list), not this chat, not the same people, at least `minM` messages.
   Counts whose chat is no longer kept and are older than a day (a refused
   text write, a chat forgotten before this version) are dropped here: they
   are the viewer's own derived copy, never the reader's data. O(records). */
async function otherChatCounts(chatId, people, minM = 300) {
  const kept = await keptChatIds();
  const all = await _txRun('readonly', (st, done) => { st.getAll().onsuccess = e => done(e.target.result || []); }, 'counts') || [];
  const out = [], stale = [], dayAgo = Date.now() - 86400000;
  for (const r of all) {
    if (!kept.has(r.chatId)) { if ((r.savedAt || 0) < dayAgo) stale.push(r.chatId); continue; }
    if (r.chatId === chatId || r.people === people || !(r.M >= minM)) continue;
    out.push(r);
  }
  if (stale.length) _txRun('readwrite', st => { for (const id of stale) st.delete(id); }, 'counts');
  return out;
}
/* Whether this chat's own counts are kept (its text kept, counts saved):
   what test:memcore M3h waits for before opening the next chat. */
async function _chatCountsKept(chatId) {
  if (!chatId) return false;
  const kept = await keptChatIds();
  if (!kept.has(chatId)) return false;
  const r = await _txRun('readonly', (st, done) => { st.getKey(chatId).onsuccess = e => done(e.target.result !== undefined); }, 'counts');
  return !!r;
}
/* All kept chat ids (for the list). O(records), keys only. */
async function keptChatIds() {
  const ids = await _txRun('readonly', (st, done) => { st.getAllKeys().onsuccess = e => done(e.target.result || []); });
  return new Set(ids || []);
}
async function savedTextStats() {
  const out = { chats: 0, bytes: 0 };
  await _txRun('readonly', st => {
    st.openCursor().onsuccess = e => {
      const c = e.target.result;
      if (!c) return;
      out.chats++; out.bytes += c.value.bytes || 0;
      c.continue();
    };
  });
  return out;
}

function _partBlob(p) {
  if (!p) return null;
  if (p.blob instanceof Blob) return p.blob;
  if (p.data) return new Blob([p.data], { type: p.type || 'text/plain' });
  return null;
}

/* The open chat's text(s), after it has been drawn. A chat opened from
   this copy is not written again (nothing changed). */
async function keepOpenChatText() {
  keepPendingHandle();          // where the export is (Chrome / Edge), if it came from a drop or a choice
  if (settings.keepChatText === false || !state.chatId || !state.messages.length) return;
  const srcs = currentSources();
  if (!srcs.length || srcs.some(s => s.stored)) return;
  // This chat, as it is now: another may open while the text is read.
  const chatId = state.chatId, gen = state.loadGen, linkedFrom = state.chatLinkedFrom;
  const parts = [];
  for (const s of srcs) {
    let blob = s.text;
    try { if (!(blob instanceof Blob)) blob = await zipEntryBlob(s.text); } catch (_) { return; }
    parts.push({ name: s.textName || '_chat.txt', blob });
  }
  if (state.loadGen !== gen) return;
  const bytes = parts.reduce((n, p) => n + p.blob.size, 0);
  const savedAt = Date.now();
  let stored = await _txRun('readwrite', (st, done) => { st.put({ chatId, parts, bytes, savedAt }); done(true); });   // null when refused
  // WebKit/Safari on file:// rejects Blob values inside IndexedDB, while
  // Uint8Array succeeds. Retry once with typed bytes (a true quota refusal
  // refuses this write too, preserving test:review V6).
  if (!stored && state.loadGen === gen) {
    try {
      const byteParts = [];
      for (const p of parts) {
        byteParts.push({ name: p.name, data: new Uint8Array(await p.blob.arrayBuffer()), type: p.blob.type || 'text/plain' });
      }
      if (state.loadGen !== gen) return;
      stored = await _txRun('readwrite', (st, done) => { st.put({ chatId, parts: byteParts, bytes, savedAt }); done(true); });
    } catch (_) { stored = null; }
  }
  // The linked export's own copy goes only once this one is really kept —
  // both used to be gone after a refused write (test:review V6).
  if (stored && linkedFrom) forgetChatText(linkedFrom);
  refreshRecentChats();
}

/* Open a chat from the list. → true when it opened from the kept text. */
async function openKeptChat(chatId) {
  // Where the export is, if the browser still lets the viewer read it
  // without asking: the whole export opens, photos and all.
  const h = await getExportHandle(chatId);
  if (h && await _handleAllowed(h.handle, false) && await openFromHandle(h.handle)) return true;
  const rec = await getChatText(chatId);
  if (!rec || !rec.parts || !rec.parts.length) return false;
  markLoadStart();
  const srcs = rec.parts.map(p => ({ text: _partBlob(p), textName: p.name, media: new Map(), stored: true })).filter(s => s.text);
  if (!srcs.length) return false;
  chatSources.list = srcs.length === 1 ? srcs : [];
  if (srcs.length === 1) await openChatSource(srcs[0]);
  else await openCombinedSources(srcs);
  return true;
}
/* Opened from the kept text: photos and videos are not on this device.
   Said once, with the way to see them (choose the export again — it is
   recognised as this chat, so nothing is lost). */
function showKeptTextNote() {
  const old = document.getElementById('kept-note');
  if (old) old.remove();
  if (!currentSources().some(s => s.stored) || !state.mediaCount) return;
  const note = document.createElement('div');
  note.id = 'kept-note';
  note.className = 'media-note';
  note.setAttribute('role', 'note');
  const txt = document.createElement('span');
  txt.textContent = t('kept.note', { n: state.mediaCount.toLocaleString() });
  const pick = document.createElement('button');
  pick.type = 'button';
  pick.className = 'pm-btn primary';
  pick.textContent = t('kept.pick');
  pick.addEventListener('click', () => chooseExportAgain());
  // The export's place is known: one click (the browser asks once).
  const chatId = state.chatId;
  getExportHandle(chatId).then(h => {
    if (!h || state.chatId !== chatId || !note.isConnected) return;
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'pm-btn primary';
    open.textContent = t('kept.openWithPhotos');
    open.addEventListener('click', async () => {
      if (await _handleAllowed(h.handle, true) && await openFromHandle(h.handle)) return;
      showCorrToast(t('kept.handleGone'));
    });
    pick.classList.remove('primary');
    note.insertBefore(open, pick);
  });
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.className = 'pm-btn';
  ok.textContent = t('mediaNote.ok');
  ok.addEventListener('click', () => note.remove());
  note.append(iconEl('info'), txt, pick, ok);
  mainStage.prepend(note);
}

async function refreshKeptLine() {
  const el = $('kept-line');
  if (!el) return;
  const s = await savedTextStats();
  el.textContent = settings.keepChatText === false
    ? t('kept.lineOff', { n: s.chats.toLocaleString() })
    : (s.chats ? t('kept.line', { n: s.chats.toLocaleString(), mb: (s.bytes / 1048576).toFixed(1) }) : t('kept.none'));
}

/* ---- Reopening a kept chat WITH its photos (2026-11-27, MARKET idea 2) ----
   Chrome and Edge on a computer can keep a handle to the export — the
   folder or .zip the reader dropped, or chose with "Choose the export" —
   and read it again later (File System Access; "Allow on every visit"
   makes the browser stop asking). Only a handle is kept, never a copy of
   the files; reading only, never writing; on this device only; removing
   the chat from the list (✕) forgets it. Other browsers: as before.
   Cost: one handle per chat; reopening reads the export as a drop would. */
let _pendingHandle = null;     // { p: Promise<handle|null>, at } from the last drop
function captureDropHandle(dt) {
  _pendingHandle = null;
  try {
    // One thing dropped (the export's folder or its .zip). Must be asked
    // during the drop event itself, before any await.
    if (!dt || !dt.items || dt.items.length !== 1 || typeof dt.items[0].getAsFileSystemHandle !== 'function') return;
    _pendingHandle = { p: dt.items[0].getAsFileSystemHandle().catch(() => null), at: Date.now() };
  } catch (_) { _pendingHandle = null; }
}
async function getExportHandle(chatId) {
  if (!chatId) return null;
  return _txRun('readonly', (st, done) => { st.get(chatId).onsuccess = e => done(e.target.result || null); }, 'handles');
}
async function saveExportHandle(chatId, handle) {
  if (!chatId || !handle || settings.keepChatText === false) return;
  await _txRun('readwrite', st => st.put({ chatId, handle, kind: handle.kind, savedAt: Date.now() }), 'handles');
}
/* The chat that opened from the last drop (or choice) keeps its handle.
   Called once the chat is on screen (keepOpenChatText). */
async function keepPendingHandle() {
  const ph = _pendingHandle;
  if (!ph || Date.now() - ph.at > 10 * 60 * 1000 || !state.chatId) return;
  _pendingHandle = null;
  const h = await ph.p;
  if (h) await saveExportHandle(state.chatId, h);
}
/* May the viewer read it? `ask` only from a click (the browser shows its
   own question then). */
async function _handleAllowed(handle, ask) {
  try {
    const opt = { mode: 'read' };
    if (await handle.queryPermission(opt) === 'granted') return true;
    return ask ? (await handle.requestPermission(opt)) === 'granted' : false;
  } catch (_) { return false; }
}
/* Read the export from its handle and open it as a drop would. A folder is
   walked (O(files)); a .zip is one file. → false when it is gone or moved. */
async function openFromHandle(handle) {
  try {
    const nodes = [];
    if (handle.kind === 'file') {
      const f = await handle.getFile();
      nodes.push({ path: f.name, ref: f });
    } else {
      const walk = async (dir, prefix) => {
        for await (const [name, h] of dir.entries()) {
          if (h.kind === 'file') nodes.push({ path: prefix + name, ref: await h.getFile() });
          else await walk(h, prefix + name + '/');
        }
      };
      await walk(handle, handle.name + '/');
    }
    if (!nodes.length) return false;
    _pendingHandle = { p: Promise.resolve(handle), at: Date.now() };    // still the same place
    await openExportNodes(nodes);
    return state.messages.length > 0;
  } catch (_) { return false; }
}
/* "Choose the export": the browser's folder picker where there is one (so
   its place is kept for next time), else the usual file input. */
async function chooseExportAgain() {
  if (typeof window.showDirectoryPicker === 'function' && !IS_IOS) {
    try {
      const dir = await window.showDirectoryPicker({ mode: 'read', id: 'wa-export' });
      if (await openFromHandle(dir)) return;
    } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  (IS_IOS ? $('in-zip') : $('in-folder')).click();
}

/* ---- Cross-chat search across kept exports (Search 2.0) ----
   Streams text blobs from `wa-viewer-texts-v1` (texts store), folds with
   `searchFold()` (case, accents, OpenCC T2S), yields every ~1500 lines so
   typing stays responsive, and returns up to `maxPerChat` hits per chat
   (capped at `maxTotal` overall). O(total stored lines) worst-case, bounded
   early once `maxTotal` hits are found. */
let _pendingCrossJump = null;
async function searchKeptChats(query, opts = {}) {
  const raw = String(query || '').trim();
  if (raw.length < 2) return [];
  if (typeof t2sReady !== 'undefined') { try { await t2sReady; } catch (_) {} }
  const qFold = typeof searchFold === 'function' ? searchFold(raw) : raw.toLowerCase();
  if (!qFold) return [];
  const maxTotal = opts.maxTotal || 30;
  const maxPerChat = opts.maxPerChat || 5;
  const signal = opts.signal;

  const metas = await dbGetAll();
  const metaById = new Map();
  for (const m of metas) metaById.set(m.chatId, m);

  const recs = await _txRun('readonly', (st, done) => {
    st.getAll().onsuccess = e => done(e.target.result || []);
  });
  if (!recs || !recs.length) return [];
  recs.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));

  const hits = [];
  const dateRe = /^[\u200E\u200F\[]*(\d{1,4}[-/.年]\d{1,2}[-/.月]\d{1,4}日?)/;
  let scanned = 0;

  for (const rec of recs) {
    if (signal && signal.aborted) return hits;
    const meta = metaById.get(rec.chatId);
    if (meta && (meta.hiddenFromRecents || meta.linkedTo)) continue;
    const chatName = meta ? recentChatName(meta) : ((rec.parts && rec.parts[0] && rec.parts[0].name) || rec.chatId);
    let perChat = 0;

    for (const part of (rec.parts || [])) {
      if (signal && signal.aborted) return hits;
      const blob = _partBlob(part);
      if (!blob || typeof blob.text !== 'function') continue;
      let txt = '';
      try { txt = await blob.text(); } catch (_) { continue; }
      const lines = txt.split(/\r\n|\r|\n/);
      for (let i = 0; i < lines.length; i++) {
        if ((++scanned & 0x5FF) === 0) {
          await yieldToUI();
          if (signal && signal.aborted) return hits;
        }
        const line = lines[i];
        if (!line || line.length < raw.length) continue;
        const lf = typeof searchFold === 'function' ? searchFold(line) : line.toLowerCase();
        if (lf.indexOf(qFold) < 0) continue;
        // Extract date prefix & message body after "sender: " if present
        const dm = dateRe.exec(line);
        const dateStr = dm ? dm[1] : '';
        let body = line;
        const sep = line.indexOf(': ', dm ? dm[0].length : 0);
        if (sep > 0 && sep < 140) body = line.slice(sep + 2);
        const bodyFold = typeof searchFold === 'function' ? searchFold(body) : body.toLowerCase();
        if (bodyFold.indexOf(qFold) < 0) continue;
        const snippetHtml = typeof buildResultSnippetHTML === 'function'
          ? buildResultSnippetHTML(body, [raw])
          : escapeHtml(truncateText(body, 120));
        hits.push({
          chatId: rec.chatId,
          chatName,
          date: dateStr,
          lineText: body,
          lineFold: bodyFold,
          query: raw,
          snippetHtml,
        });
        perChat++;
        if (perChat >= maxPerChat || hits.length >= maxTotal) break;
      }
      if (perChat >= maxPerChat || hits.length >= maxTotal) break;
    }
    if (hits.length >= maxTotal) break;
  }
  return hits;
}

async function openKeptChatAtHit(hit) {
  if (!hit || !hit.chatId) return;
  _pendingCrossJump = { chatId: hit.chatId, query: hit.query, lineFold: hit.lineFold };
  if (state.chatId === hit.chatId && state.messages.length) {
    _applyPendingCrossJump();
    return;
  }
  const ok = await openKeptChat(hit.chatId);
  if (ok) _applyPendingCrossJump();
}

function _applyPendingCrossJump() {
  const p = _pendingCrossJump;
  _pendingCrossJump = null;
  if (!p || !state.messages.length) return;
  const targetFold = p.lineFold || '';
  const targetShort = targetFold.slice(0, 60);
  const qFold = typeof searchFold === 'function' ? searchFold(p.query || '') : (p.query || '').toLowerCase();
  let best = -1, fallback = -1;
  for (let i = 0; i < state.messages.length; i++) {
    const m = state.messages[i];
    if (!m || !m.text) continue;
    const tf = typeof searchFold === 'function' ? searchFold(m.text) : m.text.toLowerCase();
    if (targetFold && tf === targetFold) { best = i; break; }
    if (best < 0 && targetShort && tf.includes(targetShort)) best = i;
    if (fallback < 0 && qFold && tf.includes(qFold)) fallback = i;
  }
  const hitIdx = best >= 0 ? best : fallback;
  if (hitIdx >= 0) {
    if ($('search-input')) $('search-input').value = p.query || '';
    navigateTo(hitIdx, { query: p.query || '', block: 'center' });
  }
}

