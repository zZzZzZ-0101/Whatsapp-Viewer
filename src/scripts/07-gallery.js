/* ============================================================
   GALLERY — sortable, filterable grid of all media in the chat
   ============================================================ */

let galleryState = { type: 'all', sort: 'newest', layout: 'square', items: [], lastSelIdx: -1 };

function getMediaType(filename) {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  if (['jpg','jpeg','png','gif','webp','heic','bmp'].includes(ext)) {
    return /STICKER/i.test(filename) ? 'sticker' : 'photo';
  }
  if (['mp4','mov','3gp','webm','m4v','avi','mkv'].includes(ext)) return 'video';
  if (['opus','mp3','m4a','aac','amr','wav','ogg','flac'].includes(ext)) return 'audio';
  return 'document';
}

function openGallery() {
  if (!state.messages.length) return;
  // Items are pre-cached in buildIndices()
  $('gallery').classList.add('open');
  renderGallery();
  trapFocus($('gallery'));
}

function closeGallery() {
  releaseFocusFrom($('gallery'));
  $('gallery').classList.remove('open');
  // Clear loaded video/audio elements to free memory
  if (galleryState.moreIO) galleryState.moreIO.disconnect();
  galleryState.groups = null;
  $('gal-body').innerHTML = '';
  const yr = $('gal-years');
  if (yr) { yr.hidden = true; yr.replaceChildren(); }
  // Also exit select-mode if active.
  if (typeof gallerySelection !== 'undefined' && gallerySelection.active) {
    _galToggleSelectMode(false);
  }
}

/* Build the HTML for a single gallery item on demand. Idempotent: returns
   the cached HTML if it was already built. This is called lazily from
   renderGallery and from a background-idle filler, never from the hot
   indexing loop (URL.createObjectURL with thousands of files was the
   thing freezing buildIndices on media-heavy chats). */
function _buildGalleryItemHTML(it) {
  if (it.html) return it.html;
  const i = it.msgIdx;
  const type = it.type;
  // Zip-backed media has no URL until it is extracted; those tiles get
  // data-lazy and are filled in as they scroll into view (_hydrateGallery).
  const present = hasMedia(it.filename);
  // Every tile gets its URL only as it nears the viewport (_hydrateGallery):
  // a URL per file up front cost ~1.6 s at 7,400 files (stress X5).
  const srcAttr = present ? 'data-lazy="1"' : '';
  const fn = escapeHtml(it.filename);
  let inner = '';
  if (type === 'photo' || type === 'sticker') {
    inner = `<img ${srcAttr} loading="lazy" alt="" data-idx="${i}" data-fname="${fn}" class="gal-clickable" />`;
    if (type === 'sticker') inner += `<div class="gal-badge">${escapeHtml(t('gallery.badgeSticker'))}</div>`;
  } else if (type === 'video') {
    inner = `<video ${srcAttr} preload="metadata" muted data-idx="${i}" data-fname="${fn}" class="gal-clickable"></video><div class="gal-badge">${icon('play')} ${escapeHtml(t('gallery.badgeVideo'))}</div>`;
  } else if (type === 'audio') {
    inner = `<div class="gal-icon gal-clickable" data-idx="${i}">${icon('music')}</div><div class="gal-fname">${escapeHtml(it.filename)}</div>`;
  } else {
    inner = `<div class="gal-icon gal-clickable" data-idx="${i}">${icon('attach')}</div><div class="gal-fname">${escapeHtml(it.filename)}</div>`;
  }
  it.html = `<div class="gal-item ${type === 'audio' ? 'audio-item' : (!present ? 'doc-item' : '')}">${inner}</div>`;
  return it.html;
}

/* Justified row packing (Flickr / Google Photos style).
   Greedy O(T) pass per .gal-grid: packs tiles into rows targeting
   `targetH` px height while preserving each photo's true aspect ratio
   (from _mediaShape or loaded naturalWidth/naturalHeight, fallback 4:3).
   Full rows scale evenly to fill the exact container width; trailing
   incomplete rows keep `targetH` so single photos aren't stretched huge. */
