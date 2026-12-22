/* ---------- Drop handling ---------- */
['dragover','dragenter'].forEach(ev =>
  dropZone.addEventListener(ev, e => { e.preventDefault(); dropZone.classList.add('dragover'); })
);
['dragleave','dragend'].forEach(ev =>
  dropZone.addEventListener(ev, () => dropZone.classList.remove('dragover'))
);
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', async e => {
  // Only handle drops outside any text input
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  e.preventDefault();
  captureDropHandle(e.dataTransfer);     // the export's place, for reopening with photos (32) — before any await
  dropZone.classList.remove('dragover');
  // No reset here: openChatSource resets once a chat has been found, so a
  // drop with no chat in it leaves the open chat as it is (test:review V4).
  await handleDataTransfer(e.dataTransfer);
});

/* Folder picker */
$('btn-folder').addEventListener('click', () => $('in-folder').click());
/* iPhone / iPad: Safari cannot pick a folder, so the start page leads with
   "Pick ZIP" there (2026-11-23 walk-through). An iPad says "Mac": touch tells. */
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
(function zipFirstOnIOS() {
  if (!IS_IOS) return;
  const folder = $('btn-folder'), zip = $('btn-zip');
  folder.classList.add('ghost');
  zip.classList.remove('ghost');
  zip.parentNode.insertBefore(zip, folder);
})();
/* Each picker lets go of what it was given once it is read (the files are
   in our own list by then). Since the pickers stay in the page (option E
   step 1), a folder picker kept holding thousands of files the whole time
   a chat was open, and Chromium then handled the timeline's mouse moves up
   to ~240 ms late (test:glitch G1, 2026-11-25). It also lets the same
   export be chosen again. */
$('in-folder').addEventListener('change', e => {
  const files = Array.from(e.target.files || []);
  e.target.value = '';
  if (!files.length) return;
  handleFileList(files);          // resets only once a chat is found (V4)
});

/* ZIP picker */
$('btn-zip').addEventListener('click', () => $('in-zip').click());
$('in-zip').addEventListener('change', e => {
  const files = Array.from(e.target.files || []);
  e.target.value = '';
  if (!files.length) return;
  openExportNodes(files.map(f => ({ path: f.name, ref: f })));   // resets only once a chat is found (V4)
});

