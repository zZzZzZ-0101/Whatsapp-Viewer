/* ============================================================
   KIND COMPONENTS — how each message kind looks (EDGE_CASES.md §1)
   buildKindContent(msg) returns the element that replaces the usual
   text/attachment body for a non-text kind, or null.
   ============================================================ */
const _CALL_ICON = { voice: 'phone', video: 'video', group: 'people' };
const _CALL_OUTCOME_KEY = {
  'no-answer': 'call.outcome.no-answer', declined: 'call.outcome.declined', busy: 'call.outcome.busy',
  unavailable: 'call.outcome.unavailable', cancelled: 'call.outcome.cancelled',
};
function _el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function buildKindContent(msg) {
  const meta = msg.meta || {};
  switch (msg.kind) {
    case 'call': {
      const chip = _el('div', 'call-chip' + (meta.outcome === 'missed' ? ' missed' : ''));
      const ci = _el('span', 'call-icon');
      ci.appendChild(iconEl(meta.outcome === 'missed' ? 'phone-missed' : (_CALL_ICON[meta.group ? 'group' : meta.callType] || 'phone')));
      chip.appendChild(ci);
      const body = _el('div', 'call-body');
      const type = meta.callType === 'video' ? 'video' : (meta.callType === 'group' ? 'group' : 'voice');
      let title;
      if (meta.outcome === 'missed') title = t(meta.group ? `call.missedGroup.${type === 'video' ? 'video' : 'voice'}` : `call.missed.${type === 'video' ? 'video' : 'voice'}`);
      else if (meta.outcome === 'started') title = t('call.started');
      else title = t(`call.${type === 'video' ? 'video' : 'voice'}`);
      body.appendChild(_el('div', 'call-title', title));
      let sub = '';
      if (meta.duration) sub = meta.duration;
      else if (_CALL_OUTCOME_KEY[meta.outcome]) sub = t(_CALL_OUTCOME_KEY[meta.outcome]);
      if (sub) body.appendChild(_el('div', 'call-sub', sub));
      chip.appendChild(body);
      return chip;
    }
    case 'pending':
      { const d = _el('div', 'kind-note pending-note', ' ' + t('kind.pending')); d.prepend(iconEl('hourglass')); return d; }
    case 'view-once': {
      const n = _el('div', 'kind-note view-once-note');
      n.appendChild(_el('span', 'view-once-icon', '1'));
      n.appendChild(document.createTextNode(t('kind.viewOnce')));
      return n;
    }
    case 'poll': return buildPollCard(meta);
    case 'location': return buildLocationCard(meta);
    case 'contact': return buildContactCard(msg);
    default: return null;
  }
}
/* One-line description of a non-text kind (position strip, previews). */
function kindPreview(m) {
  const meta = m.meta || {};
  switch (m.kind) {
    case 'call': {
      const type = meta.callType === 'video' ? 'video' : 'voice';
      if (meta.outcome === 'missed') return '📞 ' + t(meta.group ? `call.missedGroup.${type}` : `call.missed.${type}`);
      if (meta.outcome === 'started') return '📞 ' + t('call.started');
      return '📞 ' + t(`call.${type}`) + (meta.duration ? ' · ' + meta.duration : '');
    }
    case 'poll': return '📊 ' + (meta.question || t('kind.poll'));
    case 'location': return '📍 ' + (meta.live ? t('kind.liveLocation') : (meta.place || t('kind.location')));
    case 'contact': return '👤 ' + (_vcfNameFromFile(m.attachment) || t('kind.contact'));
    case 'pending': return '⏳ ' + t('kind.pending');
    case 'view-once': return '① ' + t('kind.viewOnce');
    default: return null;
  }
}
const _NOTICE_ICON = { 'business-notice': '🏢', 'security-notice': '🔒', 'encryption-notice': '🔒', 'disappearing': '⏱️', pinned: '📌', call: '📞' };
function noticeIcon(kind) { return _NOTICE_ICON[kind] || ''; }
/* The same notices, drawn with our icons inside the chat. */
const _NOTICE_SVG = { 'business-notice': 'building', 'security-notice': 'lock', 'encryption-notice': 'lock', 'disappearing': 'timer', pinned: 'pin', call: 'phone' };

