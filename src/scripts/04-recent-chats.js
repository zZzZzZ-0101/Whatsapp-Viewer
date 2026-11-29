/* ============================================================
   RECENT CHATS PANEL (landing page)
   ============================================================ */

/* The list is drawn in two places: the start page (#recent-chats, narrow
   screens) and the pane beside the chat on wide screens (#cl-list, option E
   step 1). Each has its own filter box. O(chats). */
async function refreshRecentChats() {
  const all = await dbGetAll();
  const kept = await keptChatIds();
  document.body.classList.toggle('has-chats', all.some(m => !m.hiddenFromRecents && !m.linkedTo));
  renderChatList($('recent-chats'), $('lib-search'), all.slice(), kept);
  renderChatList($('cl-list'), $('cl-search'), all.slice(), kept, true);
}
function renderChatList(container, searchInput, all, kept, pane) {
  if (!container) return;
  all = all.filter(m => !m.hiddenFromRecents && !m.linkedTo);   // a linked export shows as the chat it uses (L-26)
  // Sort: pinned first (by lastOpenedAt desc), then unpinned (by lastOpenedAt desc)
  all.sort((a, b) => {
    if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
    return (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0);
  });
  // Apply search filter. Matches against:
  //   - the contact's display name (1-on-1)
  //   - the group name (groups)
  //   - any raw sender name OR any participant's display name (both)
  const query = (searchInput && searchInput.value || '').toLowerCase();
  const filtered = query ? all.filter(m => {
    const senders = m.senders || [];
    const myName = m.myName || senders[senders.length - 1] || '';
    // Group chats: include group name in the search corpus.
    if (senders.length >= 3) {
      const groupName = (m.groupName || t('group.defaultName')).toLowerCase();
      if (groupName.includes(query)) return true;
    } else {
      const contactSender = senders.find(s => s !== myName) || senders[0] || '';
      const display = ((m.displayNames && m.displayNames[contactSender]) || contactSender).toLowerCase();
      if (display.includes(query)) return true;
    }
    // Match by any participant — raw name OR custom display name.
    return senders.some(s => {
      const disp = (m.displayNames && m.displayNames[s]) || s;
      return s.toLowerCase().includes(query) || disp.toLowerCase().includes(query);
    });
  }) : all;

  container.innerHTML = '';
  container.removeAttribute('role');                 // a list only when it holds chats (an empty note is not an item)
  const box = pane && searchInput ? searchInput.parentNode : searchInput;     // the pane's box has its icon around it
  if (all.length === 0) {
    container.innerHTML = `<div class="rc-empty">${t(pane ? 'list.empty' : 'library.emptyDetail')}</div>`;
    if (box) box.style.display = 'none';
    return;
  }
  if (box) box.style.display = (all.length >= 3 || (pane && kept && kept.size >= 1)) ? '' : 'none';

  if (filtered.length === 0) {
    container.innerHTML = `<div class="rc-empty">${escapeHtml(t('library.noMatch', { q: query }))}</div>`;
    return;
  }

  container.setAttribute('role', 'list');
  for (const meta of filtered) {
    container.appendChild(buildRecentChatCard(meta, kept.has(meta.chatId)));
  }
  markOpenChatInList();
}
/* The open chat is marked in the list. O(chats). */
function markOpenChatInList() {
  for (const c of document.querySelectorAll('.rc-card')) {
    const on = !!state.chatId && c.dataset.chatId === state.chatId && state.messages.length > 0;
    c.classList.toggle('open', on);
    if (on) c.setAttribute('aria-current', 'true'); else c.removeAttribute('aria-current');
  }
}

/* The name a saved chat is shown by (the list, the ⌘K box). */
function recentChatName(meta) {
  const senders = meta.senders || [];
  if (senders.length >= 3) return meta.groupName || t('group.defaultName');
  const myName = meta.myName || senders[senders.length - 1] || '';
  const contactSender = senders.find(s => s !== myName) || senders[0] || t('chooser.untitled');
  return (meta.displayNames && meta.displayNames[contactSender]) || contactSender;
}