function _layoutJustifiedGrid(grid) {
  if (!grid || galleryState.layout !== 'justified') return;
  const items = Array.from(grid.children);
  if (!items.length) return;
  const W = grid.clientWidth;
  if (!(W > 40)) return;
  const GAP = 6;
  const targetH = W < 520 ? 132 : 176;
  let row = [];
  let sumR = 0;

  const flush = (isLast) => {
    if (!row.length) return;
    const avail = Math.max(40, W - GAP * (row.length - 1));
    let h = isLast ? Math.min(targetH, avail / Math.max(0.1, sumR)) : (avail / sumR);
    h = Math.max(88, Math.min(targetH * 1.45, h));
    for (const entry of row) {
      entry.el.style.height = Math.round(h) + 'px';
      entry.el.style.width = Math.max(56, Math.round(h * entry.ar)) + 'px';
    }
    row = [];
    sumR = 0;
  };

  for (const el of items) {
    let ar = 1;
    const media = el.querySelector('img, video');
    if (media) {
      const fn = (media.dataset.fname || '').toLowerCase();
      const sh = fn && typeof _mediaShape !== 'undefined' ? _mediaShape.get(fn) : null;
      if (sh && sh.w > 0 && sh.h > 0) ar = sh.w / sh.h;
      else if (media.naturalWidth > 0 && media.naturalHeight > 0) ar = media.naturalWidth / media.naturalHeight;
      else if (media.videoWidth > 0 && media.videoHeight > 0) ar = media.videoWidth / media.videoHeight;
      else ar = 4 / 3;
    }
    ar = Math.max(0.45, Math.min(2.6, ar));
    row.push({ el, ar });
    sumR += ar;
    const rowWidth = sumR * targetH + GAP * (row.length - 1);
    if (rowWidth >= W * 0.92) flush(false);
  }
  flush(true);
}

function _layoutAllJustified() {
  const root = $('gallery');
  if (!root || !root.classList.contains('open')) return;
  const grids = $('gal-body').querySelectorAll('.gal-grid');
  if (galleryState.layout === 'justified') {
    grids.forEach(_layoutJustifiedGrid);
  } else {
    grids.forEach(g => {
      for (const el of g.children) {
        el.style.width = '';
        el.style.height = '';
      }
    });
  }
}

function _renderGalleryYears(groups) {
  const bar = $('gal-years');
  if (!bar) return;
  if (galleryState.sort === 'type' || !groups || !groups.length) {
    bar.hidden = true;
    bar.replaceChildren();
    return;
  }
  const seen = new Map(); // year -> first group index
  for (let i = 0; i < groups.length; i++) {
    const p = groups[i].date ? dateParts(groups[i].date) : null;
    if (!p || !p[0]) continue;
    if (!seen.has(p[0])) seen.set(p[0], i);
  }
  if (seen.size < 2) {
    bar.hidden = true;
    bar.replaceChildren();
    return;
  }
  bar.setAttribute('aria-label', t('gallery.yearsLabel'));
  const frag = document.createDocumentFragment();
  for (const [yr, gIdx] of seen) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gal-year-btn';
    b.dataset.year = String(yr);
    b.textContent = String(yr);
    b.addEventListener('click', () => {
      bar.querySelectorAll('.gal-year-btn').forEach(x => x.classList.toggle('active', x === b));
      _jumpToGalleryGroup(gIdx);
    });
    frag.appendChild(b);
  }
  bar.replaceChildren(frag);
  bar.hidden = false;
}

