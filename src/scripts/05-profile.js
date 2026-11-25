/* ============================================================
   PROFILE MODAL — edit display name, upload avatar, open gallery
   ============================================================ */

function openProfileModal() {
  if (!state.messages.length) return;

  const group = isGroupChat();
  const titleEl = $('pm-title-text');
  if (titleEl) titleEl.textContent = group ? t('profile.titleGroup') : t('profile.title');
  // Toggle which section is visible
  $('pm-onetoone-section').style.display = group ? 'none' : '';
  $('pm-myname-field').style.display = (!group && state.senders.length >= 2) ? '' : 'none';
  $('pm-group-section').style.display = group ? '' : 'none';

  if (group) {
    populateGroupProfileSection();
  } else {
    populateOneToOneProfileSection();
  }

  // Stats — shared between modes
  const days = new Set(state.messages.map(m => m.date)).size;
  // The same counts as the header: messages said, every media item the chat
  // mentions, and how many of them this export actually contains (L-17).
  let inExport = 0;
  for (const m of state.messages) if (m.attachment && hasMedia(m.attachment)) inExport++;
  $('pm-stats').textContent = t('profile.stats', {
    n: (state.saidCount || 0).toLocaleString(), d: days.toLocaleString(),
    m: (state.mediaCount || 0).toLocaleString(), k: inExport.toLocaleString(),
  });
  // Per-chat background preview
  refreshChatBgPreview();
  $('profile-modal').classList.add('open');
  trapFocus($('profile-modal'));
}

/* Pending edits for the participants list inside the group profile modal.
   Maps sender (raw export name) → { name?: string, avatar?: dataUrl }.
   Picked up by the Save handler. Cleared whenever the modal opens fresh. */
let _pendingParticipantEdits = {};
/* Which participant row is being uploaded to. Tracked because the file
   input is shared across rows. */
let _pendingParticipantUploadTarget = null;
/* For the group photo (the avatar at the top of the group profile section). */
let _pendingGroupPhoto = undefined; // undefined = unchanged; null = remove; string = new dataUrl
/* For the group name (likewise). */
function getPendingDisplayName(sender) {
  if (_pendingParticipantEdits[sender] && 'name' in _pendingParticipantEdits[sender]) {
    return _pendingParticipantEdits[sender].name;
  }
  return getResolvedDisplayName(sender) || sender;
}
function getPendingAvatar(sender) {
  if (_pendingParticipantEdits[sender] && 'avatar' in _pendingParticipantEdits[sender]) {
    return _pendingParticipantEdits[sender].avatar;
  }
  return getResolvedAvatar(sender);
}

function populateOneToOneProfileSection() {
  const contactName = state.theirName;
  const meName = state.myName;
  // ---- Contact avatar + name
  $('pm-name').value = getResolvedDisplayName(contactName);
  paintProfileAvatar($('pm-avatar'), contactName, getResolvedAvatar(contactName));

  // ---- "You" avatar + name (display only — name is controlled by the myName select)
  if (state.senders.length >= 2 && meName) {
    $('pm-me-section').style.display = '';
    paintProfileAvatar($('pm-me-avatar'), meName, getResolvedAvatar(meName));
    $('pm-me-name').textContent = getResolvedDisplayName(meName) || meName;
  } else {
    $('pm-me-section').style.display = 'none';
  }

  // "Default user" / "Which is me" select (for 2-person chats where you
  // want to assign "me" to a specific sender without using the swap btn).
  if (state.senders.length >= 2) {
    const sel = $('pm-myname');
    sel.innerHTML = '';
    for (const s of state.senders) {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = getResolvedDisplayName(s) || s;
      if (s === state.myName) opt.selected = true;
      sel.appendChild(opt);
    }
  }
}

/* Group profile section: group header (photo + name) + scrollable list
   of participant rows. Each row has avatar / name input / "set as me"
   toggle. Edits are tracked in _pendingParticipantEdits and applied on Save. */