function buildRecentChatCard(meta, kept) {
  const senders = meta.senders || [];
  // Group chats: 3+ unique senders. Show group name + group photo or the default icon.
  const isGroup = senders.length >= 3;
  const myName = meta.myName || senders[senders.length - 1] || '';
  const bookmarkCount = meta.bookmarks ? Object.keys(meta.bookmarks).length : 0;

  let displayName, avatarHTML;
  if (isGroup) {
    // Group name: prefer custom, then detected (we don't persist detected
    // separately on the recent card — relies on chatMeta.groupName being
    // saved at least once via the profile modal; if not, fall back to
    // a generic "Group chat" label so the card is still informative).
    displayName = meta.groupName || t('group.defaultName');
    // Avatar: custom group photo, or the default group icon.
    avatarHTML = meta.groupPhoto ? `<img src="${safeImageSrc(meta.groupPhoto)}" alt="">` : `<div class="group-default">${GROUP_ICON_SVG}</div>`;
  } else {
    // 1-on-1: existing behaviour
    const contactSender = senders.find(s => s !== myName) || senders[0] || t('chooser.untitled');
    displayName = (meta.displayNames && meta.displayNames[contactSender]) || contactSender;
    const avatar = (meta.avatars && meta.avatars[contactSender]) || null;
    if (avatar) {
      avatarHTML = `<img src="${safeImageSrc(avatar)}" alt="">`;
    } else {
      const hue = getSenderHue(contactSender);
      const letter = escapeHtml(initialOf(displayName));
      avatarHTML = `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,hsl(${hue},60%,50%),hsl(${hue},70%,35%))">${letter}</div>`;
    }
  }

  const card = document.createElement('div');
  card.className = 'rc-card' + (meta.pinned ? ' pinned' : '');
  card.dataset.chatId = meta.chatId;

  const av = document.createElement('div');
  av.className = 'rc-avatar';
  // The default group icon brings its own circle; clear the wrapper's
  // gradient so it shows cleanly.
  if (isGroup && !meta.groupPhoto) {
    av.style.background = 'transparent';
    av.style.padding = '0';
  }
  av.innerHTML = avatarHTML;

  const info = document.createElement('div');
  info.className = 'rc-info';
  const nameEl = document.createElement('div');
  nameEl.className = 'rc-name';
  nameEl.textContent = displayName;
  // When it was last opened sits at the name's right, where WhatsApp shows a
  // chat's time, so the line under it keeps room for the counts.
  const top = document.createElement('div');
  top.className = 'rc-top';
  top.appendChild(nameEl);
  if (meta.lastOpenedAt) {
    const when = document.createElement('span');
    when.className = 'rc-when';
    when.textContent = timeAgo(meta.lastOpenedAt);
    when.title = t('library.openedAgo', { ago: when.textContent });
    top.appendChild(when);
  }
  info.appendChild(top);
  const metaEl = document.createElement('div');
  metaEl.className = 'rc-meta';
  const parts = [];
  if (isGroup) {
    parts.push(t('group.subtitle', { n: senders.length }));
  }
  if (meta.messageCount) parts.push(t('library.msgCount', { n: meta.messageCount.toLocaleString() }));
  if (bookmarkCount) parts.push(`★ ${bookmarkCount}`);
  if (kept === false) parts.push(t('list.needsFile'));      // not kept on this device: its export is chosen again
  metaEl.textContent = parts.join(' · ') || t('library.savedChat');
  info.appendChild(metaEl);

  // Pin button
  const pinBtn = document.createElement('button');
  pinBtn.className = 'rc-pin';
  pinBtn.innerHTML = '<span class="rc-pin-icon"></span>';
  pinBtn.title = meta.pinned ? t('library.unpin') : t('library.pin');
  pinBtn.setAttribute('aria-pressed', meta.pinned ? 'true' : 'false');
  pinBtn.addEventListener('click', async e => {
    e.stopPropagation();
    // Only this field, on what is stored now (the card may be older than
    // the last save: a backup import, the open chat's bookmarks).
    meta.pinned = !meta.pinned;
    await dbUpdate(meta.chatId, r => { r.pinned = meta.pinned; });
    if (state.chatMeta && state.chatMeta.chatId === meta.chatId) state.chatMeta.pinned = meta.pinned;
    refreshRecentChats();
  });

  // Remove button
  const rmBtn = document.createElement('button');
  rmBtn.className = 'rc-remove';
  rmBtn.innerHTML = icon('close');
  rmBtn.title = t('recent.remove');
  rmBtn.addEventListener('click', async e => {
    e.stopPropagation();
    meta.hiddenFromRecents = true;
    await dbUpdate(meta.chatId, r => { r.hiddenFromRecents = true; });
    // The open chat's record in memory too: its next save (a bookmark) wrote
    // the whole record back and the chat returned (test:review V3).
    if (state.chatMeta && state.chatMeta.chatId === meta.chatId) state.chatMeta.hiddenFromRecents = true;
    await forgetChatText(meta.chatId);       // the viewer's copy of its text goes too (32); names and bookmarks stay
    refreshRecentChats();
  });

  // 📌 and ✕ take their own place after the text (2026-11-29, Lai: "the pin
  // covers things"): they were laid over the name and the line under it.
  const acts = document.createElement('div');
  acts.className = 'rc-acts';
  acts.appendChild(pinBtn);
  acts.appendChild(rmBtn);
  card.appendChild(av);
  card.appendChild(info);
  card.appendChild(acts);

  card.tabIndex = 0;
  card.setAttribute('role', 'listitem');
  card.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === card) { e.preventDefault(); card.click(); } });
  card.addEventListener('click', async () => {
    if (state.chatId === meta.chatId && state.messages.length) return;     // already open
    // Kept on this device (32): opens at once. Otherwise the reader chooses
    // the export again; what they saved applies by chat id.
    if (await openKeptChat(meta.chatId)) return;
    (IS_IOS ? $('in-zip') : $('in-folder')).click();
  });

  return card;
}

