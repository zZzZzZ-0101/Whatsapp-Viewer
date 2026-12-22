/* ---------- State ---------- */
const state = {
  messages: [],          // parsed messages
  fileMap: new Map(),    // filename(lowercase) -> File/Blob
  urlCache: new Map(),   // filename(lowercase) -> object URL
  myName: '',
  theirName: '',
  senders: [],
  imageList: [],         // {filename, msgIndex} for lightbox
  observer: null,
  // Search & navigation. The trigram inverted index replaces the older
  // per-message lowercase haystack: for each 3-char window in the chat
  // we record the set of message indices that contain it. At query time
  // we pick the rarest trigram from the query string (smallest posting
  // list), iterate only those candidates, and verify against the full
  // query. On a 100k-message chat this typically reduces the candidate
  // set from 100,000 to a few hundred — a 100-1000× speedup. Queries of
  // length 1-2 chars (no trigram available) fall back to a linear scan.
  messageEls: [],        // DOM element per message index (sparse if lazy)
  dateFieldOrder: 'dmy',  // 'dmy' | 'mdy' | 'ymd' — inferDateOrder() per chat
  saidCount: 0,           // messages people said (excludes events/system)
  business: null,         // { name } when the chat is with a business account
  inferredDateOrder: 'dmy', // what inferDateOrder() decided before any correction
  fps: null,              // Float64Array — message fingerprints (corrections)
  corrTouched: [],        // indices whose originals are saved in m._orig
  derivedGen: 0,          // bumps when corrections rebuild the derived model
  corrKey: '',            // which corrections the messages carry now (_corrKey), set by applyCorrections()
  trigramIndex: null,    // { ids, off, post } — CSR trigram index (buildSearchIndex), null until built
  _indexWorkerUsed: false, // true when the inline Blob Worker built trigramIndex/wordFreq off-thread
  dateIndex: new Map(),  // dateStr -> first message index with that date
  dateOrder: [],         // sorted [{date, idx, ts}] for nearest-date lookup
  matches: [],           // indices of messages matching current query
  currentMatch: -1,
  highlightedMsgs: new Set(),
  chatArea: null,        // ref to the chat container for scrolling
  // Lazy windowed rendering: we keep at most ~MAX_RENDERED messages in the
  // DOM at any time. The window slides as the user scrolls; trimmed
  // messages can be re-rendered on demand. This bounds memory + layout
  // cost regardless of the chat's total length.
  renderStartIdx: 0,     // lowest message index currently in the DOM
  renderEndIdx: 0,       // exclusive end (one past the last rendered)
  _inlineHighlightedIdx: null,
  // Profile & persistence
  chatId: null,          // deterministic id for this chat (senders + first date)
  chatLinkedFrom: null,  // this export's own id when it uses another export's saved data (L-26)
  chatMeta: null,        // persisted meta: { displayNames, avatars, myName, ... }
  // Image bundling: 3+ consecutive image-only messages from same sender on same date
  bundles: [],           // [{firstIdx, lastIdx, count}]
  bundleByMsgIdx: new Map(),  // msgIdx -> bundle index in state.bundles
  // Search results side panel
  searchPanelOpen: false,         // visible state
  searchPanelSort: 'oldest',      // 'oldest' | 'newest' | 'relevant' | 'longest' | 'shortest'
  searchPanelFilterSender: 'all', // 'all' or sender name
  searchPanelFilterType: 'all',   // 'all' | 'text' | 'photo' | 'video' | 'audio' | 'link'
  searchPanelFilterFrom: '',      // 'YYYY-MM-DD' or ''
  searchPanelFilterTo: '',        // 'YYYY-MM-DD' or ''
  searchParsed: null,             // parsed Search 2.0 query AST
  searchPanelRendered: 0,         // count of result rows currently in DOM
  searchPanelMatchesView: [],     // sorted copy of state.matches used by the panel
  // Reply thread index & multi-message selection (P2 #9)
  repliesByIdx: new Map(),        // parent msgIdx -> [reply msgIdx...]
  msgSelectMode: false,
  selectedMsgs: new Set(),
  lastSelectedMsgIdx: -1,
  // Autocomplete: prefix index built from message text
  wordFreq: null,                 // Map<token, count>
  wordList: null,                 // tokens sorted by frequency desc
  // Analytics: Rewind picks. Cached so that closing and reopening the
  // Analytics panel shows the SAME set of memories — the Shuffle button
  // is the user's explicit "give me a different set" affordance.
  // Cleared by Shuffle, by chat reset, and when stale (the cached msg
  // references no longer match state.messages[idx]).
  rewindCache: null,
  // Monotonic counter bumped every time a fresh chat replaces the
  // currently-loaded one (resetState). Long-running async tasks
  // (buildWordIndex, etc.) snapshot this at start and compare each
  // time they yield — a mismatch means a new chat has loaded and the
  // task should bail out before writing into state with stale data.
  // The previous guard compared `state.messages.length` against a
  // snapshot, which silently false-passed when two consecutive chats
  // happened to have the exact same message count.
  loadGen: 0,
  // ---- Timeline scrubber model (time-anchored) ----
  // A single coordinate space shared by BOTH directions of the scrubber:
  //   drag → time → message index, and   scroll → message index → time.
  // `times` is a strictly-increasing Float64Array of one synthetic
  // timestamp per message (calendar-day dominant, with an intra-day spread
  // so the thumb still moves while scrolling through a single busy day).
  // tMin/tMax/span are the endpoints. Built once by buildScrubModel().
  scrub: { times: null, tMin: 0, tMax: 0, span: 0 },
};

