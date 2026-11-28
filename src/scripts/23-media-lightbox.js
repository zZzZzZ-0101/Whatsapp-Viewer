/* ---------- Media placeholder + observer ---------- */
/* Each photo's / video's real size, learnt the first time it is shown.
   Rows leave the render window and are rebuilt when scrolled back to; a
   rebuilt row's placeholder then already has the picture's own shape, so it
   doesn't change size a second time (test:steady F2 on CI: a 400 px jump
   scrolling back down through photos already seen). One small entry per
   picture shown, for this chat (cleared on load). */
const _mediaShape = new Map();   // file name (lower case) → { w, h }
function _rememberShape(filename, w, h) {
  if (w > 0 && h > 0) _mediaShape.set(filename.toLowerCase(), { w, h });
}
/* …and kept across visits (cached previews, 27): a reopened chat gives each
   photo its box before it loads. */
function _rememberShapeSeen(filename, w, h) {
  _rememberShape(filename, w, h);
  rememberShapeForLater(filename, w, h);
}
function buildMediaPlaceholder(filename) {
  const wrap = document.createElement('div');
  const isSticker = /STICKER/i.test(filename);
  wrap.className = isSticker ? 'media-wrap sticker-wrap' : 'media-wrap';
  wrap.dataset.fname = filename;

  const ph = document.createElement('div');
  if (isImageExt(filename)) ph.className = isSticker ? 'media-placeholder sticker' : 'media-placeholder image';
  else if (isVideoExt(filename)) ph.className = 'media-placeholder video';
  else ph.className = 'media-placeholder';
  // Seen before: the placeholder takes the picture's exact box (the same
  // rule as .media-img / .media-video: its own width up to 320 / 360 px).
  const shape = !isSticker && _mediaShape.get(filename.toLowerCase());
  if (shape) {
    ph.style.width = Math.min(shape.w, isVideoExt(filename) ? 360 : 320) + 'px';
    ph.style.maxWidth = '100%';
    ph.style.aspectRatio = `${shape.w} / ${shape.h}`;
    ph.style.minHeight = '0';
  }
  const spinner = document.createElement('div');
  spinner.className = 'media-spinner';
  ph.appendChild(spinner);
  wrap.appendChild(ph);
  return wrap;
}

function setupMediaObserver(root) {
  if (!('IntersectionObserver' in window)) {
    // Fallback: mount all immediately
    root.querySelectorAll('.media-wrap').forEach(mountMedia);
    root.querySelectorAll('.album-tile').forEach(mountAlbumTile);
    return;
  }
  state.observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        const el = entry.target;
        if (el.classList.contains('album-tile')) mountAlbumTile(el);
        else mountMedia(el);
        state.observer.unobserve(el);
      }
    }
  }, { root, rootMargin: '1200px 0px' });   // ~1.5 screens ahead: decoded before it is seen, at reading and scrolling speeds

  root.querySelectorAll('.media-wrap').forEach(el => state.observer.observe(el));
  root.querySelectorAll('.album-tile').forEach(el => state.observer.observe(el));
}

async function mountAlbumTile(tile) {
  if (tile.dataset.mounted === '1') return;
  tile.dataset.mounted = '1';
  const filename = tile.dataset.fname;
  if (!filename) return;
  const url = getMediaUrl(filename) || await getMediaUrlAsync(filename);
  const img = tile.querySelector('img');
  if (!img) return;
  if (url) {
    img.src = url;
  } else {
    tile.classList.add('album-tile-missing');
    img.alt = '?';
  }
}