/* Reset all state for loading a different chat. */
function resetState() {
  // Invalidate any in-flight background task (buildWordIndex, etc.) that
  // snapshotted the previous loadGen. They'll detect the bump on their
  // next yield and bail before writing into the new chat's state.
  state.loadGen = (state.loadGen | 0) + 1;
  state.corrKey = '';
  // Free media URLs
  for (const url of state.urlCache.values()) {
    try { URL.revokeObjectURL(url); } catch (_) { /* some browsers throw on already-detached blobs — safe to ignore */ }
  }
  if (state.observer) state.observer.disconnect();
  // Photos inflated from a .zip stay on its entries, and the entries stay in
  // the "Which chat?" list: let them go, or each chat viewed kept every photo
  // looked at (final review 2026-11-27). Opening it again reads them again.
  for (const v of state.fileMap.values()) if (v && !(v instanceof Blob) && v._blob) v._blob = null;
  if (typeof _pvReset === 'function') _pvReset();   // cached previews' URLs (27), now rather than on the next preview
  // Wipe state
  state.messages = [];
  state.fileMap = new Map();
  state.urlCache = new Map();
  _mediaShape.clear();           // picture sizes belong to the chat that was open
  state.myName = '';
  state.theirName = '';
  state.senders = [];
  state.imageList = [];
  state.observer = null;
  state.messageEls = [];
  if (typeof terminateIndexWorker === 'function') terminateIndexWorker();
  if (typeof terminateMemCoreWorker === 'function') terminateMemCoreWorker();
  state.trigramIndex = null;
  state.wordFreq = null;
  state.wordList = null;
  state._indexWorkerUsed = false;
  state.business = null;
  state.dateFieldOrder = 'dmy';
  state.inferredDateOrder = 'dmy';
  state.fps = null;
  state.corrTouched = [];
  state.combineReport = null;
  // Correction UI belongs to the chat that is being closed.
  for (const id of ['link-note', 'backup-nudge-note']) { const el = document.getElementById(id); if (el) el.remove(); }
  for (const id of ['corr-toast', 'msg-menu']) { const el = document.getElementById(id); if (el) el.classList.remove('open'); }
  for (const id of ['corr-sheet', 'corr-modal', 'pdf-modal', 'archive-modal', 'thread-drawer']) { const el = document.getElementById(id); if (el && el.classList.contains('open')) { el.classList.remove('open'); releaseFocusFrom(el); } }
  state.dateIndex = new Map();
  state.dateOrder = [];
  state.repliesByIdx = new Map();
  if (typeof exitMsgSelectMode === 'function') exitMsgSelectMode();
  state.matches = [];
  state.currentMatch = -1;
  state.highlightedMsgs = new Set();
  state.searchParsed = null;
  state.searchPanelFilterFrom = '';
  state.searchPanelFilterTo = '';
  if ($('sp-filter-from')) $('sp-filter-from').value = '';
  if ($('sp-filter-to')) $('sp-filter-to').value = '';
  if (typeof clearSearchHighlights === 'function') clearSearchHighlights();
  if (typeof stopVoicePlayer === 'function') stopVoicePlayer();
  if (typeof resetNavHistory === 'function') resetNavHistory();
  state.chatArea = null;
  state.renderStartIdx = 0;
  state.renderEndIdx = 0;
  state._inlineHighlightedIdx = null;
  state.chatId = null;
  state.chatLinkedFrom = null;
  state.chatMeta = null;
  // Names/avatars are memoised per sender name; a different chat (or the
  // same one after a backup import) must not see the previous chat's.
  invalidateNameAvatarCache();
  // Date format/parse caches are per-chat: clear so a fresh chat with
  // possibly different date formats doesn't see stale entries.
  _formatDateCache.clear();
  _parseDateMsCache.clear();
  // No chat → no custom background. Restore default body class state.
  applyChatBackground();
  state.contactAvatarDataUrl = null;
  state.bundles = [];
  state.bundleByMsgIdx = new Int32Array(0);
  // Per-chat Rewind picks: a fresh chat means the cached picks point to
  // stale message indices and must not be re-rendered. The next openAnalytics
  // will populate a new cache for the new chat.
  state.rewindCache = null;
  if ($('analytics').classList.contains('open')) closeAnalytics();
  resetMemories();
  // Disconnect the search-panel IntersectionObserver. It was created against
  // sp-list children that are about to be wiped — leaving it observing
  // detached elements is cosmetic only (the elements GC and the observer
  // just doesn't fire), but cleaner to tear down explicitly. Will be
  // re-created on the next ensureSearchPanelObserver() call.
  if (state._spObserver) {
    try { state._spObserver.disconnect(); } catch (_) {}
    state._spObserver = null;
  }
  // Reset any pending DOM op so a queued nav from the previous chat can't
  // fire against the freshly-empty messages array.
  resetDomQueueState();
  _scrubbingActive = false;
  _thumbHold = null;
  state.scrub = { times: null, tMin: 0, tMax: 0, span: 0 };
  // Tear down any leftover overlays / pills from the previous chat session.
  hideChatBackPill();
  if (typeof closeMediaPlayer === 'function') closeMediaPlayer();
  // Reset UI
  $('toolbar').style.display = 'none';
  $('timeline-bar').style.display = 'none';
  $('stats-bar').style.display = 'none';
  setPositionStripVisible(false);
  closeDayPanel(true);
  if ($('tl-river')) $('tl-river').replaceChildren();
  $('swap-btn').style.display = 'none';
  $('refresh-menu-wrapper').style.display = 'none';
  document.body.classList.remove('chat-open');
  $('contact-info').tabIndex = -1;
  if ($('refresh-dropdown')) $('refresh-dropdown').classList.remove('open');
  $('gallery-btn').style.display = 'none';
  if (typeof setImmersive === 'function') setImmersive(false);
  if (typeof closeCmdk === 'function') closeCmdk();
  $('switch-chat-btn').style.display = 'none';
  $('biz-badge').style.display = 'none';
  $('analytics-btn').style.display = 'none';
  $('bookmarks-btn').style.display = 'none';
  $('search-input').value = '';
  $('date-picker').value = '';
  $('search-count').textContent = '';
  $('contact-name').textContent = t('app.title');
  $('contact-sub').textContent = t('app.subtitle');
  // Re-arm i18n bindings: the chat-loaded path strips these so translation
  // can't overwrite a real contact name; on reset we want them back so a
  // language toggle continues to swap the placeholder title.
  $('contact-name').setAttribute('data-i18n', 'app.title');
  $('contact-sub').setAttribute('data-i18n', 'app.subtitle');
  setAvatarDisplay('?', null);
  jumpBtn.classList.remove('visible');
  // Tear down search panel state so opening a fresh chat starts clean.
  state.searchPanelOpen = false;
  state.searchPanelUserClosed = false;
  state.searchPanelMatchesView = [];
  state.searchPanelRendered = 0;
  state.wordFreq = null;
  state.wordList = null;
  const _spList = document.getElementById('sp-list');
  if (_spList) _spList.innerHTML = '';
  const _spCount = document.getElementById('sp-count');
  if (_spCount) _spCount.textContent = '—';
  const _spPanel = document.getElementById('search-panel');
  if (_spPanel) _spPanel.dataset.open = 'false';
  const _spSug = document.getElementById('sp-suggestions');
  if (_spSug) { _spSug.classList.remove('visible'); _spSug.innerHTML = ''; }
  if (lightbox && lightbox.classList.contains('open')) lightbox.classList.remove('open');
  if ($('profile-modal').classList.contains('open')) $('profile-modal').classList.remove('open');
  if ($('gallery').classList.contains('open')) $('gallery').classList.remove('open');
  if ($('bookmarks').classList.contains('open')) $('bookmarks').classList.remove('open');
  if ($('analytics').classList.contains('open')) $('analytics').classList.remove('open');
  releaseAllFocusTraps();
}

