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
   kept chat can reopen WITH its photos — see the end of this file. */
function _txOpen() {
  if (_txDb) return _txDb;
  _txDb = new Promise(resolve => {
    try {
      const req = indexedDB.open(TEXT_DB, 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('texts')) db.createObjectStore('texts', { keyPath: 'chatId' });
        if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles', { keyPath: 'chatId' });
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
  const rec = { chatId, parts, bytes: parts.reduce((n, p) => n + p.blob.size, 0), savedAt: Date.now() };
  const stored = await _txRun('readwrite', (st, done) => { st.put(rec); done(true); });   // null when refused (a full disk)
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
  const srcs = rec.parts.map(p => ({ text: p.blob, textName: p.name, media: new Map(), stored: true }));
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