function _jumpToGalleryGroup(targetGroupIdx) {
  const body = $('gal-body');
  if (!body || !galleryState.groups) return;
  while (galleryState.gi <= targetGroupIdx && galleryState.gi < galleryState.groups.length) {
    _galAppendBatch(body);
  }
  const target = body.querySelector(`.gal-date-group[data-gidx="${targetGroupIdx}"]`);
  if (target) target.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

function renderGallery() {
  const body = $('gal-body');
  let items = galleryState.items;
  if (galleryState.type !== 'all') items = items.filter(x => x.type === galleryState.type);
  
  if (galleryState.sort === 'newest') items = [...items].sort((a, b) => b.ts - a.ts || b.msgIdx - a.msgIdx);
  else if (galleryState.sort === 'oldest') items = [...items].sort((a, b) => a.ts - b.ts || a.msgIdx - b.msgIdx);
  
  $('gal-count').textContent = t(items.length === 1 ? 'gallery.countOne' : 'gallery.count', { n: items.length.toLocaleString() });

  if (items.length === 0) {
    body.innerHTML = `<div class="gal-empty">${escapeHtml(t('gallery.empty'))}</div>`;
    _renderGalleryYears([]);
    return;
  }

  // Groups (a day, or a type) → tiles, built in batches of GAL_BATCH as the
  // reader scrolls (a sentinel at the end asks for the next batch). Opening
  // costs O(batch), not O(all media): 7,400 tiles took 1.6 s in one go.
  const groups = [];
  if (galleryState.sort === 'type') {
    const by = {};
    for (const it of items) (by[it.type] || (by[it.type] = [])).push(it);
    for (const ty of ['photo', 'video', 'sticker', 'audio', 'document']) {
      if (!by[ty]) continue;
      by[ty].sort((a, b) => b.ts - a.ts || b.msgIdx - a.msgIdx);
      groups.push({ label: `${typeLabel(ty)} · ${by[ty].length.toLocaleString()}`, items: by[ty] });
    }
  } else {
    for (const it of items) {
      const g = groups[groups.length - 1];
      if (g && g.date === it.date) g.items.push(it);
      else groups.push({ date: it.date, label: formatDate(it.date), items: [it] });
    }
  }
  galleryState.groups = groups;
  galleryState.gi = 0; galleryState.ii = 0;
  galleryState.lastSelIdx = -1;
  _renderGalleryYears(groups);
  body.replaceChildren();
  _galAppendBatch(body);
}
const GAL_BATCH = 240;
function _galAppendBatch(body) {
  const gs = galleryState.groups;
  if (!gs) return;
  const old = body.querySelector('.gal-sentinel');
  if (old) old.remove();
  let budget = GAL_BATCH;
  const touchedGrids = new Set();
  while (budget > 0 && galleryState.gi < gs.length) {
    const gIdx = galleryState.gi;
    const g = gs[gIdx];
    const take = g.items.slice(galleryState.ii, galleryState.ii + budget);
    let tiles = '';
    for (const it of take) tiles += _buildGalleryItemHTML(it);
    if (galleryState.ii === 0) {
      body.insertAdjacentHTML('beforeend', `<div class="gal-date-group" data-gidx="${gIdx}"><div class="gal-date-label">${escapeHtml(g.label)}</div><div class="gal-grid">${tiles}</div></div>`);
    } else {
      const grids = body.querySelectorAll('.gal-grid');
      grids[grids.length - 1].insertAdjacentHTML('beforeend', tiles);
    }
    const gridsNow = body.querySelectorAll('.gal-grid');
    if (gridsNow.length) touchedGrids.add(gridsNow[gridsNow.length - 1]);
    budget -= take.length;
    galleryState.ii += take.length;
    if (galleryState.ii >= g.items.length) { galleryState.gi++; galleryState.ii = 0; }
  }
  // Tiles built now show the current selection.
  if (gallerySelection.active && gallerySelection.set.size) {
    body.querySelectorAll('.gal-clickable:not(.gal-selected)').forEach(el => { if (gallerySelection.set.has(parseInt(el.dataset.idx, 10))) el.classList.add('gal-selected'); });
  }
  if (galleryState.layout === 'justified') {
    touchedGrids.forEach(_layoutJustifiedGrid);
  }
  _hydrateGallery(body);
  if (galleryState.gi < gs.length) {
    const sentinel = _corrEl('div', 'gal-sentinel');
    body.appendChild(sentinel);
    if (!('IntersectionObserver' in window)) { _galAppendBatch(body); return; }
    if (galleryState.moreIO) galleryState.moreIO.disconnect();
    galleryState.moreIO = new IntersectionObserver(es => {
      if (es.some(e => e.isIntersecting)) { galleryState.moreIO.disconnect(); _galAppendBatch(body); }
    }, { root: body, rootMargin: '1200px 0px' });
    galleryState.moreIO.observe(sentinel);
  }
}

/* Fill gallery tiles as they near the viewport, so opening the gallery
   creates URLs for (and, for a zip, extracts) only what is looked at. */
function _hydrateGallery(body) {
  if (galleryState.io) galleryState.io.disconnect();
  const lazy = body.querySelectorAll('[data-lazy="1"]');
  if (!lazy.length) return;
  const fill = el => {
    el.removeAttribute('data-lazy');
    // Grid tiles show the small cached preview (27), not the full photo.
    getPreviewUrl(el.dataset.fname).then(url => {
      if (url) {
        if (galleryState.layout === 'justified' && el.tagName === 'IMG') {
          el.addEventListener('load', () => {
            if (el.naturalWidth && el.naturalHeight && typeof _rememberShape === 'function') {
              _rememberShape(el.dataset.fname, el.naturalWidth, el.naturalHeight);
            }
            const grid = el.closest('.gal-grid');
            if (grid) _layoutJustifiedGrid(grid);
          }, { once: true });
        }
        el.src = url;
      } else el.closest('.gal-item') && el.closest('.gal-item').classList.add('doc-item');
    });
  };
  if (!('IntersectionObserver' in window)) { lazy.forEach(fill); return; }
  galleryState.io = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      galleryState.io.unobserve(e.target);
      fill(e.target);
    }
  }, { root: body, rootMargin: '600px 0px' });
  lazy.forEach(el => galleryState.io.observe(el));
}