function buildPollCard(p) {
  const card = _el('div', 'poll-card');
  const pollLabel = _el('div', 'poll-label', ' ' + t('kind.poll'));
  pollLabel.prepend(iconEl('poll'));
  card.appendChild(pollLabel);
  card.appendChild(_el('div', 'poll-question', p.question || ''));
  const max = Math.max(1, ...p.options.map(o => o.votes));
  for (const o of p.options) {
    const row = _el('div', 'poll-option');
    const top = _el('div', 'poll-option-top');
    top.appendChild(_el('span', 'poll-option-text', o.text));
    top.appendChild(_el('span', 'poll-option-votes', String(o.votes)));
    row.appendChild(top);
    const bar = _el('div', 'poll-bar');
    const fill = _el('div', 'poll-bar-fill');
    fill.style.width = (o.votes / max * 100).toFixed(1) + '%';
    bar.appendChild(fill);
    row.appendChild(bar);
    card.appendChild(row);
  }
  card.appendChild(_el('div', 'poll-total', t('kind.pollVotes', { n: p.totalVotes.toLocaleString() })));
  return card;
}

function buildLocationCard(loc) {
  const card = _el('div', 'location-card' + (loc.live ? ' live' : ''));
  // Drawn pin on a soft grid — no map tiles (the viewer never goes online).
  const art = _el('div', 'location-art');
  art.innerHTML = '<svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>';
  card.appendChild(art);
  const info = _el('div', 'location-info');
  info.appendChild(_el('div', 'location-title', loc.live ? t('kind.liveLocation') : (loc.place || t('kind.location'))));
  if (loc.lat != null && loc.lng != null) {
    info.appendChild(_el('div', 'location-coords', `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`));
  }
  if (loc.url) {
    // An icon, not "↗": that arrow is an emoji in the built-in emoji font.
    const a = _el('a', 'location-link', t('kind.openInMaps') + ' ');
    a.appendChild(iconEl('external'));
    a.href = loc.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.title = t('kind.opensOutside');
    a.addEventListener('click', e => e.stopPropagation());
    info.appendChild(a);
    info.appendChild(_el('div', 'location-hint', t('kind.opensOutside')));
  }
  card.appendChild(info);
  return card;
}

/* ---- vCard (.vcf) — RFC 6350 + vCard 2.1/3.0 quirks ----
   Unfolds continuation lines (leading space/tab), joins QUOTED-PRINTABLE
   soft breaks ("=" at end of line), decodes QP/base64 with the declared
   CHARSET, strips item-group prefixes ("item1.TEL"), unescapes \, \; \n,
   and splits multi-card files. O(file size). */