/* Keep the reader's place when something in the chat changes size after it
   was inserted (a photo or video getting its real shape). The chat turns the
   browser's own scroll anchoring off (it fought the window swaps), so a row
   ABOVE the visible area that grows pushed everything the reader was looking
   at down — the "flinching" Lai saw while scrolling up (tests/e2e/
   scroll-steady.mjs: 20 such jumps, up to 509 px). Measure the element,
   change it, and if it lies wholly above the middle of the chat — where the
   reader is looking — scroll by exactly the size difference in the same
   frame: the middle stays still and the change happens upward (a fast
   scroll can bring a photo into view before it is decoded). The row at the
   middle itself grows downward, as pictures do. O(1) per change
   (one layout read before and after). */
function keepReaderPlace(el, change) {
  const ca = state.chatArea;
  if (!ca || !el || !el.isConnected) { change(); return; }
  const r = ca.getBoundingClientRect();
  const line = r.top + ca.clientHeight / 2;
  const before = el.getBoundingClientRect();
  // At the very end of the chat the newest message is what is read: it stays
  // at the bottom while a photo above it takes its size (2026-11-29).
  const atEnd = state.renderEndIdx >= state.messages.length && ca.scrollTop + ca.clientHeight >= ca.scrollHeight - 2;
  change();
  if (atEnd && !_scrubbingActive) { ca.scrollTop = ca.scrollHeight; return; }
  if (!el.isConnected || before.bottom > line) return;   // at or below the middle: what the reader looks at does not move
  const delta = el.getBoundingClientRect().height - before.height;
  if (delta) ca.scrollTop += delta;
}

async function mountMedia(wrap) {
  if (wrap.dataset.mounted === '1') return;
  wrap.dataset.mounted = '1';
  const filename = wrap.dataset.fname;
  if (!filename) return;
  // Zip exports: the file is extracted now, on first view (not at load).
  const url = getMediaUrl(filename) || (hasMedia(filename) ? await getMediaUrlAsync(filename) : null);
  if (!url) {
    wrap.innerHTML = '';
    const m = document.createElement('div');
    m.className = 'media-missing';
    m.replaceChildren(iconEl('attach'), document.createTextNode(` ${displayFileName(filename)} ${hasMedia(filename) ? t('media.unreadable') : currentSources().some(s => s.stored) ? t('media.notKept') : t('media.notFound')}`));
    wrap.appendChild(m);
    return;
  }

  let el;
  if (isImageExt(filename)) {
    el = document.createElement('img');
    el.decoding = 'async';
    el.src = url;
    el.alt = filename;
    el.className = /STICKER/i.test(filename) ? 'sticker' : 'media-img';
    el.addEventListener('click', () => openLightboxFor(filename));
    // Decoded BEFORE it replaces the placeholder: the row changes size once,
    // straight to the photo's real shape (it used to collapse to an empty
    // image first, then grow — two jumps per photo).
    let failed = false;
    try { await el.decode(); } catch (_) { failed = true; }
    if (!failed) _rememberShapeSeen(filename, el.naturalWidth, el.naturalHeight);
    if (failed) {
      keepReaderPlace(wrap, () => { wrap.innerHTML = `<div class="media-missing">${icon('attach')} ${escapeHtml(displayFileName(filename))} ${escapeHtml(t('media.failed'))}</div>`; });
      return;
    }
  } else if (isVideoExt(filename)) {
    el = document.createElement('video');
    el.controls = true;
    el.preload = 'metadata';
    el.src = url;
    // A video note (WhatsApp's round video message) is named …PTV…: drawn round.
    el.className = /(^|[-_ ])PTV([-_ .]|$)/i.test(displayFileName(filename)) ? 'media-video video-note' : 'media-video';
    // Its height is known only once the metadata has arrived.
    await new Promise(r => { el.addEventListener('loadedmetadata', r, { once: true }); el.addEventListener('error', r, { once: true }); setTimeout(r, 3000); });
    _rememberShapeSeen(filename, el.videoWidth, el.videoHeight);
  } else if (isAudioExt(filename)) {
    el = document.createElement('audio');
    el.controls = true;
    el.preload = 'none';
    el.src = url;
    el.className = 'media-audio';
  } else {
    // Generic file
    el = document.createElement('a');
    el.className = 'media-file';
    el.href = url;
    el.download = displayFileName(filename);
    el.target = '_blank';
    el.innerHTML = `
      <div class="file-icon">${icon('doc')}</div>
      <div class="file-meta">
        <div class="file-name">${escapeHtml(displayFileName(filename))}</div>
        <div class="file-size">${escapeHtml(t('media.openDownload'))}</div>
      </div>`;
  }
  keepReaderPlace(wrap, () => wrap.replaceChildren(el));
}