function populateGroupProfileSection() {
  // Clear pending state — fresh open.
  _pendingParticipantEdits = {};
  _pendingGroupPhoto = undefined;

  // --- Group header
  const photoEl = $('pm-group-photo');
  paintGroupPhoto(photoEl, state.chatMeta && state.chatMeta.groupPhoto);
  $('pm-group-name').value = getResolvedGroupName();
  $('pm-group-sub').textContent = t('profile.participantCount', { n: getGroupParticipantCount() });

  // --- Participants list. Sort by message count desc (most active first)
  // but keep "me" at the top if present (helps the user find themselves).
  const counts = getSenderCounts();
  const sorted = state.senders.slice().sort((a, b) => {
    if (a === state.myName) return -1;
    if (b === state.myName) return 1;
    return (counts.get(b) || 0) - (counts.get(a) || 0);
  });
  renderParticipantsList(sorted, '');

  // Wire participant-search to filter rows live.
  const search = $('pm-participants-search');
  search.value = '';
  search.oninput = () => {
    const q = search.value.toLowerCase().trim();
    const filtered = sorted.filter(s => {
      const disp = (getPendingDisplayName(s) || s).toLowerCase();
      return !q || disp.includes(q) || s.toLowerCase().includes(q);
    });
    renderParticipantsList(filtered, q);
  };
}

/* Undo: the person is a participant again (their messages are restored by
   the corrections pipeline, which re-applies from the originals). */
async function restoreSenderAsParticipant(sender) {
  const list = state.chatMeta && state.chatMeta.removedSenders;
  if (!Array.isArray(list) || !list.includes(sender)) return;
  state.chatMeta.removedSenders = list.filter(x => x !== sender);
  await commitCorrections();
  if (state.chatMeta.senders) { state.chatMeta.senders = state.senders; try { await dbPut(state.chatMeta); } catch (e) { console.warn('dbPut failed:', e); } }
  updateContactDisplayInHeader();
}

/* Demote a "participant" who is actually a leaked group name (or just
   someone the user wants out of the participant list). Their messages
   become system messages, they're removed from state.senders, the choice
   is persisted in chatMeta.removedSenders for next load, and the rendered
   DOM is patched in-place so the user sees the change immediately. */
async function removeSenderAsParticipant(sender) {
  if (!sender) return;
  // 1. Persist the choice so the next load applies it automatically.
  if (!state.chatMeta) state.chatMeta = { chatId: state.chatId, displayNames: {}, avatars: {} };
  if (!Array.isArray(state.chatMeta.removedSenders)) state.chatMeta.removedSenders = [];
  if (!state.chatMeta.removedSenders.includes(sender)) {
    state.chatMeta.removedSenders.push(sender);
  }

  // 2. Re-apply through the corrections pipeline: originals are restored and
  //    the removal is applied after merges and corrections, the derived model
  //    is rebuilt, and the visible window re-renders through the single DOM
  //    mutator (this used to patch rows outside the queue). Saves chatMeta.
  _colorIdxCache.delete && _colorIdxCache.delete(sender);
  state.chatMeta.lastOpenedAt = Date.now();
  await commitCorrections();
  if (state.chatMeta.senders) {             // the recent-chats card lists them
    state.chatMeta.senders = state.senders;
    try { await dbPut(state.chatMeta); } catch (e) { console.warn('dbPut failed:', e); }
  }
  // Topbar (participant count + avatar) and the open profile modal.
  updateContactDisplayInHeader();
  // The modal's section visibility depends on isGroupChat(), which may have
  // flipped (e.g. 3 senders → 2 means it's now 1-on-1). Reopen via the
  // top-level helper so the correct section is shown.
  if ($('profile-modal').classList.contains('open')) {
    openProfileModal();
  }
}


