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
  if (saved && !wasSet && typeof noteBackupChange === 'function') noteBackupChange();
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

/* Bookmark search & #tag filtering (P2 #10). Tags are extracted automatically
   from #tag tokens in bookmark notes — no schema change required. */
const _bmFilter = { chatId: null, query: '', tag: '' };
function _extractBookmarkTags(note) {
  if (!note) return [];
  const out = [], seen = new Set();
  const re = /#([\p{L}\p{N}_-]{1,32})/gu;
  let m;
  while ((m = re.exec(note))) {
    const tag = m[1].toLowerCase();
    if (!seen.has(tag)) { seen.add(tag); out.push(tag); }
  }
  return out;
}
function _bmFold(s) {
  if (!s) return '';
  return typeof searchFold === 'function' ? searchFold(String(s)) : String(s).toLowerCase();
}
function _getBookmarksView() {
  const bookmarks = (state.chatMeta && state.chatMeta.bookmarks) || {};
  const allIds = Object.keys(bookmarks).map(n => parseInt(n, 10)).filter(n => !isNaN(n) && bookmarks[n]);
  const sortKey = (state.chatMeta && state.chatMeta.bookmarkSort) || 'addedDesc';
  allIds.sort((a, b) => {
    if (sortKey === 'chatAsc')   return a - b;
    if (sortKey === 'chatDesc')  return b - a;
    const A = bookmarks[a] && bookmarks[a].added || 0;
    const B = bookmarks[b] && bookmarks[b].added || 0;
    if (sortKey === 'addedAsc')  return A - B || (a - b);
    /* default: addedDesc */     return B - A || (b - a);
  });
  const tagCounts = new Map();
  for (const idx of allIds) {
    for (const tag of _extractBookmarkTags(bookmarks[idx].note)) {
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    }
  }
  if (_bmFilter.tag && !tagCounts.has(_bmFilter.tag)) _bmFilter.tag = '';
  const qFold = _bmFold((_bmFilter.query || '').trim());
  const visibleIds = allIds.filter(idx => {
    const b = bookmarks[idx];
    if (_bmFilter.tag) {
      const tags = _extractBookmarkTags(b.note);
      if (!tags.includes(_bmFilter.tag)) return false;
    }
    if (qFold) {
      const hay = _bmFold([
        b.text, b.note, b.preview,
        getResolvedDisplayName(b.sender), b.sender,
        getBookmarkAttachment(b), formatDate(b.date),
      ].filter(Boolean).join('\n'));
      if (!hay.includes(qFold)) return false;
    }
    return true;
  });
  return { bookmarks, sortKey, allIds, visibleIds, tagCounts };
}

function _renderBookmarksBody() {
  const body = $('bm-body');
  body.innerHTML = '';
  const { bookmarks, sortKey, allIds, visibleIds, tagCounts } = _getBookmarksView();
  $('bm-sort').value = sortKey;
  const filtered = !!(_bmFilter.tag || (_bmFilter.query || '').trim());
  $('bm-count').textContent = filtered
    ? `${visibleIds.length.toLocaleString()} / ${allIds.length.toLocaleString()}`
    : (allIds.length === 1
      ? t('bookmarks.countOne', { n: allIds.length })
      : t('bookmarks.countMany', { n: allIds.length }));

  const filterBar = $('bm-filter-bar');
  if (filterBar) filterBar.hidden = allIds.length === 0;
  const tagsRow = $('bm-tags');
  if (tagsRow) {
    tagsRow.replaceChildren();
    if (tagCounts.size > 0) {
      tagsRow.hidden = false;
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'bm-tag-btn' + (!_bmFilter.tag ? ' active' : '');
      allBtn.setAttribute('aria-pressed', String(!_bmFilter.tag));
      allBtn.textContent = t('bookmarks.allTags');
      allBtn.addEventListener('click', () => { _bmFilter.tag = ''; _renderBookmarksBody(); });
      tagsRow.appendChild(allBtn);
      const sortedTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      for (const [tag, count] of sortedTags) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const on = _bmFilter.tag === tag;
        btn.className = 'bm-tag-btn' + (on ? ' active' : '');
        btn.setAttribute('aria-pressed', String(on));
        btn.dataset.bmTag = tag;
        btn.textContent = `#${tag} · ${count}`;
        btn.addEventListener('click', () => {
          _bmFilter.tag = _bmFilter.tag === tag ? '' : tag;
          _renderBookmarksBody();
        });
        tagsRow.appendChild(btn);
      }
    } else {
      tagsRow.hidden = true;
    }
  }

  if (allIds.length === 0) {
    body.innerHTML = `<div class="bm-empty">${t('bookmarks.empty')}</div>`;
    return;
  }
  if (visibleIds.length === 0) {
    body.innerHTML = `<div class="bm-empty">${escapeHtml(t('bookmarks.noMatch'))}</div>`;
    return;
  }
  for (const idx of visibleIds) {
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
      _renderBookmarksBody();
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
}

