/* ============================================================
   BOOKMARKS — star/unstar messages, view the saved list
   ============================================================ */

/* What a bookmark keeps about its message (shown in the panel even when the
   message is not on screen). Used by the star and by the import. */
function _bookmarkRecord(msgIdx, added) {
  const m = state.messages[msgIdx];
  const bm = {
    sender: m.sender,
    date: m.date,
    time: m.time,
    text: m.text || '',
    attachment: m.attachment || null,
    preview: graphemeCut(m.text || '', 280) || (m.attachment ? `📎 ${m.attachment}` : ''),
    added,
  };
  // If part of a bundle, store the bundle count for nicer display
  if (state.bundleByMsgIdx && state.bundleByMsgIdx[msgIdx] !== undefined && state.bundleByMsgIdx[msgIdx] !== -1) {
    bm.bundleCount = state.bundles[state.bundleByMsgIdx[msgIdx]].count;
  }
  return bm;
}

/* Every bookmark save: a save the browser refused (a full disk) is said,
   not taken for done — the bookmark then lasts until the chat is closed.
   → true when it is stored (test:review V1). */
async function _bmSave() {
  const ok = await dbPut(state.chatMeta);
  if (ok === false) showCorrToast(t('bookmarks.saveFailed'));
  return ok !== false;
}

async function toggleBookmark(msgIdx) {
  if (msgIdx == null || isNaN(msgIdx)) return;
  if (!state.chatMeta) state.chatMeta = { chatId: state.chatId, displayNames: {}, avatars: {}, bookmarks: {} };
  if (!state.chatMeta.bookmarks) state.chatMeta.bookmarks = {};
  const wasSet = !!state.chatMeta.bookmarks[msgIdx];
  const was = state.chatMeta.bookmarks[msgIdx];
  if (wasSet) {
    delete state.chatMeta.bookmarks[msgIdx];
  } else {
    state.chatMeta.bookmarks[msgIdx] = _bookmarkRecord(msgIdx, Date.now());
  }
  state.chatMeta.lastOpenedAt = Date.now();
  const saved = await _bmSave();
  // Update the rendered row class
  const el = state.messageEls[msgIdx];
  if (el) el.classList.toggle('bookmarked', !wasSet);
  // Un-starring a bookmark that has a note: the note can be put back.
  if (saved && wasSet && was && was.note) _offerBookmarkUndo(msgIdx, was);
}

/* A removed bookmark — and its note, the most precious thing here — can be
   put back from the quiet notice, as every correction can (2026-11-23
   walk-through: × deleted it at once, note and all). Only in the chat that
   was open. */
function _offerBookmarkUndo(idx, record) {
  const gen = state.loadGen;
  showCorrToast(t(record && record.note ? 'bookmarks.removedNote' : 'bookmarks.removed'), async () => {
    if (state.loadGen !== gen || !state.chatMeta) return;
    if (!state.chatMeta.bookmarks) state.chatMeta.bookmarks = {};
    state.chatMeta.bookmarks[idx] = record;
    await _bmSave();
    const row = state.messageEls[idx];
    if (row) row.classList.add('bookmarked');
    if ($('bookmarks').classList.contains('open')) openBookmarks();
  });
}

/* Extract the attachment filename from a bookmark, supporting both new
   bookmarks (with explicit b.attachment) and old ones (preview "📎 file.jpg"). */
function getBookmarkAttachment(b) {
  if (b.attachment) return b.attachment;
  if (b.preview && b.preview.startsWith('📎 ')) return b.preview.slice(2).trim();
  return null;
}

