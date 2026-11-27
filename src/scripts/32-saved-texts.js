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
function _txOpen() {
  if (_txDb) return _txDb;
  _txDb = new Promise(resolve => {
    try {
      const req = indexedDB.open(TEXT_DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('texts', { keyPath: 'chatId' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch (_) { resolve(null); }
  });
  return _txDb;
}
function _txRun(mode, fn) {
  return _txOpen().then(db => new Promise(resolve => {
    if (!db) { resolve(null); return; }
    try {
      const tx = db.transaction('texts', mode);
      let out = null;
      fn(tx.objectStore('texts'), v => { out = v; });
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
  pick.addEventListener('click', () => (IS_IOS ? $('in-zip') : $('in-folder')).click());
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