function typeLabel(type) {
  const key = { photo: 'gallery.photos', video: 'gallery.videos', sticker: 'gallery.stickers', audio: 'gallery.audio', document: 'gallery.docs' }[type];
  return key ? t(key) : type;
}

/* ---------- Gallery: multi-select & bulk-download ----------
   The user enters select mode via the "Select" button; tiles become
   click-to-toggle. The download button packs the selected media into a
   STORE zip with the built-in writer (buildStoreZip) and saves it with
   showSaveFilePicker or a fallback download. */
const gallerySelection = {
  active: false,
  set: new Set(),     // set of msgIdx
  filenames: new Map(), // msgIdx → filename (cached for rebuilding the zip)
};
function _galRefreshSelectionUI() {
  const n = gallerySelection.set.size;
  const dl = $('gal-download-zip');
  if (!dl) return;
  $('gal-dl-count').textContent = String(n);
  dl.disabled = (n === 0);
}
function _galToggleSelectMode(on) {
  gallerySelection.active = !!on;
  galleryState.lastSelIdx = -1;
  const root = $('gallery');
  root.classList.toggle('select-mode', !!on);
  gallerySelection.set.clear();
  gallerySelection.filenames.clear();
  // Toggle button visibility
  $('gal-select-btn').style.display = on ? 'none' : '';
  $('gal-select-all').style.display = on ? '' : 'none';
  $('gal-select-clear').style.display = on ? '' : 'none';
  $('gal-download-zip').style.display = on ? '' : 'none';
  $('gal-select-cancel').style.display = on ? '' : 'none';
  _galRefreshSelectionUI();
  // Refresh the body so .gal-selected classes (if any) re-apply.
  // We don't need a full re-render — just remove stale .gal-selected.
  document.querySelectorAll('.gal-clickable.gal-selected').forEach(el => el.classList.remove('gal-selected'));
}
function _galToggleTileSelection(target, msgIdx, filename, shiftKey) {
  if (shiftKey && galleryState.lastSelIdx >= 0 && galleryState.groups) {
    // Shift+Click range selection across displayed gallery order. O(N_visible).
    const flat = [];
    for (const g of galleryState.groups) for (const it of g.items) flat.push(it);
    const a = flat.findIndex(it => it.msgIdx === galleryState.lastSelIdx);
    const b = flat.findIndex(it => it.msgIdx === msgIdx);
    if (a >= 0 && b >= 0) {
      const lo = Math.min(a, b), hi = Math.max(a, b);
      for (let k = lo; k <= hi; k++) {
        const it = flat[k];
        gallerySelection.set.add(it.msgIdx);
        gallerySelection.filenames.set(it.msgIdx, it.filename);
      }
      document.querySelectorAll('.gal-clickable').forEach(el => {
        const i = parseInt(el.dataset.idx, 10);
        if (gallerySelection.set.has(i)) el.classList.add('gal-selected');
      });
      galleryState.lastSelIdx = msgIdx;
      _galRefreshSelectionUI();
      return;
    }
  }
  if (gallerySelection.set.has(msgIdx)) {
    gallerySelection.set.delete(msgIdx);
    gallerySelection.filenames.delete(msgIdx);
    target.classList.remove('gal-selected');
  } else {
    gallerySelection.set.add(msgIdx);
    gallerySelection.filenames.set(msgIdx, filename);
    target.classList.add('gal-selected');
  }
  galleryState.lastSelIdx = msgIdx;
  _galRefreshSelectionUI();
}
function _currentVisibleGalleryItems() {
  // Mirror renderGallery's filter logic to know which items the user is
  // looking at — that's what "Select all" should pick.
  let items = galleryState.items;
  if (galleryState.type !== 'all') items = items.filter(x => x.type === galleryState.type);
  return items;
}
async function _galDownloadSelectedAsZip() {
  const n = gallerySelection.set.size;
  if (!n) return;
  // Build the overlay
  const overlay = document.createElement('div');
  overlay.className = 'gal-zip-overlay';
  overlay.innerHTML = `<div class="gal-zip-overlay-card">
    <div class="lbl" id="zip-lbl">${escapeHtml(t('gallery.zipPreparing', { n }))}</div>
    <div class="bar"><div id="zip-bar"></div></div>
  </div>`;
  document.body.appendChild(overlay);
  const setProgress = (done, total, label) => {
    const lbl = overlay.querySelector('#zip-lbl');
    const bar = overlay.querySelector('#zip-bar');
    if (lbl) lbl.textContent = label || t('gallery.zipPacking', { done, total });
    if (bar) bar.style.width = (total ? (done/total)*100 : 0) + '%';
  };
  try {
    const idxs = Array.from(gallerySelection.set);
    // Sort by msgIdx so files appear in chronological order inside the zip.
    idxs.sort((a, b) => a - b);
    let done = 0;
    const nameCounts = new Map();  // collision avoidance
    const files = [];
    for (const idx of idxs) {
      const filename = gallerySelection.filenames.get(idx);
      // Zip exports: extracted here if the tile was never opened.
      const blob = filename ? await getMediaBlob(filename) : null;
      done++;
      if (done % 25 === 0) {
        setProgress(done, idxs.length);
        await new Promise(r => setTimeout(r, 0));
      }
      if (!blob) continue;
      // Ensure unique names by suffixing a number on collision.
      const shown = displayFileName(filename);
      let outName = shown;
      const c = (nameCounts.get(shown) || 0) + 1;
      nameCounts.set(shown, c);
      if (c > 1) {
        const dot = filename.lastIndexOf('.');
        outName = dot > 0
          ? `${filename.slice(0, dot)}_${c}${filename.slice(dot)}`
          : `${filename}_${c}`;
      }
      files.push({ name: outName, blob });
    }
    // STORE: photos and videos are already compressed; deflating them again
    // would cost CPU for ~0 % gain. The progress shown is the CRC pass.
    const zipBlob = await buildStoreZip(files, (n, total) =>
      setProgress(n, total, t('gallery.zipCompressing', { pct: Math.round(n / total * 100) })));
    // Save via the same helper used by single-file downloads
    const chatName = (state.chatMeta && state.chatMeta.groupName)
      || (state.chatMeta && state.chatMeta.displayNames && state.theirName && state.chatMeta.displayNames[state.theirName])
      || state.theirName || 'chat';
    const safe = chatName.replace(/[^a-z0-9_\u4e00-\u9fa5\-]/gi, '_').slice(0, 60);
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `${safe}-media-${stamp}.zip`;
    await saveBlobAs(zipBlob, filename);
  } catch (err) {
    console.error('Bulk download failed:', err);
    showCorrToast(t('alert.downloadFailed', { msg: err && err.message ? err.message : String(err) }));
  } finally {
    overlay.remove();
    _galToggleSelectMode(false);
  }
}