function openBookmarks() {
  const body = $('bm-body');
  body.innerHTML = '';
  const bookmarks = (state.chatMeta && state.chatMeta.bookmarks) || {};
  const ids = Object.keys(bookmarks).map(n => parseInt(n, 10)).filter(n => !isNaN(n));
  // Pick sort order: per-chat preference, falling back to the global default.
  const sortKey = (state.chatMeta && state.chatMeta.bookmarkSort) || 'addedDesc';
  $('bm-sort').value = sortKey;
  ids.sort((a, b) => {
    if (sortKey === 'chatAsc')   return a - b;
    if (sortKey === 'chatDesc')  return b - a;
    const A = bookmarks[a] && bookmarks[a].added || 0;
    const B = bookmarks[b] && bookmarks[b].added || 0;
    if (sortKey === 'addedAsc')  return A - B || (a - b);
    /* default: addedDesc */     return B - A || (b - a);
  });
  $('bm-count').textContent = ids.length === 1
    ? t('bookmarks.countOne', { n: ids.length })
    : t('bookmarks.countMany', { n: ids.length });
  if (ids.length === 0) {
    body.innerHTML = `<div class="bm-empty">${t('bookmarks.empty')}</div>`;
    $('bookmarks').classList.add('open');
    holdFocusIn($('bookmarks'));
    return;
  }
  for (const idx of ids) {
    const b = bookmarks[idx];
    if (!b) continue;
    const card = document.createElement('div');
    card.className = 'bm-item';

    const side = document.createElement('div');
    side.className = 'bm-side';

    // Thumb (only for image/video attachments)
    const attachmentName = getBookmarkAttachment(b);
    let thumbEl = null;
    if (attachmentName) {
      // Zip exports: thumbnails are extracted when the panel shows them.
      const present = hasMedia(attachmentName);
      const setSrc = el => {
        const u = getMediaUrl(attachmentName);
        if (u) el.src = u;
        else getMediaUrlAsync(attachmentName).then(v => { if (v) el.src = v; });
      };
      const ext = (attachmentName.split('.').pop() || '').toLowerCase();
      const isImg = ['jpg','jpeg','png','gif','webp','heic','bmp'].includes(ext);
      const isVid = ['mp4','mov','3gp','webm','m4v','mkv'].includes(ext);
      if (present && isImg) {
        thumbEl = document.createElement('img');
        thumbEl.className = 'bm-thumb';
        setSrc(thumbEl);
        thumbEl.loading = 'lazy';
        thumbEl.alt = '';
        thumbEl.title = t('bookmarks.openLightbox');
        thumbEl.addEventListener('click', e => {
          e.stopPropagation();
          // Hide bookmarks; closeLightbox will reopen via returnTo='bookmarks'.
          closeBookmarks();
          openLightboxFor(attachmentName, { returnTo: 'bookmarks' });
        });
      } else if (present && isVid) {
        thumbEl = document.createElement('div');
        thumbEl.className = 'bm-thumb bm-thumb-video';
        thumbEl.innerHTML = `<video preload="metadata" muted></video><div class="bm-thumb-play">${icon('play')}</div>`;
        setSrc(thumbEl.querySelector('video'));
        thumbEl.title = t('bookmarks.playVideo');
        // The player opens over the panel; closing it leaves the panel as it was
        // (audit BUG-02: the tap did nothing).
        thumbEl.addEventListener('click', e => { e.stopPropagation(); openMediaPlayer(idx); });
      } else if (!present) {
        thumbEl = document.createElement('div');
        thumbEl.className = 'bm-thumb bm-thumb-missing';
        thumbEl.replaceChildren(iconEl('attach'));
        thumbEl.title = t('bookmarks.mediaNotLoaded');
      }
    }

    const content = document.createElement('div');
    content.className = 'bm-content';

    const metaLine = document.createElement('div');
    metaLine.className = 'bm-meta';
    metaLine.textContent = `${getResolvedDisplayName(b.sender) || t('lightbox.system')} · ${formatDate(b.date)} ${formatTime(b.time)}`;
    content.appendChild(metaLine);

    const textLine = document.createElement('div');
    textLine.className = 'bm-text';
    if (b.bundleCount && b.bundleCount > 1) {
      textLine.replaceChildren(iconEl('camera'), document.createTextNode(' ' + t('bookmarks.album', { n: b.bundleCount })));
    } else if (b.text) {
      textLine.textContent = truncateText(b.text, 280);
    } else if (attachmentName) {
      textLine.textContent = displayFileName(attachmentName);
      textLine.style.color = 'var(--text-dim)';
      textLine.style.fontSize = '12px';
    } else {
      textLine.textContent = b.preview || t('bookmarks.media');
    }
    content.appendChild(textLine);

    // Existing note display
    if (b.note) {
      const noteEl = document.createElement('div');
      noteEl.className = 'bm-note';
      noteEl.textContent = b.note;
      noteEl.title = t('bookmarks.editNote');
      noteEl.style.cursor = 'pointer';
      noteEl.addEventListener('click', e => {
        e.stopPropagation();
        showNoteEditor(content, b, idx, b.note);
      });
      content.appendChild(noteEl);
    } else {
      const addBtn = document.createElement('button');
      addBtn.className = 'bm-add-note';
      addBtn.textContent = t('bookmarks.addNote');
      addBtn.addEventListener('click', e => {
        e.stopPropagation();
        addBtn.remove();
        showNoteEditor(content, b, idx, '');
      });
      content.appendChild(addBtn);
    }

    const removeBtn = document.createElement('button');
    removeBtn.className = 'bm-remove';
    removeBtn.title = t('bookmarks.remove');
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', async e => {
      e.stopPropagation();
      const was = state.chatMeta.bookmarks[idx];
      delete state.chatMeta.bookmarks[idx];
      await _bmSave();
      const el = state.messageEls[idx];
      if (el) el.classList.remove('bookmarked');
      openBookmarks();
      _offerBookmarkUndo(idx, was);
    });

    card.appendChild(side);
    if (thumbEl) card.appendChild(thumbEl);
    card.appendChild(content);
    card.appendChild(removeBtn);

    card.addEventListener('click', e => {
      // Don't jump if user clicked on edit controls or thumb (which has its own action)
      if (e.target.closest('.bm-note-editor') || e.target.closest('.bm-add-note') ||
          e.target.classList.contains('bm-note') || e.target.closest('.bm-thumb')) return;
      closeBookmarks();
      goToMessageByIdx(idx);
    });

    body.appendChild(card);
  }
  $('bookmarks').classList.add('open');
  holdFocusIn($('bookmarks'));   // keyboard stays in the panel (audit UI-03)
}