function renderParticipantsList(senders, query) {
  const container = $('pm-participants');
  container.innerHTML = '';
  const counts = getSenderCounts();
  for (const sender of senders) {
    const row = document.createElement('div');
    row.className = 'pp-row' + (sender === state.myName ? ' is-me' : '');
    row.dataset.sender = sender;

    // Heuristic: does this "participant" look like it might actually be the
    // group name leaking in as a sender? WhatsApp exports sometimes do this
    // when a system message gets miscategorised. Signals:
    //   - very few messages (≤ 2)
    //   - name has 3+ words OR is unusually long (>= 18 chars)
    //   - name matches the detected group name (strongest signal)
    //   - not the user
    const msgCount = counts.get(sender) || 0;
    const wordCount = sender.trim().split(/\s+/).length;
    const looksLikeGroupName =
      sender !== state.myName &&
      msgCount <= 2 &&
      (
        (state.detectedGroupName && sender === state.detectedGroupName) ||
        (state.chatMeta && state.chatMeta.groupName && sender === state.chatMeta.groupName) ||
        wordCount >= 3 ||
        sender.length >= 18
      );
    if (looksLikeGroupName) row.classList.add('suspicious');

    // Avatar (clickable to upload)
    const avatar = document.createElement('div');
    avatar.className = 'pp-avatar';
    paintParticipantAvatar(avatar, sender);
    avatar.addEventListener('click', () => {
      _pendingParticipantUploadTarget = sender;
      $('pm-participant-photo-input').click();
    });
    row.appendChild(avatar);

    // Name + msg count + (optional) suspicion hint
    const nameWrap = document.createElement('div');
    nameWrap.className = 'pp-name-wrap';
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'pp-name-input';
    nameInput.value = getPendingDisplayName(sender) || '';
    nameInput.placeholder = sender;
    nameInput.title = getPendingDisplayName(sender) || sender;   // the whole name, when it ends in "…"
    nameInput.addEventListener('input', () => {
      _pendingParticipantEdits[sender] = _pendingParticipantEdits[sender] || {};
      _pendingParticipantEdits[sender].name = nameInput.value;
    });
    nameWrap.appendChild(nameInput);
    const stats = document.createElement('div');
    stats.className = 'pp-stats';
    stats.textContent = t('userSwitcher.msgCount', { n: msgCount.toLocaleString() });
    nameWrap.appendChild(stats);
    const rmPhoto = document.createElement('button');
    rmPhoto.type = 'button';
    rmPhoto.className = 'pm-photo-remove';
    rmPhoto.textContent = t('profile.removePhoto');
    rmPhoto.hidden = !getPendingAvatar(sender);
    rmPhoto.addEventListener('click', () => {
      _pendingParticipantEdits[sender] = _pendingParticipantEdits[sender] || {};
      _pendingParticipantEdits[sender].avatar = '';
      paintParticipantAvatar(avatar, sender);
      rmPhoto.hidden = true;
    });
    nameWrap.appendChild(rmPhoto);
    if (looksLikeGroupName) {
      const hint = document.createElement('div');
      hint.className = 'pp-suspicion-hint';
      hint.replaceChildren(iconEl('warning'), document.createTextNode(' ' + t('profile.suspectGroupName')));
      nameWrap.appendChild(hint);
    }
    row.appendChild(nameWrap);

    // Me toggle
    const meBtn = document.createElement('button');
    meBtn.className = 'pp-me-toggle';
    meBtn.type = 'button';
    meBtn.textContent = sender === state.myName ? t('profile.thisIsMe') : t('profile.markAsMe');
    meBtn.addEventListener('click', () => {
      // Mark this sender as "me" — handled live (no separate save needed
      // for the "me" assignment since switchActiveUser persists immediately).
      switchActiveUser(sender);
      // Re-render the list so the new "me" row is highlighted.
      populateGroupProfileSection();
    });
    row.appendChild(meBtn);

    // Remove-from-group button. Always present (except for "me"); pulses
    // when the row is flagged as suspicious.
    if (sender !== state.myName) {
      const rmBtn = document.createElement('button');
      rmBtn.className = 'pp-remove-btn';
      rmBtn.type = 'button';
      rmBtn.title = t('profile.removeParticipant');
      rmBtn.setAttribute('aria-label', t('profile.removeParticipant'));
      rmBtn.appendChild(iconEl('block'));
      rmBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const disp = getPendingDisplayName(sender) || sender;
        const ok = window.confirm(t('profile.removeConfirm', { name: disp, n: msgCount.toLocaleString() }));
        if (!ok) return;
        await removeSenderAsParticipant(sender);
      });
      row.appendChild(rmBtn);
    }

    container.appendChild(row);
  }
  if (senders.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'padding: 20px; text-align: center; color: var(--text-faint); font-size: 12.5px;';
    empty.textContent = query ? t('profile.noMatch', { q: query }) : '—';
    container.appendChild(empty);
  }
}

function closeProfileModal() {
  releaseFocusFrom($('profile-modal'));
  $('profile-modal').classList.remove('open');
}