// Global Event Delegation for Gallery items
$('gal-body').addEventListener('click', e => {
  const target = e.target.closest('.gal-clickable');
  if (!target) return;
  const idx = parseInt(target.dataset.idx, 10);
  const msg = state.messages[idx];
  if (!msg || !msg.attachment) return;

  // In select-mode, click toggles selection instead of opening media.
  if (gallerySelection.active) {
    e.preventDefault();
    e.stopPropagation();
    _galToggleTileSelection(target, idx, msg.attachment, e.shiftKey);
    return;
  }

  const type = getMediaType(msg.attachment);
  if (type === 'photo' || type === 'sticker') {
    // Hide gallery so its grid doesn't bleed through the lightbox; closeLightbox
    // will reopen it via the returnTo='gallery' contract.
    $('gallery').classList.remove('open');
    openLightboxFor(msg.attachment, { returnTo: 'gallery' });
  } else if (type === 'document') {
    getMediaUrlAsync(msg.attachment).then(url => {
      if (!url) return;
      const a = document.createElement('a');
      a.href = url; a.download = displayFileName(msg.attachment);
      document.body.appendChild(a); a.click(); a.remove();
    });
  } else if (type === 'video' || type === 'audio') {
    // Open the in-place media player WITHOUT closing the gallery. The
    // player sits on top of the gallery at a higher z-index, so when the
    // user closes it they drop straight back into the same gallery scroll
    // position — no jarring jump-to-chat detour for "I just wanted to
    // watch this video" interactions.
    openMediaPlayer(idx);
  } else {
    // Unknown type — fall back to navigating to the message in chat.
    closeGallery();
    goToMessageByIdx(idx);
  }
});