function showNoteEditor(contentEl, bookmark, msgIdx, existingText) {
  // Remove any existing note element + editor
  contentEl.querySelectorAll('.bm-note, .bm-note-editor').forEach(n => n.remove());
  const wrap = document.createElement('div');
  wrap.className = 'bm-note-editor';
  wrap.dataset.ownEsc = '';        // Esc cancels the note, not the panel (06, Esc dispatcher)
  const input = document.createElement('input');
  input.type = 'text';
  input.placeholder = t('bookmarks.notePh');
  input.value = existingText;
  const saveBtn = document.createElement('button');
  saveBtn.textContent = t('btn.save');
  const cancelBtn = document.createElement('button');
  cancelBtn.textContent = t('btn.cancel');
  wrap.appendChild(input);
  wrap.appendChild(saveBtn);
  wrap.appendChild(cancelBtn);
  contentEl.appendChild(wrap);
  input.focus();
  input.select();

  const save = async () => {
    const note = input.value.trim();
    if (note) bookmark.note = note;
    else delete bookmark.note;
    state.chatMeta.bookmarks[msgIdx] = bookmark;
    await _bmSave();
    openBookmarks();
  };
  saveBtn.addEventListener('click', e => { e.stopPropagation(); save(); });
  cancelBtn.addEventListener('click', e => { e.stopPropagation(); openBookmarks(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') save();
    else if (e.key === 'Escape') { e.stopPropagation(); openBookmarks(); }
  });
}

/* Keyboard focus stays in the open panel and goes back where it was (audit UI-03). */
function closeBookmarks() {
  releaseFocusFrom($('bookmarks'));
  $('bookmarks').classList.remove('open');
}
$('bm-close').addEventListener('click', closeBookmarks);
$('bookmarks-btn').addEventListener('click', openBookmarks);
$('bm-sort').addEventListener('change', async e => {
  if (!state.chatMeta) return;
  state.chatMeta.bookmarkSort = e.target.value;
  await _bmSave();
  openBookmarks();
});

/* ---------- Bookmarks: Export to JSON ----------
   Builds a portable JSON file containing each bookmark plus enough message
   context to restore the bookmark after a reset / browser switch. The
   importer matches by (date, time, sender, first ~80 chars of text) which
   is robust against re-indexed message arrays. */
$('bm-export').addEventListener('click', async () => {
  const bookmarks = (state.chatMeta && state.chatMeta.bookmarks) || {};
  const ids = Object.keys(bookmarks).map(n => parseInt(n, 10)).filter(n => !isNaN(n));
  if (!ids.length) {
    showCorrToast(t('bookmarks.exportEmpty'));
    return;
  }
  const out = {
    type: 'whatsapp-chat-viewer-bookmarks',
    version: 1,
    exportedAt: new Date().toISOString(),
    chatName: getResolvedGroupName ? (
      isGroupChat() ? getResolvedGroupName() :
        (getResolvedDisplayName(state.theirName) || state.theirName || t('chooser.untitled'))
    ) : (state.theirName || t('chooser.untitled')),
    bookmarks: ids.map(idx => {
      const m = state.messages[idx];
      const b = bookmarks[idx] || {};
      return {
        idx,                                  // hint, not authoritative
        added: b.added || 0,
        note: b.note || '',
        date: m && m.date,
        time: m && m.time,
        sender: m && m.sender,
        text: m && m.text ? graphemeCut(m.text, 120) : '',
        attachment: m && m.attachment || null,
      };
    }),
  };
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
  const safe = (out.chatName || 'chat').replace(/[^a-z0-9_\u4e00-\u9fa5\-]/gi, '_').slice(0, 60);
  const fn = `${safe}-bookmarks-${new Date().toISOString().slice(0, 10)}.json`;
  await saveBlobAs(blob, fn);
});
$('bm-import').addEventListener('click', () => $('bm-import-input').click());
$('bm-import-input').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const txt = await file.text();
    const data = JSON.parse(txt);
    if (!data || data.type !== 'whatsapp-chat-viewer-bookmarks' || !Array.isArray(data.bookmarks)) {
      showCorrToast(t('bookmarks.importBadFile'));
      return;
    }
    if (!state.chatMeta) state.chatMeta = { chatId: state.chatId, displayNames: {}, avatars: {}, bookmarks: {} };
    if (!state.chatMeta.bookmarks) state.chatMeta.bookmarks = {};
    // Build a quick lookup: for each (date, time, first-80-of-text), record idx.
    const norm = s => (s || '').toString().slice(0, 80).toLowerCase().replace(/\s+/g, ' ').trim();
    const lookup = new Map();
    for (let i = 0; i < state.messages.length; i++) {
      const m = state.messages[i];
      if (m.isSystem) continue;
      const k = `${m.date}|${m.time}|${m.sender || ''}|${norm(m.text)}`;
      lookup.set(k, i);
    }
    let matched = 0, missed = 0;
    for (const b of data.bookmarks) {
      const k = `${b.date}|${b.time}|${b.sender || ''}|${norm(b.text)}`;
      let idx = lookup.get(k);
      if (idx === undefined) {
        // Fallback: match by attachment + date if present
        if (b.attachment) {
          for (let i = 0; i < state.messages.length; i++) {
            const m = state.messages[i];
            if (m.date === b.date && m.attachment === b.attachment) { idx = i; break; }
          }
        }
      }
      if (idx === undefined) { missed++; continue; }
      // Don't blow away an existing bookmark — merge.
      if (!state.chatMeta.bookmarks[idx]) {
        // The whole record, as the star makes it (audit BUG-03: only the
        // date and note were kept, so the panel showed "System ·").
        state.chatMeta.bookmarks[idx] = { ..._bookmarkRecord(idx, b.added || Date.now()), note: b.note || '' };
      } else if (b.note && !state.chatMeta.bookmarks[idx].note) {
        state.chatMeta.bookmarks[idx].note = b.note;
      }
      matched++;
    }
    await _bmSave();
    // Re-render visible bookmarked classes
    for (const idx of Object.keys(state.chatMeta.bookmarks).map(Number)) {
      const el = state.messageEls[idx];
      if (el) el.classList.add('bookmarked');
    }
    openBookmarks();
    showCorrToast(t('bookmarks.importResult', { matched, missed }));
  } catch (err) {
    console.error('Bookmark import failed:', err);
    showCorrToast(t('bookmarks.importBadFile') + ': ' + (err.message || err));
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('bookmarks').classList.contains('open')) closeBookmarks();
});

// "B" shortcut to bookmark the currently-focused / most-visible message
document.addEventListener('keydown', e => {
  if (e.key !== 'b' && e.key !== 'B') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT' || e.target.isContentEditable)) return;
  if (!state.chatArea) return;
  // Not while something covers the chat (L-43: it bookmarked a message
  // hidden behind Memories or the gallery).
  if (OVERLAY_PRIORITY.some(([sel]) => { const el = document.querySelector(sel); return el && el.classList.contains('open'); })) return;
  // Find the message currently most visible in the viewport (something
  // someone said: not a system line, not a hidden copy).
  const rect = state.chatArea.getBoundingClientRect();
  const mid = (rect.top + rect.bottom) / 2;
  const rows = state.chatArea.querySelectorAll('.msg-row[data-msg-idx]:not(.system):not(.bundle-ghost)');
  let best = null, bestDist = Infinity;
  for (const r of rows) {
    const rr = r.getBoundingClientRect();
    const d = Math.abs((rr.top + rr.bottom) / 2 - mid);
    if (d < bestDist) { bestDist = d; best = r; }
  }
  if (best) toggleBookmark(parseInt(best.dataset.msgIdx, 10));
});