/* ---------- Opening exports: drops, pickers, zips, several chats ----------
   Whatever the user hands us — a dropped folder, loose files, one or more
   .zip exports, a zip of zips — is flattened into nodes { path, ref }
   (ref = File/Blob or a zip entry) and grouped into chat sources: one chat
   .txt plus the media in its folder. One source opens directly; several
   open the "Which chat?" chooser, which stays reachable from the top bar
   (#switch-chat-btn) until the page is reloaded. No network involved. */
async function handleDataTransfer(dt) {
  if (!dt) return;
  const nodes = [];
  // Snapshot dt.files synchronously before any await (some browsers clear
  // DataTransfer once the drop event turn ends).
  const fallbackFiles = dt.files ? Array.from(dt.files) : [];

  // Prefer entries API to handle folder drops
  if (dt.items && dt.items.length && typeof dt.items[0].webkitGetAsEntry === 'function') {
    const entries = [];
    for (const item of dt.items) {
      let entry = null;
      try { entry = item.webkitGetAsEntry(); } catch (_) { entry = null; }
      if (entry) entries.push(entry);
    }
    for (const entry of entries) {
      try { await collectEntry(entry, nodes); }
      catch (_) { /* WebKit/Safari virtual or synthetic entries can reject with NotFoundError — fall back to dt.files */ }
    }
  }
  // Items without readable file-system entries (WebKit/Safari synthetic drops,
  // loose files): use the snapshotted flat file list.
  if (!nodes.length && fallbackFiles.length) {
    for (const f of fallbackFiles) nodes.push({ path: f.name, ref: f });
  }
  await openExportNodes(nodes);
}

async function collectEntry(entry, out) {
  if (entry.isFile) {
    const file = await new Promise((res, rej) => entry.file(res, rej));
    out.push({ path: (entry.fullPath || file.name).replace(/^\/+/, ''), ref: file });
  } else if (entry.isDirectory) {
    const reader = entry.createReader();
    // readEntries returns batches; keep reading until empty
    let batch;
    do {
      batch = await new Promise((res, rej) => reader.readEntries(res, rej));
      for (const e of batch) await collectEntry(e, out);
    } while (batch && batch.length);
  }
}