/* ============================================================
   PERSISTENCE LAYER (IndexedDB)
   Stores per-chat metadata so that display names, profile photos,
   and "me" assignment survive page reloads. Chat files themselves
   are not stored (too large) — only ~tens of KB per chat.
   ============================================================ */

const DB_NAME = 'wa-viewer-v1';
const DB_STORE = 'chats';
let _dbPromise = null;

function getDB() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = e => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE, { keyPath: 'chatId' });
      }
    };
    req.onsuccess = e => {
      const db = e.target.result;
      // A newer version of this file opened in another tab: let it upgrade
      // (the next save here opens the database again).
      db.onversionchange = () => { db.close(); _dbPromise = null; };
      resolve(db);
    };
    req.onerror = e => reject(e.target.error);
    req.onblocked = () => console.warn('[db] another tab with an older version holds the database open');
  });
  return _dbPromise;
}

async function dbGet(chatId) {
  try {
    const db = await getDB();
    return await new Promise((resolve, reject) => {
      const req = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).get(chatId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch (e) { return null; }
}
/* Returns true when saved, false when the browser refused (quota, private
   mode…) — callers that tell the user "saved" check it. The open chat's
   bookmarks are stored by message fingerprint (see bookmarksFromStore). */
/* Ask the browser, once, to keep what is saved here (bookmarks, notes,
   names, photos, corrections) instead of clearing it first when the device
   runs low on space — "best-effort" storage can be evicted silently.
   Chrome decides by itself (no prompt), Firefox may ask. Local only; a
   refusal changes nothing. Called on the first save of each page load. */
let _persistAsked = false;
function askToKeepStorage() {
  if (_persistAsked) return;
  _persistAsked = true;
  try {
    const s = navigator.storage;
    if (s && s.persist && s.persisted) s.persisted().then(p => p || s.persist()).catch(() => {});
  } catch (_) { /* no Storage API: nothing to ask */ }
}
async function dbPut(meta) {
  askToKeepStorage();
  if (meta && meta === state.chatMeta && typeof riverBookmarksChanged === 'function') riverBookmarksChanged();   // ★ in the river (33)
  try {
    const rec = meta === state.chatMeta && meta && meta.bookmarks ? { ...meta, bookmarks: bookmarksToStore(meta.bookmarks) } : meta;
    const db = await getDB();
    // Done when the transaction commits, not when the request succeeds: a
    // full disk refuses the write at commit (QuotaExceededError aborts the
    // transaction after the request's success), and a bookmark then looked
    // saved until a reload (final review 2026-11-27, test:review V1).
    await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('transaction aborted'));
    });
    if (meta && meta === state.chatMeta) _listAfterSave();
    return true;
  } catch (e) { console.warn('dbPut failed', e); return false; }
}