function openBookmarks() {
  if (_bmFilter.chatId !== state.chatId) {
    _bmFilter.chatId = state.chatId;
    _bmFilter.query = '';
    _bmFilter.tag = '';
  }
  const searchIn = $('bm-search');
  if (searchIn && searchIn.value !== _bmFilter.query) searchIn.value = _bmFilter.query;
  _renderBookmarksBody();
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
    const ok = await _bmSave();
    if (ok && typeof noteBackupChange === 'function') noteBackupChange();
    _renderBookmarksBody();
  };
  saveBtn.addEventListener('click', e => { e.stopPropagation(); save(); });
  cancelBtn.addEventListener('click', e => { e.stopPropagation(); _renderBookmarksBody(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') save();
    else if (e.key === 'Escape') { e.stopPropagation(); _renderBookmarksBody(); }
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
  _renderBookmarksBody();
});
let _bmSearchTimer = null;
if ($('bm-search')) {
  $('bm-search').addEventListener('input', e => {
    _bmFilter.query = e.target.value || '';
    clearTimeout(_bmSearchTimer);
    _bmSearchTimer = setTimeout(() => _renderBookmarksBody(), 60);
  });
}

function buildBookmarksMarkdown(ids) {
  const bookmarks = (state.chatMeta && state.chatMeta.bookmarks) || {};
  const chatName = getResolvedGroupName
    ? (isGroupChat() ? getResolvedGroupName() : (getResolvedDisplayName(state.theirName) || state.theirName || t('chooser.untitled')))
    : (state.theirName || t('chooser.untitled'));
  const lines = [`# ${chatName} — ${t('bookmarks.title')}`, ''];
  for (const idx of ids) {
    const b = bookmarks[idx];
    if (!b) continue;
    const who = getResolvedDisplayName(b.sender) || b.sender || t('lightbox.system');
    lines.push(`## ${formatDate(b.date)} · ${formatTime(b.time)} — ${who}`);
    const body = b.text || (getBookmarkAttachment(b) ? `📎 ${displayFileName(getBookmarkAttachment(b))}` : (b.preview || t('bookmarks.media')));
    for (const ln of String(body).split('\n')) lines.push(`> ${ln}`);
    if (b.note) {
      lines.push('');
      lines.push(b.note);
    }
    lines.push('');
  }
  return { chatName, md: lines.join('\n') };
}
if ($('bm-export-md')) {
  $('bm-export-md').addEventListener('click', async () => {
    const { visibleIds, allIds } = _getBookmarksView();
    const ids = visibleIds.length ? visibleIds : allIds;
    if (!ids.length) {
      showCorrToast(t('bookmarks.exportEmpty'));
      return;
    }
    const { chatName, md } = buildBookmarksMarkdown(ids);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const safe = (chatName || 'chat').replace(/[^a-z0-9_\u4e00-\u9fa5\-]/gi, '_').slice(0, 60);
    const fn = `${safe}-bookmarks-${new Date().toISOString().slice(0, 10)}.md`;
    await saveBlobAs(blob, fn);
    showCorrToast(t('bookmarks.exportedMd', { n: ids.length.toLocaleString() }));
  });
}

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