/* ---------- File list handling (folder picker) ---------- */
async function handleFileList(files) {
  if (!files || !files.length) return;
  await openExportNodes(Array.from(files, f => ({ path: f.webkitRelativePath || f.name, ref: f })));
}

/* ---------- Installed app (Phase 5, ROADMAP option B) ----------
   When this same file is served as the offline app (GitHub Pages, https),
   it links its manifest and registers the service worker that caches the
   app shell. Opened as a local file (file://), none of this runs — the page
   asks for nothing. Files reach the app two ways, both on the device: the
   pickers / drag-and-drop as always, and desktop "Open with" (launchQueue,
   the manifest's file_handlers). There is no "Share → app" on purpose
   (removed 2026-10-14, L-39): Android delivers a share as an upload to the
   app's address, which would reach the web server if the worker were gone. */
(function installedApp() {
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = 'manifest.webmanifest';
  document.head.appendChild(link);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('[app] offline cache unavailable', e));
  // An older version accepted "Share → app" and kept the file in a local
  // cache until the page opened it: make sure nothing of that is left.
  if ('caches' in window) caches.delete('zzz-share').catch(() => {});
  if ('launchQueue' in window) {
    window.launchQueue.setConsumer(async params => {
      if (!params.files || !params.files.length) return;
      const files = await Promise.all(params.files.map(h => h.getFile()));
      markLoadStart();
      await handleFileList(files);
    });
  }
})();

/* Load timing, local only: two User Timing marks a person can read in the
   browser's own devtools (Performance panel) and the bench reads to measure
   the app's time from "files handed over" to "chat painted". Nothing is
   sent anywhere. */
function markLoadStart() {
  try { performance.clearMarks('wa:load-start'); performance.mark('wa:load-start'); } catch (_) { /* User Timing unavailable */ }
}
function markChatShown() {
  // After the next frame has painted, not merely after the DOM swap.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    try {
      performance.clearMarks('wa:chat-shown');
      performance.mark('wa:chat-shown');
      performance.clearMeasures('wa:load');
      performance.measure('wa:load', 'wa:load-start', 'wa:chat-shown');
    } catch (_) { /* no start mark (e.g. a test called parseAndRender directly) */ }
  }));
}

/* The chats found in the latest drop. Kept in memory (never stored) so the
   chooser can switch between them until the page is reloaded. */
const chatSources = { list: [], current: null };

async function openExportNodes(nodes) {
  if (!nodes.length) return;
  markLoadStart();
  // A chat is open: it stays on screen while the files are looked through,
  // and stays if there is no chat in them — the reason comes as a notice.
  // (Every picker and drop used to reset first: a folder of photos replaced
  // the open chat with an error page whose only button reloaded.)
  const keep = state.messages.length > 0;
  const fail = msg => { if (keep) showCorrToast(msg); else showError(msg); };
  if (keep) showCorrToast(t('load.indexing')); else showLoading(t('load.indexing'));
  let sources;
  try {
    sources = await discoverChatSources(nodes);
  } catch (e) {
    // A damaged or unsupported zip is the user's file, not a bug: warn.
    (e instanceof ZipError ? console.warn : console.error)(e);
    fail(zipErrorMessage(e));
    return;
  }
  if (!sources.length) {
    fail(t(nodes.length === 1 ? 'load.noChatOne' : 'load.noChat', { n: nodes.length.toLocaleString() }));
    return;
  }
  if (keep) $('corr-toast').classList.remove('open');
  chatSources.list = sources;
  if (!keep) chatSources.current = null;     // the open chat stays current until another is chosen
  if (sources.length === 1) await openChatSource(sources[0]);
  else openChatChooser();
}

function _baseName(p) { const i = p.lastIndexOf('/'); return i < 0 ? p : p.slice(i + 1); }
function _dirName(p) { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); }
function _nodeSize(n) { return n.ref instanceof Blob ? n.ref.size : (n.ref.usize || 0); }