/* The chat list draws names, counts and ★ from the stored record, so a save of
   the open chat (who you are, a rename, a bookmark) redraws it once the saves
   settle — it kept the old name until a reload (test:library L11).
   O(chats) per burst of saves. */
let _listSaveTimer = 0;
function _listAfterSave() {
  clearTimeout(_listSaveTimer);
  _listSaveTimer = setTimeout(() => { if (typeof refreshRecentChats === 'function') refreshRecentChats(); }, 250);
}

/* Change one stored record in ONE transaction. A separate dbGet + dbPut can
   be split by another save — a backup import landing between them was
   undone by the photo-copies scan (smoke R-L11, 1 run in 2). IndexedDB runs
   readwrite transactions on a store one at a time, so nothing lands between
   this read and this write. `change(rec)` edits the record in place. */
async function dbUpdate(chatId, change) {
  try {
    const db = await getDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite'), store = tx.objectStore(DB_STORE);
      const req = store.get(chatId);
      req.onsuccess = () => { if (req.result) { change(req.result); store.put(req.result); } };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (e) { console.warn('dbUpdate failed', e); return false; }
}

/* ---- Bookmarks by fingerprint (L-25) ----
   In memory the code keeps chatMeta.bookmarks keyed by the message's index
   in the list on screen (every bookmark feature reads it that way). On disk
   they are keyed "f<fingerprint>", so they follow their message into a
   combined chat, a newer export, or back. Index keys from older versions are
   migrated on load (in a combined chat they are the earliest export's
   indices). Bookmarks on messages this export doesn't contain are kept aside
   and written back unchanged — never dropped. O(N) per load, O(B) per save. */
let _bmOrphans = {};
function bookmarksFromStore(raw) {
  _bmOrphans = {};
  if (!raw || !state.fps) return raw;
  const view = {};
  let byFp = null, byOrig = null;
  for (const [k, b] of Object.entries(raw)) {
    let i = -1;
    if (k[0] === 'f') {
      if (!byFp) { byFp = new Map(); for (let j = 0; j < state.fps.length; j++) if (!byFp.has(state.fps[j])) byFp.set(state.fps[j], j); }
      const j = byFp.get(parseInt(k.slice(1), 36));
      if (j != null) i = j;
    } else if (/^\d+$/.test(k)) {
      const n = parseInt(k, 10);
      if (state.combineReport) {
        if (!byOrig) { byOrig = new Map(); state.messages.forEach((m, j) => { if (m._src === 0 && m._oi != null) byOrig.set(m._oi, j); }); }
        if (byOrig.has(n)) i = byOrig.get(n);
      } else if (n < state.messages.length) i = n;
    }
    if (i >= 0) view[i] = b; else _bmOrphans[k] = b;
  }
  return view;
}
function bookmarksToStore(view) {
  if (!state.fps) return view;
  const out = { ..._bmOrphans };
  for (const [k, b] of Object.entries(view)) {
    const i = parseInt(k, 10);
    if (i >= 0 && i < state.fps.length) out['f' + state.fps[i].toString(36)] = b;
  }
  return out;
}
async function dbGetAll() {
  try {
    const db = await getDB();
    return await new Promise((resolve, reject) => {
      const req = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch (e) { return []; }
}

/* Deterministic chat ID based on sender set + first message date. */
function computeChatId(senders, firstDate) {
  const s = [...senders].sort().join('||');
  return `${s}@@${firstDate || ''}`;
}