/* Media lookup. state.fileMap values are a File/Blob (folder drops) or a
   zip entry that is only decompressed the first time it is shown.
     hasMedia(name)          — is the file in the export at all? (sync)
     getMediaUrl(name)       — object URL if available without waiting:
                               cached, or a File/Blob (sync; null for a
                               zip entry not yet extracted)
     getMediaUrlAsync(name)  — always resolves (extracting if needed);
                               null if missing or unreadable
     getMediaBlob(name)      — the Blob itself (downloads, gallery zip);
                               { keep: false }: not cached (a background look) */
function hasMedia(filename) {
  return !!filename && state.fileMap.has(filename.toLowerCase());
}
function getMediaUrl(filename) {
  const key = filename.toLowerCase();
  if (state.urlCache.has(key)) return state.urlCache.get(key);
  const v = state.fileMap.get(key);
  const blob = v instanceof Blob ? v : (v && v._blob);   // zip entry already extracted
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  state.urlCache.set(key, url);
  return url;
}
async function getMediaBlob(filename, opts) {
  const v = filename ? state.fileMap.get(filename.toLowerCase()) : null;
  if (!v) return null;
  if (v instanceof Blob) return v;
  try { return await zipEntryBlob(v, opts); }
  catch (e) { console.warn('[media] could not extract', filename, e); return null; }
}
async function getMediaUrlAsync(filename) {
  const sync = getMediaUrl(filename);
  if (sync) return sync;
  const gen = state.loadGen;
  const blob = await getMediaBlob(filename);
  // A different chat was opened while we were extracting: don't leak a URL
  // into the new chat's cache.
  if (!blob || gen !== state.loadGen) return null;
  return getMediaUrl(filename) || (() => {
    const url = URL.createObjectURL(blob);
    state.urlCache.set(filename.toLowerCase(), url);
    return url;
  })();
}

/* ---------- Lightbox ---------- */
const lightbox = $('lightbox');
const lbContent = $('lb-content');
const lbTitle = $('lb-title');
const lbCounter = $('lb-counter');
const lbInfo = $('lb-info');
const lbDownload = $('lb-download');
const lbPrev = $('lb-prev');
const lbNext = $('lb-next');
let lbIdx = -1;

/* MIME guesses for the save dialog's "Save as type" filter. Browsers will
   still respect the actual blob's MIME if it's set; this is just so the
   suggested file extension matches the saved file. */
function _mimeForFilename(name) {
  const m = (name.match(/\.([a-z0-9]+)$/i) || [])[1];
  if (!m) return 'application/octet-stream';
  const ext = m.toLowerCase();
  return ({
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
    webp: 'image/webp', heic: 'image/heic', bmp: 'image/bmp',
    mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', opus: 'audio/ogg',
    wav: 'audio/wav', ogg: 'audio/ogg', amr: 'audio/amr',
    pdf: 'application/pdf', txt: 'text/plain', zip: 'application/zip',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    vcf: 'text/vcard',
  })[ext] || 'application/octet-stream';
}

/* Save a blob to disk, prompting the user to pick a folder + filename when
   the browser supports it (showSaveFilePicker — Chrome/Edge/Opera). Falls
   back to a programmatic <a download> click for Firefox/Safari, which use
   their default downloads folder.

   Returns true on success, false if the user cancelled, throws on real errors. */