/* Expand every .zip node into its entries (nested zips too, up to
   ZIP_NEST_LIMIT levels — a guard against zip bombs and zip quines).
   Only directories are read here; no entry is decompressed except an
   inner .zip, which must be (STORE inner zips are a free slice). */
const ZIP_NEST_LIMIT = 3;
async function _expandZipNodes(nodes, depth) {
  const out = [];
  for (const n of nodes) {
    if (!/\.zip$/i.test(n.path)) { out.push(n); continue; }
    if (depth >= ZIP_NEST_LIMIT) { console.warn('[zip] nesting too deep, skipped', n.path); continue; }
    let entries;
    try {
      const blob = n.ref instanceof Blob ? n.ref : await zipEntryBlob(n.ref);
      entries = await readZipDirectory(blob);
    } catch (e) {
      // A zip the user dropped directly must explain itself; one buried
      // inside another export is skipped so the rest still opens.
      if (depth === 0 && nodes.length === 1) throw e;
      console.warn('[zip] could not read', n.path, e);
      continue;
    }
    const base = n.path.replace(/\.zip$/i, '');
    // Some Windows tools write "folder\file" — normalise to "/".
    const inner = entries.map(e => ({ path: base + '/' + e.name.replace(/\\/g, '/').replace(/^\/+/, ''), ref: e }));
    for (const x of await _expandZipNodes(inner, depth + 1)) out.push(x);
  }
  return out;
}

/* Group nodes into chat sources. A folder's chat texts are its .txt files
   whose names look like a WhatsApp chat (_chat.txt, "WhatsApp Chat with …",
   "…聊天…"); if none do, its largest .txt. Each media file belongs to the
   nearest enclosing folder that has a chat. O(nodes × folder depth). */