function timeAgo(ms) {
  const diff = Date.now() - ms;
  const s = Math.floor(diff / 1000);
  if (s < 60) return t('time.justNow');
  const m = Math.floor(s / 60);
  if (m < 60) return t('time.mAgo', { n: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t('time.hAgo', { n: h });
  const d = Math.floor(h / 24);
  if (d < 7) return t('time.dAgo', { n: d });
  const w = Math.floor(d / 7);
  if (w < 5) return t('time.wAgo', { n: w });
  // Under a year it is months (360–364 days read "0 years ago").
  if (d < 365) return t('time.moAgo', { n: Math.max(1, Math.floor(d / 30)) });
  return t('time.yAgo', { n: Math.floor(d / 365) });
}

// Initial render on page load
refreshRecentChats();

// Library search box: filter cards as you type
let _libSearchTimer = null;
let _crossSearchTimer = null;
let _crossSearchCtrl = null;
async function runCrossChatSearch(rawQuery) {
  const host = $('cl-cross');
  if (!host) return;
  const q = String(rawQuery || '').trim();
  if (_crossSearchCtrl) { _crossSearchCtrl.abort(); _crossSearchCtrl = null; }
  if (q.length < 2 || typeof searchKeptChats !== 'function') {
    host.hidden = true;
    host.replaceChildren();
    return;
  }
  const kept = await keptChatIds();
  if (!kept || kept.size === 0) {
    host.hidden = true;
    host.replaceChildren();
    return;
  }
  const ctrl = new AbortController();
  _crossSearchCtrl = ctrl;
  host.hidden = false;
  host.innerHTML = `<div class="cl-cross-head">${escapeHtml(t('search.crossTitle'))}</div><div class="cl-cross-note">${escapeHtml(t('search.crossSearching'))}</div>`;
  const hits = await searchKeptChats(q, { signal: ctrl.signal, maxTotal: 30, maxPerChat: 5 });
  if (ctrl.signal.aborted) return;
  const frag = document.createDocumentFragment();
  const head = document.createElement('div');
  head.className = 'cl-cross-head';
  head.textContent = hits.length
    ? t('search.crossMore', { n: hits.length.toLocaleString() })
    : t('search.crossTitle');
  frag.appendChild(head);
  if (!hits.length) {
    const empty = document.createElement('div');
    empty.className = 'cl-cross-note';
    empty.textContent = t('search.crossNone');
    frag.appendChild(empty);
  } else {
    for (const h of hits) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cl-cross-hit';
      btn.dataset.chatId = h.chatId;
      btn.innerHTML = `<div class="cl-cross-meta"><span>${escapeHtml(h.chatName)}</span><span class="cl-cross-date">${escapeHtml(h.date)}</span></div><div class="cl-cross-snip">${h.snippetHtml}</div>`;
      btn.addEventListener('click', () => openKeptChatAtHit(h));
      frag.appendChild(btn);
    }
  }
  host.replaceChildren(frag);
}
for (const id of ['lib-search', 'cl-search']) {
  $(id) && $(id).addEventListener('input', () => {
    clearTimeout(_libSearchTimer);
    _libSearchTimer = setTimeout(() => refreshRecentChats(), 80);
    if (id === 'cl-search') {
      clearTimeout(_crossSearchTimer);
      const val = $(id).value;
      if (val.trim().length < 2) runCrossChatSearch('');
      else _crossSearchTimer = setTimeout(() => runCrossChatSearch(val), 260);
    }
  });
}
/* The rail (wide screens): chats, open an export, how it works, settings. */
$('rail-chats').addEventListener('click', () => { const s = $('cl-search'); if (s && s.parentNode.style.display !== 'none') s.focus(); else { const c = document.querySelector('#cl-list .rc-card'); if (c) c.focus(); } });
$('rail-open').addEventListener('click', () => (IS_IOS ? $('in-zip') : $('in-folder')).click());
$('rail-info').addEventListener('click', () => openInfoModal());
$('rail-settings').addEventListener('click', () => openSettings());
/* Narrow screens: back to the chat list, as WhatsApp does (the same as
   "Load a different chat"; a kept chat opens again with one tap). */
$('back-to-list').addEventListener('click', () => location.reload());