function parseVCards(text) {
  const raw = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const lines = [];
  for (let i = 0; i < raw.length; i++) {
    let l = raw[i];
    if (/^[ \t]/.test(l) && lines.length) { lines[lines.length - 1] += l.slice(1); continue; }
    while (/ENCODING=QUOTED-PRINTABLE/i.test(l.split(':')[0]) && l.endsWith('=') && i + 1 < raw.length) l = l.slice(0, -1) + raw[++i];
    lines.push(l);
  }
  const cards = [];
  let cur = null;
  for (const l of lines) {
    const c = l.indexOf(':');
    if (c < 0) continue;
    const head = l.slice(0, c), value = l.slice(c + 1);
    const parts = head.split(';');
    const name = parts[0].replace(/^[^.]+\./, '').toUpperCase();
    const params = {};
    for (const p of parts.slice(1)) {
      const [k, v] = p.split('=');
      if (v === undefined) (params.TYPE = (params.TYPE ? params.TYPE + ',' : '') + k.toUpperCase());
      else params[k.toUpperCase()] = (params[k.toUpperCase()] ? params[k.toUpperCase()] + ',' : '') + v.replace(/"/g, '').toUpperCase();
    }
    if (name === 'BEGIN' && /VCARD/i.test(value)) { cur = { names: [], tels: [], emails: [], org: '' }; continue; }
    if (name === 'END') { if (cur) cards.push(cur); cur = null; continue; }
    if (!cur) continue;
    const decoded = _vcDecode(value, params);
    if (name === 'FN') cur.fn = decoded;
    else if (name === 'N' && !cur.n) cur.n = decoded.split(';').filter(Boolean).reverse().join(' ').trim();
    else if (name === 'TEL') cur.tels.push({ value: decoded.replace(/^tel:/i, ''), type: (params.TYPE || '').toLowerCase() });
    else if (name === 'EMAIL') cur.emails.push(decoded);
    else if (name === 'ORG') cur.org = decoded.replace(/;+$/, '').replace(/;/g, ' · ');
  }
  return cards.map(c => ({ name: c.fn || c.n || '', tels: c.tels, emails: c.emails, org: c.org }));
}
function _vcDecode(value, params) {
  const charset = (params.CHARSET || 'UTF-8').toLowerCase();
  let bytes = null;
  if (/QUOTED-PRINTABLE/i.test(params.ENCODING || '')) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      if (value[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(value.substr(i + 1, 2))) { out.push(parseInt(value.substr(i + 1, 2), 16)); i += 2; }
      else out.push(value.charCodeAt(i) & 0xFF);
    }
    bytes = new Uint8Array(out);
  } else if (/^(B|BASE64)$/i.test(params.ENCODING || '')) {
    try { bytes = Uint8Array.from(atob(value.replace(/\s+/g, '')), ch => ch.charCodeAt(0)); } catch (_) { bytes = null; }
  }
  let s = value;
  if (bytes) {
    try { s = new TextDecoder(charset).decode(bytes); } catch (_) { s = new TextDecoder('utf-8').decode(bytes); }
  }
  return s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
}
function _vcfNameFromFile(fname) {
  return String(fname || '').replace(/^\d{6,}-/, '').replace(/\.vcf$/i, '').trim();
}
function buildContactCard(msg) {
  const card = _el('div', 'contact-card');
  const fallback = _vcfNameFromFile(msg.attachment);
  const render = (contacts) => {
    card.replaceChildren();
    const list = contacts.length ? contacts : [{ name: fallback, tels: [], emails: [], org: '' }];
    for (const c of list.slice(0, 3)) {
      const row = _el('div', 'contact-row');
      const name = c.name || fallback || t('kind.contact');
      row.appendChild(_el('div', 'contact-avatar', initialOf(name)));
      const info = _el('div', 'contact-info');
      info.appendChild(_el('div', 'contact-name', name));
      if (c.org) info.appendChild(_el('div', 'contact-sub', c.org));
      for (const tel of c.tels.slice(0, 3)) info.appendChild(_el('div', 'contact-sub', tel.value));
      for (const em of c.emails.slice(0, 2)) info.appendChild(_el('div', 'contact-sub', em));
      row.appendChild(info);
      card.appendChild(row);
    }
    if (list.length > 3) card.appendChild(_el('div', 'contact-more', t('kind.moreContacts', { n: list.length - 3 })));
    const contactLabel = _el('div', 'contact-label', ' ' + t(list.length > 1 ? 'kind.contacts' : 'kind.contact'));
    contactLabel.prepend(iconEl('contact'));
    card.appendChild(contactLabel);
  };
  render([]);
  // The file is read when the card is built (zip entries extract lazily).
  if (msg.attachment && hasMedia(msg.attachment)) {
    getMediaBlob(msg.attachment).then(b => b && b.text()).then(txt => { if (txt) render(parseVCards(txt)); })
      .catch(e => console.warn('[vcard] could not read', msg.attachment, e));
  }
  return card;
}