const _CHAT_TXT_RE = /^_chat(\.txt)?$|^chat\.txt$|whatsapp|chat|聊天/i;
async function discoverChatSources(nodes) {
  const flat = (await _expandZipNodes(nodes, 0))
    .filter(n => !/(^|\/)__MACOSX\//.test(n.path) && !_baseName(n.path).startsWith('._'));
  const dirs = new Map();   // dir → { texts: [], media: [] }
  for (const n of flat) {
    const d = _dirName(n.path);
    if (!dirs.has(d)) dirs.set(d, { texts: [], media: [] });
    const lower = _baseName(n.path).toLowerCase();
    (lower.endsWith('.txt') || lower === '_chat' ? dirs.get(d).texts : dirs.get(d).media).push(n);
  }
  const sources = [];
  const mediaByDir = new Map();
  for (const [dir, g] of dirs) {
    if (!g.texts.length) continue;
    let texts = g.texts.filter(n => _CHAT_TXT_RE.test(_baseName(n.path)));
    if (!texts.length) texts = [g.texts.reduce((a, b) => (_nodeSize(b) > _nodeSize(a) ? b : a))];
    // Any other .txt in the folder is an attachment (a shared document).
    for (const n of g.texts) if (!texts.includes(n)) g.media.push(n);
    const media = new Map();
    mediaByDir.set(dir, media);
    for (const n of texts) {
      sources.push({ label: _chatSourceLabel(n.path), where: dir, text: n.ref, textName: _baseName(n.path), media });
    }
  }
  for (const [dir, g] of dirs) {
    for (const n of g.media) {
      let d = dir;
      while (!mediaByDir.has(d) && d !== '') d = _dirName(d);
      const media = mediaByDir.get(d);
      if (!media) continue;
      const key = _baseName(n.path).toLowerCase();
      if (!media.has(key)) media.set(key, n.ref);
    }
  }
  return sources;
}

function _chatSourceLabel(textPath) {
  const strip = s => s.replace(/\.(txt|zip)$/i, '')
    .replace(/^WhatsApp\s*(Chat|聊天)\s*(with|-|–|—|:)?\s*/i, '')
    .replace(/^与\s*(.+?)\s*的\s*WhatsApp\s*聊天$/, '$1')
    .trim();
  const fromText = strip(_baseName(textPath));
  if (fromText && !/^_?chat$/i.test(fromText)) return fromText;
  const dir = _dirName(textPath);
  const fromDir = dir ? strip(_baseName(dir)) : '';
  return fromDir || fromText || t('chooser.untitled');
}

async function openChatSource(src) {
  closeChatChooser();
  if (state.messages.length) resetState();
  chatSources.current = src;
  state.fileMap = src.media;
  showLoading(t('load.reading', { name: src.textName }));
  try {
    let blob = src.text;
    if (!(blob instanceof Blob)) {
      blob = await zipEntryBlob(src.text);
      if ((await crc32OfBlob(blob)) !== src.text.crc) throw new ZipError('corrupt', 'chat text CRC');
    }
    const text = await readTextWithEncoding(blob);
    await parseAndRender(text, src.textName);
  } catch (e) {
    // A damaged or unsupported zip is the user's file, not a bug: warn.
    (e instanceof ZipError ? console.warn : console.error)(e);
    showError(zipErrorMessage(e));
  }
}

/* Open the chat that is open now again, from the same files (one export or
   a combined chat), and come back to the message being read. After a backup
   import replaced its stored record (L-48), this shows the imported names,
   bookmarks and corrections at once — and the old in-memory copy can no
   longer be written back over them. O(parse); rare (an import). */
async function reopenCurrentChat() {
  const c = chatSources.current;
  if (!c || !state.messages.length) return false;
  const top = topVisibleIdx();
  const fp = state.fps && top >= 0 ? state.fps[top] : undefined;
  if (c.combined) await openCombinedSources(c.combined.slice()); else await openChatSource(c);
  if (fp !== undefined && state.fps) {
    const i = state.fps.indexOf(fp);
    // After the opening's own "newest message" scroll (one frame later).
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (i >= 0) await navigateTo(i);
  }
  return true;
}

function zipErrorMessage(e) {
  const code = e && e.code;
  if (code === 'notZip') return t('zip.notZip');
  if (code === 'corrupt') return t('zip.corrupt');
  if (code === 'noInflate') return t('zip.noInflate');
  if (code === 'unsupported') return t('zip.unsupported');
  if (code === 'bomb') return t('zip.bomb');
  return t('load.failed', { msg: (e && e.message) || String(e) });
}

/* "Which chat?" chooser. Closable only once a chat is open — before that
   there is nothing behind it to go back to. */
function openChatChooser() {
  const list = $('cc-list');
  list.replaceChildren();
  for (const src of chatSources.list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cc-item' + (src === chatSources.current ? ' current' : '');
    const name = document.createElement('span');
    name.className = 'cc-name';
    name.textContent = src.label;
    const sub = document.createElement('span');
    sub.className = 'cc-sub';
    sub.textContent = t('chooser.media', { n: src.media.size.toLocaleString() }) + (src.where ? ' · ' + src.where : '');
    b.append(name, sub);
    b.addEventListener('click', () => { markLoadStart(); openChatSource(src); });
    list.appendChild(b);
  }
  // Several exports of the SAME chat (a friend's + your own): one timeline.
  if (chatSources.list.length >= 2) {
    const c = document.createElement('button');
    c.type = 'button';
    c.className = 'cc-item cc-combine';
    const name = document.createElement('span');
    name.className = 'cc-name';
    name.textContent = t('combine.button', { n: chatSources.list.length });
    const sub = document.createElement('span');
    sub.className = 'cc-sub';
    sub.textContent = t('combine.buttonSub');
    c.append(name, sub);
    c.addEventListener('click', () => { markLoadStart(); openCombinedSources(chatSources.list.slice()); });
    list.appendChild(c);
  }
  $('cc-close').style.display = state.messages.length ? '' : 'none';
  $('chat-chooser').classList.add('open');
  trapFocus($('chat-chooser'));
}
function closeChatChooser() {
  const el = $('chat-chooser');
  if (!el.classList.contains('open')) return;
  releaseFocusFrom(el);
  el.classList.remove('open');
}
$('cc-close').addEventListener('click', closeChatChooser);
$('switch-chat-btn').addEventListener('click', openChatChooser);

/* Detect BOM and decode the chat .txt with the right encoding.
   iOS sometimes exports UTF-8 with BOM; some sources use UTF-16. */
async function readTextWithEncoding(file) {
  const buf = await file.arrayBuffer();
  const b = new Uint8Array(buf);
  if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) {
    return new TextDecoder('utf-8').decode(buf.slice(3));
  }
  if (b[0] === 0xFF && b[1] === 0xFE) {
    return new TextDecoder('utf-16le').decode(buf.slice(2));
  }
  if (b[0] === 0xFE && b[1] === 0xFF) {
    return new TextDecoder('utf-16be').decode(buf.slice(2));
  }
  // No BOM. Valid UTF-8 without a zero byte is UTF-8 (UTF-16 text of any
  // script has zero bytes or isn't valid UTF-8). Otherwise the line breaks
  // decide the byte order — "\n" is 0A 00 in UTF-16 LE, 00 0A in BE, and a
  // chat has many. (The old test counted zero bytes, which a Chinese chat in
  // UTF-16 barely has: it opened as nothing — torture K6.) O(bytes).
  if (b.indexOf(0) === -1) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (_) { /* not UTF-8: try UTF-16 below */ }
  }
  // UTF-16 only when most line breaks are byte pairs: a UTF-8 file with a stray
  // zero byte after one line break (test:fuzz enc:nul-bytes-utf8) opened as
  // UTF-16 — every line unreadable.
  let le = 0, be = 0, nl = 0;
  for (let i = 0, n = Math.min(b.length - 1, 1 << 20); i < n; i++) {
    if (b[i] === 0x0A) nl++;
    if (i & 1) continue;
    if (b[i] === 0x0A && b[i + 1] === 0) le++;
    else if (b[i] === 0 && b[i + 1] === 0x0A) be++;
  }
  if ((le || be) && 2 * (le + be) >= nl) return new TextDecoder(le >= be ? 'utf-16le' : 'utf-16be').decode(buf);
  return _legacyChinese(buf) || new TextDecoder('utf-8').decode(buf).replace(/\0/g, '');   // invalid bytes show as �, never a crash; zero bytes are nothing
}
/* A chat saved again in the old Chinese encodings (Windows Notepad "ANSI" on a
   Chinese system writes GBK; Taiwan / Hong Kong, Big5) — never what WhatsApp
   writes, but a file a reader may still hold: as UTF-8 its 上午 / 下午 times
   are unreadable and nothing opens (test:fuzz enc:gbk, enc:big5). Only reached
   when the bytes are neither UTF-8 nor UTF-16. Each candidate must decode with
   no invalid byte, and the one whose Han characters are most often among the
   commonest wins (≥ 15 % — wrong-codec text is rare characters). O(bytes). */