// Wire up the select-mode buttons (idempotent — guard against double-wiring).
if (!$('gal-select-btn')._wired) {
  $('gal-select-btn')._wired = true;
  $('gal-select-btn').addEventListener('click', () => _galToggleSelectMode(true));
  $('gal-select-cancel').addEventListener('click', () => _galToggleSelectMode(false));
  $('gal-select-clear').addEventListener('click', () => {
    gallerySelection.set.clear();
    gallerySelection.filenames.clear();
    document.querySelectorAll('.gal-clickable.gal-selected').forEach(el => el.classList.remove('gal-selected'));
    _galRefreshSelectionUI();
  });
  $('gal-select-all').addEventListener('click', () => {
    const items = _currentVisibleGalleryItems();
    for (const it of items) {
      if (!gallerySelection.set.has(it.msgIdx)) {
        gallerySelection.set.add(it.msgIdx);
        const m = state.messages[it.msgIdx];
        if (m && m.attachment) gallerySelection.filenames.set(it.msgIdx, m.attachment);
      }
    }
    document.querySelectorAll('.gal-clickable').forEach(el => {
      const i = parseInt(el.dataset.idx, 10);
      if (gallerySelection.set.has(i)) el.classList.add('gal-selected');
    });
    _galRefreshSelectionUI();
  });
  $('gal-download-zip').addEventListener('click', _galDownloadSelectedAsZip);
}

async function goToMessageByIdx(idx) {
  // Rewind cards, bookmark taps, reply-quote taps, and "locate" all enter
  // here. They go through navigateTo so they serialize with search-result
  // clicks and timeline jumps — preventing the concurrent-DOM-wipe race
  // that blanks the chat under rapid clicks.
  await navigateTo(idx);
}

/* Position strip: shows the date and a snippet of the message currently
   at the top of the chat viewport. Updated on every scroll. Permanently
   visible while a chat is open.

   Performance: with 100k+ messages we can have 500+ date dividers, and
   reading offsetTop forces layout. So we cache (offsetTop, text) once per
   render pass and invalidate when the DOM changes (chunk load / trim /
   window jump). The lookup is a binary search over the cached list.
   For the "top-visible message", we scan rendered .msg-row elements
   forward from a binary-searched lower bound until we find one whose
   bottom edge is past scrollTop. */
const dividerCache = { list: null, dirty: true };
const messageTopCache = { list: null, dirty: true, sh: -1, w: -1 };
function invalidateDividerCache() { dividerCache.dirty = true; messageTopCache.dirty = true; }
/* The offsets go stale without any row being added or removed: a photo
   decodes and grows, the emoji font arrives, a long message unfolds, the
   chat gets narrower (This day, immersive, a window resize) and text
   rewraps. Each of those changes the content's height or the chat's width,
   so the caches remember both and are refilled when either differs —
   2026-11-25: after a jump next to an album, "where am I", the timeline
   thumb and This day read a row 338 messages away. O(1) per check (the
   layout is already up to date on these paths). */
function checkPositionCaches() {
  const ca = state.chatArea;
  if (!ca) return;
  if (ca.scrollHeight !== messageTopCache.sh || ca.clientWidth !== messageTopCache.w) invalidateDividerCache();
}
function refreshDividerCache() {
  const chatArea = state.chatArea;
  if (!chatArea) { dividerCache.list = []; dividerCache.dirty = false; return; }
  const els = chatArea.querySelectorAll('.date-divider');
  const list = new Array(els.length);
  for (let i = 0; i < els.length; i++) {
    list[i] = { top: els[i].offsetTop, text: els[i].textContent.trim(), dateAttr: els[i].dataset.date || '' };
  }
  dividerCache.list = list;
  dividerCache.dirty = false;
}
function refreshMessageTopCache() {
  const chatArea = state.chatArea;
  if (!chatArea) { messageTopCache.list = []; messageTopCache.dirty = false; return; }
  // We only need rows that have a msgIdx (not date dividers), and only rows
  // that take space: an album's other photos and hidden copies are
  // display:none (offsetTop 0), which broke the sorted order the binary
  // searches rely on — "where am I" jumped by hundreds of messages (audit
  // BUG-01, 2026-10-17).
  const rows = chatArea.querySelectorAll('.msg-row[data-msg-idx]:not(.bundle-ghost)');
  const list = new Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const idx = parseInt(r.dataset.msgIdx, 10);
    list[i] = { top: r.offsetTop, height: r.offsetHeight, idx };
  }
  messageTopCache.list = list;
  messageTopCache.dirty = false;
  messageTopCache.sh = chatArea.scrollHeight;
  messageTopCache.w = chatArea.clientWidth;
}

/* One line for a message in the "where am I" strip. Media are named as
   WhatsApp names them — "📷 Photo", "🎤 Voice message" — with the caption
   when there is one; only a document keeps its file name (2026-11-23
   walk-through: the strip read "📎 00000002-AUDIO-2023-09-0…"). */