/* Build an album bubble for a bundle of 3+ consecutive images. */
function buildAlbumEl(firstMsg, firstIdx, bundle) {
  const isMe = firstMsg.sender === state.myName;
  // First/last of run for the album (treated as a single visual unit). The
  // album is "first of its run" if no regular message from the same sender
  // immediately precedes it, and "last of its run" if no regular message
  // from the same sender immediately follows.
  let albumIsFirst = true;
  if (bundle.firstIdx > 0) {
    const prev = state.messages[shownNeighbour(bundle.firstIdx, -1)];
    if (prev && prev.sender === firstMsg.sender && prev.date === firstMsg.date &&
        !prev.isSystem) {
      albumIsFirst = false;
    }
  }
  let albumIsLast = true;
  if (bundle.lastIdx < state.messages.length - 1) {
    const next = state.messages[shownNeighbour(bundle.lastIdx, 1)];
    if (next && next.sender === firstMsg.sender && next.date === firstMsg.date &&
        !next.isSystem) {
      albumIsLast = false;
    }
  }

  const row = document.createElement('div');
  row.className = `msg-row ${isMe ? 'me' : 'them'} album-row` +
    (albumIsFirst ? ' first-of-run' : '') +
    (albumIsLast ? ' last-of-run' : '');
  // Group decoration: same as single-message rows.
  if (isGroupChat() && firstMsg.sender) {
    row.classList.add('group-row');
    applySenderColorVars(row, firstMsg.sender);
  }

  if (state.chatMeta && state.chatMeta.bookmarks && state.chatMeta.bookmarks[firstIdx]) {
    row.classList.add('bookmarked');
  }
  if (state.selectedMsgs && state.selectedMsgs.has(firstIdx)) {
    row.classList.add('msg-selected');
  }

  // Avatar — left side for them, right side for me. Hidden via CSS on
  // non-first-of-run rows. Uses resolved display-name initial.
  let avatarEl = document.createElement('div');
  avatarEl.className = 'msg-avatar';
  const avSrc = getResolvedAvatar(firstMsg.sender);
  if (avSrc) {
    avatarEl.innerHTML = `<img src="${safeImageSrc(avSrc)}" alt="">`;
  } else {
    const dispForLetter = getResolvedDisplayName(firstMsg.sender) || firstMsg.sender || '?';
    avatarEl.textContent = initialOf(dispForLetter);
  }
  if (!isMe) row.appendChild(avatarEl);

  const bubble = document.createElement('div');
  bubble.className = 'bubble album-bubble';

  // Sender label for group chats — uses resolved display name.
  if (!isMe && state.senders.length >= 3) {
    const sn = document.createElement('div');
    sn.className = 'sender-name';
    sn.textContent = getResolvedDisplayName(firstMsg.sender) || firstMsg.sender || '';
    bubble.appendChild(sn);
  }

  const grid = document.createElement('div');
  grid.className = 'album-grid';
  if (bundle.count === 3) grid.classList.add('album-3');
  else grid.classList.add('album-4plus');

  const maxTiles = Math.min(bundle.count === 3 ? 3 : 4, bundle.count);
  for (let i = 0; i < maxTiles; i++) {
    const msgIdx = bundle.members[i];   // the photos it shows (a hidden second copy is skipped)
    const m = state.messages[msgIdx];
    const tile = document.createElement('div');
    tile.className = 'album-tile';
    tile.dataset.fname = m.attachment;
    tile.dataset.photoIdx = msgIdx;   // the right-click / long-press menu acts on this photo
    // Use the existing observer-based lazy load for the image
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.alt = '';
    img.dataset.fname = m.attachment;
    tile.appendChild(img);
    // Resolve URL immediately if cached, else IntersectionObserver in renderAllMessages handles it
    const cached = state.urlCache.get((m.attachment || '').toLowerCase());
    if (cached) img.src = cached;

    if (i === maxTiles - 1 && bundle.count > maxTiles) {
      const overlay = document.createElement('div');
      overlay.className = 'album-overlay';
      overlay.textContent = `+${bundle.count - maxTiles}`;
      tile.appendChild(overlay);
    }

    tile.addEventListener('click', e => {
      e.stopPropagation();
      // Open the bundle gallery so the user can see ALL photos in the album,
      // not only the 4 preview tiles. Click any photo there to launch lightbox.
      openBundleGallery(bundle);
    });
    grid.appendChild(tile);
  }
  bubble.appendChild(grid);

  // Album meta line
  const meta = document.createElement('div');
  meta.className = 'album-meta';
  const countSpan = document.createElement('span');
  countSpan.className = 'album-count';
  countSpan.textContent = t('album.photos', { n: bundle.count });
  const timeSpan = document.createElement('span');
  timeSpan.className = 'msg-time';
  timeSpan.textContent = formatTime(firstMsg.time);
  meta.appendChild(countSpan);
  meta.appendChild(timeSpan);
  bubble.appendChild(meta);

  // Bookmark button
  const bm = document.createElement('button');
  bm.className = 'msg-bookmark';
  bm.title = t('bookmarks.toggle');
  bm.addEventListener('click', e => {
    e.stopPropagation();
    toggleBookmark(parseInt(row.dataset.msgIdx, 10));
  });
  bubble.appendChild(bm);

  // Reactions cluster — if any message in the bundle has reactions, surface
  // them on the album bubble too (collapsing across the bundle).
  // Bundles are {firstIdx, lastIdx, count, members} — `members` (the photos
  // shown) exists since 2026-10-14 and computeBundles always sets it. (An
  // older code path iterated a `members` that did not exist then, which hid
  // every album and aborted jumps — the "can't jump back" bug of 2026-10-10.)
  const bundleReactions = [];
  for (const mi of bundle.members) {
    const bm2 = state.messages[mi];
    if (bm2 && Array.isArray(bm2.reactions)) bundleReactions.push(...bm2.reactions);
  }
  if (bundleReactions.length) {
    bubble.appendChild(buildReactionsCluster(bundleReactions));
  }

  row.appendChild(bubble);
  if (isMe) row.appendChild(avatarEl);
  return row;
}

