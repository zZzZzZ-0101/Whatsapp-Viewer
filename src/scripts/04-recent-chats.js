/* ============================================================
   RECENT CHATS PANEL (landing page)
   ============================================================ */

async function refreshRecentChats() {
  const container = $('recent-chats');
  const searchInput = $('lib-search');
  if (!container) return;
  let all = await dbGetAll();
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
  if (all.length === 0) {
    container.innerHTML = `<div class="rc-empty">${t('library.emptyDetail')}</div>`;
    if (searchInput) searchInput.style.display = 'none';
    return;
  }
  if (searchInput) searchInput.style.display = all.length >= 3 ? '' : 'none';

  if (filtered.length === 0) {
    container.innerHTML = `<div class="rc-empty">${escapeHtml(t('library.noMatch', { q: query }))}</div>`;
    return;
  }

  for (const meta of filtered) {
    container.appendChild(buildRecentChatCard(meta));
  }
}

function buildRecentChatCard(meta) {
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
    const contactSender = senders.find(s => s !== myName) || senders[0] || 'Chat';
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
  info.appendChild(nameEl);
  const metaEl = document.createElement('div');
  metaEl.className = 'rc-meta';
  const parts = [];
  if (isGroup) {
    parts.push(t('group.subtitle', { n: senders.length }));
  }
  if (meta.messageCount) parts.push(t('library.msgCount', { n: meta.messageCount.toLocaleString() }));
  if (bookmarkCount) parts.push(`★ ${bookmarkCount}`);
  if (meta.lastOpenedAt) parts.push(t('library.openedAgo', { ago: timeAgo(meta.lastOpenedAt) }));
  metaEl.textContent = parts.join(' · ') || t('library.savedChat');
  info.appendChild(metaEl);

  // Pin button
  const pinBtn = document.createElement('button');
  pinBtn.className = 'rc-pin';
  pinBtn.innerHTML = '<span class="rc-pin-icon"></span>';
  pinBtn.title = meta.pinned ? t('library.unpin') : t('library.pin');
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
    refreshRecentChats();
  });

  card.appendChild(av);
  card.appendChild(info);
  card.appendChild(pinBtn);
  card.appendChild(rmBtn);

  card.addEventListener('click', () => {
    // Open folder picker so user can re-drop the files; metadata applies automatically by chatId.
    $('in-folder').click();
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
  const mo = Math.floor(d / 30);
  if (mo < 12) return t('time.moAgo', { n: mo });
  return t('time.yAgo', { n: Math.floor(d / 365) });
}

// Initial render on page load
refreshRecentChats();

// Library search box: filter cards as you type
let _libSearchTimer = null;
$('lib-search') && $('lib-search').addEventListener('input', () => {
  clearTimeout(_libSearchTimer);
  _libSearchTimer = setTimeout(() => refreshRecentChats(), 80);
});