function positionPreview(m) {
  if (m.isDeleted) {
    return (m.deletedBy === state.myName) ? t('msg.deletedYou') :
           (m.deletedBy ? t('msg.deletedBy', { name: getResolvedDisplayName(m.deletedBy) || m.deletedBy }) : t('msg.deletedSomeone'));
  }
  const kind = kindPreview(m);
  if (kind) return kind;
  const caption = (m.text || '').replace(/\s+/g, ' ').trim();
  if (m.attachment) {
    const f = m.attachment, name = displayFileName(f);
    const [icon, key] = /STICKER/i.test(f) ? ['✨', 'ps.sticker']
      : /\.gif$|GIF/i.test(f) ? ['🎞️', 'ps.gif']
      : isImageExt(f) ? ['📷', 'ps.photo']
      : isVideoExt(f) ? ['🎬', 'ps.video']
      : isAudioExt(f) ? ['🎤', /AUDIO|PTT|voice/i.test(f) ? 'ps.voice' : 'ps.audio']
      : ['📄', null];
    return `${icon} ` + (caption || (key ? t(key) : name));
  }
  return caption;
}
function updateScrollDateIndicator() {
  const chatArea = state.chatArea;
  if (!chatArea) return;
  checkPositionCaches();
  if (dividerCache.dirty || !dividerCache.list) refreshDividerCache();
  if (messageTopCache.dirty || !messageTopCache.list) refreshMessageTopCache();
  const divList = dividerCache.list;
  const msgList = messageTopCache.list;
  const scrollTop = chatArea.scrollTop;
  // Here, before the strip, the river and This day write to the page: its reads
  // cost nothing now and would force a second layout after them (R2b, profiled).
  markReaderPlace();
  // Date: last divider with top <= scrollTop + offset (binary search).
  const dateTarget = scrollTop + 40;
  let lo = 0, hi = divList.length - 1, dateIdx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (divList[mid].top <= dateTarget) { dateIdx = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  const dateText = dateIdx >= 0 ? divList[dateIdx].text : (divList[0] ? divList[0].text : '');
  // Top-visible message: first .msg-row whose top is >= scrollTop (or whose
  // bottom is past scrollTop). Binary search for first row with top >= scrollTop,
  // then back off one if the previous row spans across scrollTop.
  let topMsgIdx = -1;
  if (msgList.length) {
    lo = 0; hi = msgList.length - 1;
    let firstGE = msgList.length;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (msgList[mid].top >= scrollTop) { firstGE = mid; hi = mid - 1; }
      else lo = mid + 1;
    }
    // Prefer the message that straddles the top edge if any
    let pick = firstGE;
    if (firstGE > 0) {
      const prev = msgList[firstGE - 1];
      if (prev.top + prev.height > scrollTop) pick = firstGE - 1;
    }
    if (pick >= msgList.length) pick = msgList.length - 1;
    topMsgIdx = msgList[pick] ? msgList[pick].idx : -1;
  }
  // Compose the strip
  const dateEl = $('ps-date');
  const msgEl = $('ps-msg');
  if (dateEl) dateEl.textContent = dateText || '—';
  if (msgEl) {
    if (topMsgIdx >= 0 && state.messages[topMsgIdx]) {
      const m = state.messages[topMsgIdx];
      const senderName = getResolvedDisplayName(m.sender) || m.sender || '';
      let preview = positionPreview(m);
      // Truncate
      if (preview.length > 120) preview = graphemeCut(preview, 117) + '…';
      msgEl.innerHTML = preview
        ? (senderName ? `<span class="ps-msg-sender">${escapeHtml(senderName)}:</span>` : '') + escapeHtml(preview)
        : `<span class="ps-msg-empty">—</span>`;
    } else {
      msgEl.innerHTML = '<span class="ps-msg-empty">—</span>';
    }
  }
  // The time river and This day follow the reader (33).
  if (topMsgIdx >= 0) { riverFollow(topMsgIdx); noteReadingPlace(topMsgIdx); }
  dayFollow();
}

/* Show the position strip when a chat is loaded; hide on reset. */
function setPositionStripVisible(v) {
  const s = $('position-strip');
  if (!s) return;
  s.classList.toggle('visible', !!v);
}