async function saveBlobAs(blob, suggestedName) {
  // Modern path: explicit save dialog with folder choice.
  if (typeof window.showSaveFilePicker === 'function') {
    try {
      const ext = (suggestedName.match(/\.([a-z0-9]+)$/i) || [])[1] || '';
      const mime = _mimeForFilename(suggestedName);
      const opts = { suggestedName };
      if (ext) {
        opts.types = [{
          description: ext.toUpperCase() + ' file',
          accept: { [mime]: ['.' + ext.toLowerCase()] }
        }];
      }
      const handle = await window.showSaveFilePicker(opts);
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return true;
    } catch (err) {
      // User cancelled the dialog — not an error from our side.
      if (err && (err.name === 'AbortError' || err.code === 20)) return false;
      // Some browsers throw SecurityError if not in a user gesture or in
      // cross-origin iframe — fall through to the legacy download path.
      console.warn('showSaveFilePicker failed, falling back:', err);
    }
  }
  // Legacy fallback: hidden <a download>. Browser picks the folder
  // (usually ~/Downloads). We still get a file on disk.
  const objUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = displayFileName(suggestedName);
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    // Give the browser a tick to start the download before revoking.
    setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
  }
  return true;
}

/* Hook the lightbox download button. Prevent the default <a> navigation
   (which can silently fail with blob: URLs in some setups) and run the
   blob-save flow instead. */
if (lbDownload && !lbDownload._wired) {
  lbDownload._wired = true;
  lbDownload.addEventListener('click', async (e) => {
    e.preventDefault();
    if (lbIdx < 0 || !state.imageList[lbIdx]) return;
    const item = state.imageList[lbIdx];
    const blob = await getMediaBlob(item.filename);
    if (!blob) {
      console.warn('Download: blob not found for', item.filename);
      return;
    }
    try {
      await saveBlobAs(blob, item.filename);
    } catch (err) {
      console.error('Download failed:', err);
      showCorrToast(t('alert.downloadFailed', { msg: err && err.message ? err.message : String(err) }));
    }
  });
}

/* Lightbox return context. The lightbox can be opened from:
     - a chat bubble (returnTo = null) → closing returns to the chat,
       and the "auto-locate" setting may scroll to the message;
     - the media gallery (returnTo = 'gallery') → closing reopens the gallery;
     - an album bubble's bundle view (returnTo = 'album' + bundle ref) →
       closing reopens that album;
     - the bookmarks panel (returnTo = 'bookmarks') → closing reopens it;
     - a Memories page (returnTo = 'memories') → it stays open underneath.
   The user can still explicitly "Locate in chat" from any of these to
   force a jump to the chat (which clears the return context). */
let lbReturnTo = null;
let lbReturnBundle = null;

function openLightboxFor(filename, opts) {
  const idx = state.imageList.findIndex(x => x.filename.toLowerCase() === filename.toLowerCase());
  if (idx < 0) return;
  lbReturnTo    = (opts && opts.returnTo) || null;
  lbReturnBundle = (opts && opts.returnBundle) || null;
  showLightboxAt(idx);
}

async function showLightboxAt(idx) {
  if (idx < 0 || idx >= state.imageList.length) return;
  lbIdx = idx;
  const item = state.imageList[idx];
  const url = getMediaUrl(item.filename) || await getMediaUrlAsync(item.filename);
  if (!url || lbIdx !== idx) return;   // missing, or the user already stepped on
  // Clear previous media (keep nav buttons)
  Array.from(lbContent.querySelectorAll('img, video')).forEach(n => n.remove());

  const img = document.createElement('img');
  img.src = url;
  img.alt = displayFileName(item.filename);
  lbContent.appendChild(img);

  const msg = state.messages[item.msgIdx];
  lbTitle.textContent = msg ? `${getResolvedDisplayName(msg.sender) || msg.sender || t('lightbox.system')} · ${formatDate(msg.date)} ${formatTime(msg.time)}` : displayFileName(item.filename);
  lbCounter.textContent = t('lightbox.counter', { i: (idx + 1).toLocaleString(), n: state.imageList.length.toLocaleString() });
  lbInfo.textContent = displayFileName(item.filename);
  lbDownload.href = url;
  lbDownload.download = displayFileName(item.filename);

  lbPrev.disabled = idx === 0;
  lbNext.disabled = idx === state.imageList.length - 1;

  lightbox.classList.add('open');
}