// ----------------------------------------------------------------
// downscaleImageToDataUrl(file, callback)
// Single shared image-upload pipeline: validates size, reads as data URL,
// centre-crops to a 256×256 square, JPEG-encodes at 0.85 quality, and
// hands the result to the callback. Used by every avatar/photo uploader
// (contact, "you", group, per-participant). Centralising it eliminates
// three copies of the canvas-resize boilerplate that used to live in
// each handler.
function downscaleImageToDataUrl(file, callback) {
  if (!file) return;
  if (file.size > 6 * 1024 * 1024) { showCorrToast(t('alert.imageTooBig', { mb: 6 })); return; }
  const reader = new FileReader();
  reader.onload = ev => {
    const img = new Image();
    img.onload = () => {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      const minDim = Math.min(img.width, img.height);
      const sx = (img.width - minDim) / 2;
      const sy = (img.height - minDim) / 2;
      ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
      callback(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

// Shared avatar-upload handler: takes the file, downscales, stores as data URL
// on the target DOM element's dataset (1-on-1 contact/"you" avatars).
function handleAvatarUpload(file, targetEl, name) {
  downscaleImageToDataUrl(file, dataUrl => paintProfileAvatar(targetEl, name, dataUrl));
}

/* The pictures the reader set are their own annotations (like a bookmark),
   so each can be taken away again: "Remove photo" goes back to the letter
   (or the group icon) when Save is pressed. The export is never touched. */
function paintProfileAvatar(el, name, photo) {
  const cp = `<div class="pm-avatar-overlay">${icon('camera')}<span>${escapeHtml(t('profile.changePhoto'))}</span></div>`;
  el.innerHTML = photo ? `<img src="${safeImageSrc(photo)}" alt="">${cp}`
    : `<span id="${el.id}-letter">${escapeHtml(initialOf(getResolvedDisplayName(name)))}</span>${cp}`;
  el.dataset.pending = photo || '';
  $(el.id + '-remove').hidden = !photo;
}
function paintGroupPhoto(el, photo) {
  el.innerHTML = `${photo ? `<img src="${safeImageSrc(photo)}" alt="">` : GROUP_ICON_SVG}<div class="pp-cam">${icon('camera')}</div>`;
  $('pm-group-photo-remove').hidden = !photo;
}
function paintParticipantAvatar(el, sender) {
  const photo = getPendingAvatar(sender);
  if (photo) {
    el.style.background = '';
    el.innerHTML = `<img src="${safeImageSrc(photo)}" alt=""><div class="pp-cam">${icon('camera')}</div>`;
  } else {
    const c = getSenderColors(sender);
    el.style.background = `linear-gradient(135deg, ${c.bg}, ${c.bg2})`;
    el.innerHTML = `<span>${escapeHtml(initialOf(getPendingDisplayName(sender) || sender))}</span><div class="pp-cam">${icon('camera')}</div>`;
  }
}

// Avatar taps → file pickers
$('pm-avatar').addEventListener('click', () => $('pm-avatar-input').click());
$('pm-avatar-input').addEventListener('change', e => {
  handleAvatarUpload(e.target.files && e.target.files[0], $('pm-avatar'), state.theirName);
  e.target.value = '';
});
$('pm-avatar-remove').addEventListener('click', () => paintProfileAvatar($('pm-avatar'), state.theirName, ''));
$('pm-me-avatar').addEventListener('click', () => $('pm-me-avatar-input').click());
$('pm-me-avatar-input').addEventListener('change', e => {
  handleAvatarUpload(e.target.files && e.target.files[0], $('pm-me-avatar'), state.myName);
  e.target.value = '';
});
$('pm-me-avatar-remove').addEventListener('click', () => paintProfileAvatar($('pm-me-avatar'), state.myName, ''));

// ===== Group profile modal: group photo + per-participant photo uploads.
// Both reuse downscaleImageToDataUrl; only the storage target differs.
$('pm-group-photo').addEventListener('click', () => $('pm-group-photo-input').click());
$('pm-group-photo-input').addEventListener('change', e => {
  downscaleImageToDataUrl(e.target.files && e.target.files[0], dataUrl => {
    _pendingGroupPhoto = dataUrl;
    paintGroupPhoto($('pm-group-photo'), dataUrl);
  });
  e.target.value = '';
});
$('pm-group-photo-remove').addEventListener('click', () => { _pendingGroupPhoto = ''; paintGroupPhoto($('pm-group-photo'), ''); });
$('pm-participant-photo-input').addEventListener('change', e => {
  const target = _pendingParticipantUploadTarget;
  _pendingParticipantUploadTarget = null;
  if (!target) { e.target.value = ''; return; }
  downscaleImageToDataUrl(e.target.files && e.target.files[0], dataUrl => {
    _pendingParticipantEdits[target] = _pendingParticipantEdits[target] || {};
    _pendingParticipantEdits[target].avatar = dataUrl;
    // Re-render just the affected row's avatar in place.
    const row = $('pm-participants').querySelector(`.pp-row[data-sender="${cssEscape(target)}"]`);
    if (row) {
      const avEl = row.querySelector('.pp-avatar');
      if (avEl) paintParticipantAvatar(avEl, target);
      const rm = row.querySelector('.pm-photo-remove');
      if (rm) rm.hidden = false;
    }
  });
  e.target.value = '';
});
// Minimal CSS-selector escape — querySelector with arbitrary sender names
// (which can contain quotes/spaces) needs this. window.CSS.escape isn't
// universal so we provide a fallback.
function cssEscape(s) {
  return (window.CSS && CSS.escape) ? CSS.escape(s) : String(s).replace(/(["\\])/g, '\\$1');
}

// Per-chat background — uploader thumbnail in the profile modal.
$('pm-bg-thumb').addEventListener('click', () => $('pm-bg-input').click());
$('pm-bg-input').addEventListener('change', async e => {
  await handleChatBgUpload(e.target.files && e.target.files[0]);
  e.target.value = '';
});
$('pm-bg-clear').addEventListener('click', clearChatBg);

$('pm-cancel').addEventListener('click', closeProfileModal);
$('profile-modal').addEventListener('click', e => {
  if (e.target.id === 'profile-modal') closeProfileModal();
});

$('pm-save').addEventListener('click', async () => {
  if (!state.chatMeta) state.chatMeta = { chatId: state.chatId, displayNames: {}, avatars: {} };
  if (!state.chatMeta.displayNames) state.chatMeta.displayNames = {};
  if (!state.chatMeta.avatars) state.chatMeta.avatars = {};

  const group = isGroupChat();
  const contactName = state.theirName;
  const meName = state.myName;
  let meChanged = false; // tracked for the avatar-refresh step below

  if (group) {
    // ===== Group mode: apply group name, group photo, and all pending
    // participant edits (names + per-participant avatars).
    const newGroupName = $('pm-group-name').value.trim();
    if (newGroupName && newGroupName !== state.detectedGroupName) {
      state.chatMeta.groupName = newGroupName;
    } else if (!newGroupName) {
      delete state.chatMeta.groupName;
    } else {
      // Equal to detected name → don't store (lets detection win if
      // the group name changes later in the export).
      delete state.chatMeta.groupName;
    }
    if (_pendingGroupPhoto !== undefined) {
      if (_pendingGroupPhoto) state.chatMeta.groupPhoto = _pendingGroupPhoto;
      else delete state.chatMeta.groupPhoto;
    }
    // Apply each participant's pending edits.
    for (const sender of Object.keys(_pendingParticipantEdits)) {
      const edit = _pendingParticipantEdits[sender];
      if ('name' in edit) {
        const v = (edit.name || '').trim();
        if (v && v !== sender) state.chatMeta.displayNames[sender] = v;
        else delete state.chatMeta.displayNames[sender];
      }
      if ('avatar' in edit) {
        if (edit.avatar) state.chatMeta.avatars[sender] = edit.avatar;
        else delete state.chatMeta.avatars[sender];
      }
    }
    // (Me-changes in groups happen live via switchActiveUser — no extra
    // logic needed here. state.myName is already up-to-date.)
  } else {
    // ===== 1-on-1 mode: existing behaviour
    const newName = $('pm-name').value.trim();
    if (newName && newName !== contactName) {
      state.chatMeta.displayNames[contactName] = newName;
    } else {
      delete state.chatMeta.displayNames[contactName];
    }
    // Contact avatar
    const newAvatar = $('pm-avatar').dataset.pending;
    if (newAvatar) {
      state.chatMeta.avatars[contactName] = newAvatar;
    } else {
      delete state.chatMeta.avatars[contactName];
    }
    // "You" avatar (separate from contact's)
    if (meName) {
      const newMeAvatar = $('pm-me-avatar').dataset.pending;
      if (newMeAvatar) {
        state.chatMeta.avatars[meName] = newMeAvatar;
      } else {
        delete state.chatMeta.avatars[meName];
      }
    }
    // "Default user" / "Me" selection
    if (state.senders.length >= 2) {
      const chosenMe = $('pm-myname').value;
      if (chosenMe && chosenMe !== state.myName) {
        meChanged = true;
        state.myName = chosenMe;
        state.theirName = state.senders.find(s => s !== chosenMe) || state.senders[0];
        state.chatMeta.myName = chosenMe;
        // Flip alignment on rendered DOM
        forEachRenderedRow((el, m) => {
          if (m.isSystem) return;
          const isMe = m.sender === state.myName;
          el.classList.toggle('me', isMe);
          el.classList.toggle('them', !isMe);
        });
      }
    }
  }

  state.chatMeta.lastOpenedAt = Date.now();
  state.chatMeta.messageCount = state.messages.length;
  state.chatMeta.senders = state.senders;
  await dbPut(state.chatMeta);

  // Names/avatars changed — drop the memo caches before refreshing.
  invalidateNameAvatarCache();

  if (group) {
    // In group mode, several participants' names/photos may have changed
    // at once (not just contact + me). Refresh avatars for everyone, and
    // refresh all visible .sender-name labels in case display names
    // changed.
    for (const s of state.senders) {
      refreshMessageAvatars(s);
    }
    refreshSenderLabels();
  } else {
    // Refresh per-message avatars for both sides (in case either changed,
    // or "me" swapped which means previously-them messages are now me).
    refreshMessageAvatars(contactName);
    if (meName) refreshMessageAvatars(meName);
    if (meChanged) {
      // Avatars are only shown on .them side; refresh whichever sender is now "them"
      refreshMessageAvatars(state.theirName);
    }
  }

  updateContactDisplayInHeader();
  closeProfileModal();
});

/* Update all rendered .msg-avatar elements that belong to the given sender. */
function refreshMessageAvatars(senderName) {
  if (!state.chatArea) return;
  const src = getResolvedAvatar(senderName);
  // Use the resolved display name's initial so renamed participants show
  // their custom letter when no photo is set.
  const disp = getResolvedDisplayName(senderName) || senderName || '?';
  const letter = initialOf(disp);
  forEachRenderedRow((el, msg) => {
    if (!msg || msg.sender !== senderName) return;
    const av = el.querySelector('.msg-avatar');
    if (!av) return;
    if (src) av.innerHTML = `<img src="${safeImageSrc(src)}" alt="">`;
    else { av.innerHTML = ''; av.textContent = letter; }
  });
}

/* Refresh all visible .sender-name labels on rendered group rows. Called
   after a profile-modal save in group mode, where any participant's
   display name might have changed. */
function refreshSenderLabels() {
  if (!state.chatArea) return;
  forEachRenderedRow((el, msg) => {
    if (!msg || msg.isSystem || !msg.sender) return;
    const label = el.querySelector('.sender-name');
    if (!label) return; // not a first-of-run "them" row
    label.textContent = getResolvedDisplayName(msg.sender) || msg.sender;
  });
}

$('pm-corr-btn').addEventListener('click', () => { closeProfileModal(); openCorrModal(); });
$('pm-add-export-btn').addEventListener('click', () => $('pm-add-export-input').click());
$('pm-add-export-input').addEventListener('change', async e => {
  const files = e.target.files;
  if (!files || !files.length) return;
  closeProfileModal();
  await addExportToCurrent(files);
  e.target.value = '';
});
$('pm-gallery-btn').addEventListener('click', () => {
  closeProfileModal();
  openGallery();
});

// Header avatar / name click → open profile. The name block is a real
// button while a chat is open (Tab, Enter / Space — 2026-11-23 walk-through:
// keyboard and screen-reader users could never reach Contact info).
// Option E step 2: the name opens "This day" (the day being read, and this
// chat's numbers and Contact info under it); ⚙ → Contact info opens the
// dialog directly. Before a chat is open the name does nothing.
const _nameClick = () => { if (state.messages.length) toggleDayPanel(); };
$('avatar').addEventListener('click', _nameClick);
$('contact-info').addEventListener('click', _nameClick);
$('contact-info').addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  _nameClick();
});
$('gallery-btn') && $('gallery-btn').addEventListener('click', () => openGallery());

// "How does this work?" info modal — opened from the hero info button
// (top-right of the brand band on the landing page). Closes via the Done
// button inside, backdrop click, or Escape.