$('gal-close').addEventListener('click', closeGallery);
$('gal-filter').addEventListener('click', e => {
  const btn = e.target.closest('button[data-type]');
  if (!btn) return;
  galleryState.type = btn.dataset.type;
  $('gal-filter').querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
  renderGallery();
});
$('gal-sort').addEventListener('change', e => {
  galleryState.sort = e.target.value;
  renderGallery();
});
if ($('gal-layout-btn') && !$('gal-layout-btn')._wired) {
  const lb = $('gal-layout-btn');
  lb._wired = true;
  lb.addEventListener('click', () => {
    const next = galleryState.layout === 'justified' ? 'square' : 'justified';
    galleryState.layout = next;
    const isJust = next === 'justified';
    $('gallery').classList.toggle('gal-justified', isJust);
    lb.setAttribute('aria-pressed', isJust ? 'true' : 'false');
    const use = lb.querySelector('use');
    if (use) use.setAttribute('href', isJust ? '#i-layout-grid' : '#i-layout-rows');
    const sp = lb.querySelector('span');
    if (sp) sp.textContent = t(isJust ? 'gallery.square' : 'gallery.justified');
    _layoutAllJustified();
  });
}
if (window.ResizeObserver && $('gal-body')) {
  let _galLastW = -1;
  new ResizeObserver(entries => {
    const w = Math.round(entries[0].contentRect.width);
    if (w === _galLastW) return;
    _galLastW = w;
    if (galleryState.layout === 'justified') _layoutAllJustified();
  }).observe($('gal-body'));
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('gallery').classList.contains('open')) closeGallery();
});

/* ---------- Gallery: arrow-key navigation between tiles ----------
   Pairs with the lightbox's arrow-key behaviour so keyboard users can
   traverse the gallery grid without a mouse. No markup changes — tiles
   are made focusable on demand (we set tabIndex just before focusing).

   The column count is computed live from offsetTop: count how many tiles
   share the same .offsetTop as tile[0]. Works for any responsive grid
   width because we re-measure on every key press. Tiles can sit in
   multiple .gal-grid sections (one per date group), but they share the
   same grid-template-columns rule so the first-row count is global.

   First arrow press focuses tile 0 instead of moving — no surprise
   scroll-into-view when the gallery just opened. */
let _galFocusedTile = null;

function _galTiles() {
  return Array.from($('gal-body').querySelectorAll('.gal-clickable'));
}

function _galCols(tiles) {
  if (tiles.length < 2) return 1;
  const firstTop = tiles[0].offsetTop;
  let cols = 1;
  for (let i = 1; i < tiles.length; i++) {
    // Tolerance of 2px to absorb sub-pixel rounding from the grid.
    if (Math.abs(tiles[i].offsetTop - firstTop) > 2) break;
    cols++;
  }
  return cols;
}

function _galFocusTileAt(idx, tiles) {
  if (!tiles.length) return;
  const clamped = Math.max(0, Math.min(tiles.length - 1, idx));
  const el = tiles[clamped];
  if (!el) return;
  el.tabIndex = -1;
  el.focus({ preventScroll: false });
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  _galFocusedTile = el;
}

document.addEventListener('keydown', e => {
  const gallery = $('gallery');
  if (!gallery || !gallery.classList.contains('open')) return;
  // In select-mode the same keys do other things (space toggles selection
  // in some pickers etc.); leave that mode alone.
  if (gallerySelection.active) return;
  // Don't steal arrow keys from form controls (sort dropdown, future search).
  const ae = document.activeElement;
  if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;

  const key = e.key;
  if (key !== 'ArrowLeft' && key !== 'ArrowRight'
   && key !== 'ArrowUp'   && key !== 'ArrowDown'
   && key !== 'Enter')    return;

  const tiles = _galTiles();
  if (!tiles.length) return;

  // Validate cached focus — tile may have been removed by a filter change.
  let cur = _galFocusedTile ? tiles.indexOf(_galFocusedTile) : -1;
  if (cur < 0) {
    // First arrow press in this session OR previous focused tile was
    // removed by re-render. Anchor at tile 0 without moving further.
    e.preventDefault();
    _galFocusTileAt(0, tiles);
    return;
  }

  e.preventDefault();
  if (key === 'Enter') {
    tiles[cur].click();
    return;
  }
  if (key === 'ArrowLeft')  _galFocusTileAt(cur - 1, tiles);
  if (key === 'ArrowRight') _galFocusTileAt(cur + 1, tiles);
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const cols = _galCols(tiles);
    _galFocusTileAt(key === 'ArrowDown' ? cur + cols : cur - cols, tiles);
  }
});

// Reset focus tracker when the gallery's contents change so a stale ref
// can't survive a filter/sort switch.
['gal-filter', 'gal-sort'].forEach(id => {
  const el = $(id);
  if (el) el.addEventListener('click', () => { _galFocusedTile = null; });
  if (el && el.tagName === 'SELECT') el.addEventListener('change', () => { _galFocusedTile = null; });
});