const _COMMON_HAN = new Set('的一是不了人我在有他这這中大来來上个個们們为為子和你地出道也时時年得就那要下以生会會自着著去之过過家学學对對可她里裡后後小么麼心多天而能好都然没沒日起还還发發成事只作当當想看无無开開手用行方又如前本见見经經面同已老从從动動两兩长長知现現样樣分但身些与與高意进進把法此实實回理点點月明种種声聲全工己话話儿兒者向情正名定女问問几幾很最间間新什打便位因重被走电電第门門相次东東再真听聽气氣信关關吃谢謝爱愛吗嗎呢吧啊哦嗯哈今早晚睡饭飯喝午'.split(''));
function _legacyChinese(buf) {
  let best = null, bestShare = 0.15;
  for (const enc of ['gb18030', 'big5']) {
    let s;
    try { s = new TextDecoder(enc, { fatal: true }).decode(buf); } catch (_) { continue; }   // a byte this codec cannot hold, or a codec this browser lacks
    let han = 0, common = 0;
    for (let i = 0, n = Math.min(s.length, 1 << 16); i < n; i++) {
      const c = s.charCodeAt(i);
      if (c < 0x3400 || c > 0x9FFF) continue;
      han++;
      if (_COMMON_HAN.has(s[i])) common++;
    }
    if (han >= 20 && common / han > bestShare) { best = s; bestShare = common / han; }
  }
  return best;
}