function closeLightbox() {
  // Capture the return context BEFORE clearing it.
  const returnTo = lbReturnTo;
  const returnBundle = lbReturnBundle;
  // Auto-locate the image in chat on close ONLY if the user opened the
  // lightbox directly from a chat bubble (returnTo === null) AND has the
  // auto-locate setting on. From gallery / album / bookmarks, the user
  // expects to return to that overlay, not to teleport into the chat.
  let locateIdx = -1;
  if (!returnTo && settings && settings.lightboxLocate && lbIdx >= 0 && state.imageList[lbIdx]) {
    locateIdx = state.imageList[lbIdx].msgIdx;
  }
  lightbox.classList.remove('open');
  Array.from(lbContent.querySelectorAll('img, video')).forEach(n => n.remove());
  lbIdx = -1;
  lbReturnTo = null;
  lbReturnBundle = null;
  if (locateIdx >= 0) {
    goToMessageByIdx(locateIdx);
    return;
  }
  // Reopen the source overlay if one is set.
  if (returnTo === 'gallery') {
    openGallery();
  } else if (returnTo === 'bookmarks') {
    openBookmarks();
  } else if (returnTo === 'album' && returnBundle) {
    openBundleGallery(returnBundle);
  }
}

$('lb-close').addEventListener('click', closeLightbox);
lightbox.addEventListener('click', e => {
  if (e.target === lightbox || e.target === lbContent) closeLightbox();
});
lbPrev.addEventListener('click', e => { e.stopPropagation(); if (lbIdx > 0) showLightboxAt(lbIdx - 1); });
lbNext.addEventListener('click', e => { e.stopPropagation(); if (lbIdx < state.imageList.length - 1) showLightboxAt(lbIdx + 1); });
$('lb-locate').addEventListener('click', e => {
  e.stopPropagation();
  if (lbIdx < 0 || !state.imageList[lbIdx]) return;
  const msgIdx = state.imageList[lbIdx].msgIdx;
  // Locate is an explicit "jump to chat" — drop the return context so
  // closeLightbox doesn't try to re-open the source overlay underneath.
  lbReturnTo = null;
  lbReturnBundle = null;
  closeLightbox();
  if ($('analytics').classList.contains('open')) closeAnalytics();
  goToMessageByIdx(msgIdx);
});
document.addEventListener('keydown', e => {
  if (!lightbox.classList.contains('open')) return;
  if (e.key === 'Escape') closeLightbox();
  else if (e.key === 'ArrowLeft' && lbIdx > 0) showLightboxAt(lbIdx - 1);
  else if (e.key === 'ArrowRight' && lbIdx < state.imageList.length - 1) showLightboxAt(lbIdx + 1);
});

/* ============================================================
   IN-PLACE MEDIA PLAYER (video / audio from gallery)

   Mirrors the lightbox shape but is a separate overlay so it can sit on
   top of the gallery without unmounting it. Close → user drops back into
   the gallery at the same scroll position. "Locate in chat" is the
   explicit escape hatch when the user actually wants the message itself.

   Currently used only by the gallery click handler; if other callsites
   ever need video/audio playback they can call openMediaPlayer(msgIdx). */
let _mpCurrentIdx = -1;

let _mpOpenToken = 0;
async function openMediaPlayer(msgIdx) {
  const msg = state.messages[msgIdx];
  if (!msg || !msg.attachment) return;
  const token = ++_mpOpenToken;
  const url = getMediaUrl(msg.attachment) || await getMediaUrlAsync(msg.attachment);
  if (!url || token !== _mpOpenToken) return;
  const type = getMediaType(msg.attachment);
  if (type !== 'video' && type !== 'audio') {
    // Defensive: someone called us with the wrong media type — bail rather
    // than render an empty player (callsite will need to be fixed).
    console.warn('[openMediaPlayer] unsupported media type', type);
    return;
  }

  _mpCurrentIdx = msgIdx;

  const content = $('mp-content');
  content.innerHTML = '';   // wipe any previously-mounted player to free its resources

  if (type === 'video') {
    const v = document.createElement('video');
    v.src = url;
    v.controls = true;
    v.autoplay = true;
    v.playsInline = true;
    content.appendChild(v);
  } else {
    // Audio gets a centred card with a filename label and the native player.
    const card = document.createElement('div');
    card.className = 'mp-audio-card';
    card.innerHTML = `
      <div class="mp-audio-icon"><svg class="ic" aria-hidden="true" focusable="false"><use href="#i-music"/></svg></div>
      <div class="mp-audio-name">${escapeHtml(displayFileName(msg.attachment))}</div>
    `;
    const a = document.createElement('audio');
    a.src = url;
    a.controls = true;
    a.autoplay = true;
    card.appendChild(a);
    content.appendChild(card);
  }

  // Header meta — same shape as the lightbox so visual rhythm matches.
  const senderName = getResolvedDisplayName(msg.sender) || msg.sender || t('lightbox.system');
  $('mp-title').textContent = `${senderName} · ${formatDate(msg.date)} ${formatTime(msg.time)}`;
  $('mp-sub').textContent = displayFileName(msg.attachment);
  $('mp-download').href = url;
  $('mp-download').download = displayFileName(msg.attachment);

  $('media-player').classList.add('open');
}

function closeMediaPlayer() {
  const player = $('media-player');
  if (!player) return;
  player.classList.remove('open');
  // Pause and release any mounted <video>/<audio>. Just clearing innerHTML
  // is enough — the element's media resource is freed when it's detached
  // and GC'd, but we set src='' first to make Chrome stop streaming
  // immediately rather than continuing the network request in the
  // background until next GC.
  const content = $('mp-content');
  if (content) {
    content.querySelectorAll('video, audio').forEach(el => {
      try { el.pause(); el.removeAttribute('src'); el.load(); } catch (_) {}
    });
    content.innerHTML = '';
  }
  _mpCurrentIdx = -1;
}

// Wiring: idempotent guard so a hot-reload / re-init doesn't double-bind.
(function wireMediaPlayer() {
  const player = $('media-player');
  if (!player || player._wired) return;
  player._wired = true;

  $('mp-close').addEventListener('click', closeMediaPlayer);

  // Backdrop click closes (but not clicks on the content / footer / header)
  player.addEventListener('click', e => {
    if (e.target === player) closeMediaPlayer();
  });

  // "Locate in chat" — explicit jump-to-message. Closes the player AND the
  // gallery underneath so the user lands in the actual chat (the symmetric
  // case to the lightbox's lb-locate, where the user has decided they want
  // the message context, not just to consume the media).
  $('mp-locate').addEventListener('click', e => {
    e.stopPropagation();
    const idx = _mpCurrentIdx;
    closeMediaPlayer();
    if (idx >= 0) {
      closeGallery();
      goToMessageByIdx(idx);
    }
  });

  // Esc closes the player. Listen at document level but only react when
  // the player is the topmost open overlay (we DON'T want Esc to close
  // both the player and the gallery in one tap).
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (player.classList.contains('open')) {
      closeMediaPlayer();
      // Prevent the existing gallery-Esc handler from also firing on the
      // same keystroke and closing the gallery underneath.
      e.stopPropagation();
    }
  }, true); // capture phase so we beat the gallery's bubble-phase listener
})();

