/* ============================================================
   AVATAR / CONTACT DISPLAY HELPERS
   ============================================================ */

/* ---------- Untrusted image URLs (L-11) ----------
   Avatars, group photos and backgrounds come from the user's uploads — or
   from an imported backup JSON, which anyone could have crafted. Only a
   base64 data:image URL (or one of our own blob: URLs) may reach an <img
   src> or a CSS url(); anything else (a remote URL, a quote that breaks out
   of the attribute, javascript:) counts as "no image". Both forms contain
   only characters that are inert in HTML attributes and CSS strings.
   O(length) per distinct value; callers cache per sender. */
function safeImageSrc(v) {
  if (typeof v !== 'string') return '';
  if (/^data:image\/[a-z0-9.+-]{1,40};base64,[A-Za-z0-9+/]*={0,2}$/i.test(v)) return v;
  if (/^blob:[A-Za-z0-9:/._%-]+$/.test(v)) return v;
  return '';
}
function cssUrl(v) {
  const src = safeImageSrc(v);
  return src ? 'url("' + src + '")' : 'none';
}

/* Visit the rows that exist — exactly the render window (L-03 invariant) —
   instead of all N messages. O(window) ≤ MAX_RENDERED. */
function forEachRenderedRow(fn) {
  const end = Math.min(state.renderEndIdx, state.messageEls.length);
  for (let i = state.renderStartIdx; i < end; i++) {
    const el = state.messageEls[i];
    if (el) fn(el, state.messages[i], i);
  }
}

function setAvatarDisplay(letter, dataUrl) {
  const av = $('avatar');
  if (!av) return;
  dataUrl = safeImageSrc(dataUrl);
  if (dataUrl) {
    av.innerHTML = `<img src="${safeImageSrc(dataUrl)}" alt="">`;
  } else {
    av.innerHTML = '';
    av.textContent = letter || '?';
  }
}

/* Memo caches for per-message lookups. Invalidated when displayNames /
   avatars change (profile save, swap, chat load). With 100k+ messages this
   saves a meaningful amount of object-property work during render. */
const _nameCache = new Map();
const _avatarCache = new Map();
function invalidateNameAvatarCache() {
  _nameCache.clear();
  _avatarCache.clear();
  if (typeof _mentionIdx !== 'undefined') _mentionIdx = null;   // mentions show the reader's names (24)
}

function getResolvedDisplayName(senderName) {
  if (!senderName) return '';
  if (_nameCache.has(senderName)) return _nameCache.get(senderName);
  let v = senderName;
  if (state.chatMeta && state.chatMeta.displayNames && state.chatMeta.displayNames[senderName]) {
    v = state.chatMeta.displayNames[senderName];
  }
  _nameCache.set(senderName, v);
  return v;
}

function getResolvedAvatar(senderName) {
  if (!senderName) return null;
  if (_avatarCache.has(senderName)) return _avatarCache.get(senderName);
  let v = null;
  if (state.chatMeta && state.chatMeta.avatars && state.chatMeta.avatars[senderName]) {
    v = safeImageSrc(state.chatMeta.avatars[senderName]) || null;
  }
  _avatarCache.set(senderName, v);
  return v;
}

/* ============================================================
   GROUP CHAT HELPERS
   - isGroupChat()      → true if 3+ unique non-system senders
   - getSenderHue(name) → stable 0..359 hue for a sender
   - getResolvedGroupName() / getGroupParticipantCount()
   - extractGroupNameFromMessages() → scrape system messages
   - buildGroupCollageAvatar() → 2x2 mini avatar for the header
   These are used by render, header, profile modal, user switcher,
   recent chats panel — anywhere chat identity is presented.
   ============================================================ */

function isGroupChat() {
  const o = corrChat('group');
  if (o !== undefined) return o;          // the user said so (Phase 3)
  // A group-only system line (group name, "created group", invite link…)
  // or 3+ people who actually said something. Businesses and notice-only
  // senders are never counted (they are not in state.senders).
  return !!state.detectedGroupName || (state.senders && state.senders.length >= 3);
}

/* ---------- Sender colour palette ----------
   A curated 16-colour palette inspired by WhatsApp's group-chat sender
   colours. Each entry has:
     - bg / bg2:        the gradient stops for the avatar background
     - label:           the sender-name label colour for DARK theme (bright)
     - labelLight:      the sender-name label colour for LIGHT theme (deeper)
     - hue:             an HSL hue (0..359) — kept so any existing CSS that
                        references `var(--sh)` continues to work
   Teal is intentionally omitted so participants never collide with the
   accent green used for "me". */
const SENDER_COLORS = [
  { bg: '#E91E63', bg2: '#AD1457', label: '#F48FB1', labelLight: '#AD1457', hue: 340 }, // 0  Pink
  { bg: '#9C27B0', bg2: '#6A1B9A', label: '#CE93D8', labelLight: '#7B1FA2', hue: 291 }, // 1  Purple
  { bg: '#673AB7', bg2: '#4527A0', label: '#B39DDB', labelLight: '#512DA8', hue: 262 }, // 2  Deep Purple
  { bg: '#3F51B5', bg2: '#283593', label: '#9FA8DA', labelLight: '#303F9F', hue: 231 }, // 3  Indigo
  { bg: '#2196F3', bg2: '#1565C0', label: '#64B5F6', labelLight: '#186FC5', hue: 207 }, // 4  Blue
  { bg: '#03A9F4', bg2: '#0277BD', label: '#4FC3F7', labelLight: '#0274B2', hue: 199 }, // 5  Light Blue
  { bg: '#00BCD4', bg2: '#00838F', label: '#4DD0E1', labelLight: '#007784', hue: 187 }, // 6  Cyan
  { bg: '#8BC34A', bg2: '#558B2F', label: '#AED581', labelLight: '#4B7A29', hue:  88 }, // 7  Light Green
  { bg: '#CDDC39', bg2: '#9E9D24', label: '#DCE775', labelLight: '#73731A', hue:  66 }, // 8  Lime
  { bg: '#FFC107', bg2: '#FF8F00', label: '#FFD54F', labelLight: '#AB5910', hue:  45 }, // 9  Amber
  { bg: '#FF9800', bg2: '#E65100', label: '#FFB74D', labelLight: '#C34500', hue:  36 }, // 10 Orange
  { bg: '#FF5722', bg2: '#BF360C', label: '#FF8A65', labelLight: '#BF360C', hue:  14 }, // 11 Deep Orange
  { bg: '#F44336', bg2: '#C62828', label: '#E57373', labelLight: '#C62828', hue:   4 }, // 12 Red
  { bg: '#EC407A', bg2: '#AD1457', label: '#F06292', labelLight: '#C2185B', hue: 340 }, // 13 Pink Accent
  { bg: '#795548', bg2: '#3E2723', label: '#BCAAA4', labelLight: '#5D4037', hue:  16 }, // 14 Brown
  { bg: '#607D8B', bg2: '#37474F', label: '#90A4AE', labelLight: '#455A64', hue: 200 }, // 15 Blue Grey
];

/* Hash a sender name to one of SENDER_COLORS. Uses FNV-1a on bytes, then
   modulo palette size — this distributes much more evenly than the old
   golden-ratio approach which clustered short names around the same hue
   (the visible bug: "R U ge" and "Sheng bo" both ended up green). */
const _colorIdxCache = new Map();
function _hashColorIndex(name) {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % SENDER_COLORS.length;
}
/* People in this chat never share a colour (L-17: Alex and Mei were both
   orange). Each keeps their hashed colour unless someone earlier in
   alphabetical order already has it; then they take the next free one in
   an order that keeps neighbours far apart on the colour wheel. Stable for
   a given set of people; O(P) once per chat. */
const _DISTINCT_ORDER = [4, 11, 1, 7, 13, 6, 9, 3, 12, 14, 2, 10, 5, 15, 0, 8];
// An empty Map, not null: before anyone is known the key is '' as well, and
// a chat with no participants yet must still get colours (it crashed).
let _colorAssign = new Map(), _colorAssignKey = '';
let _colorAssignFor = null, _colorAssignLen = -1;
function _chatColorIndex(name) {
  const people = (state.senders || []);
  // Same list as last time (the common case — every row build asks): O(1).
  if (people === _colorAssignFor && people.length === _colorAssignLen) return _colorAssign.get(name);
  _colorAssignFor = people; _colorAssignLen = people.length;
  const key = people.join('\u0001');
  if (key !== _colorAssignKey) {
    _colorAssignKey = key;
    _colorAssign = new Map();
    const used = new Set();
    for (const p of [...people].sort()) {
      let idx = _hashColorIndex(p);
      if (used.has(idx)) idx = _DISTINCT_ORDER.find(i => !used.has(i)) ?? idx;
      used.add(idx);
      _colorAssign.set(p, idx);
    }
  }
  return _colorAssign.get(name);
}
function getSenderColorIndex(name) {
  if (!name) return 0;
  const inChat = _chatColorIndex(name);
  if (inChat !== undefined) return inChat;
  if (_colorIdxCache.has(name)) return _colorIdxCache.get(name);
  const idx = _hashColorIndex(name);
  _colorIdxCache.set(name, idx);
  return idx;
}
function getSenderColors(name) { return SENDER_COLORS[getSenderColorIndex(name)]; }
/* Apply all CSS vars to an element so the per-sender CSS rules pick up
   the right palette colours. */
function applySenderColorVars(el, name) {
  if (!el || !name) return;
  const c = getSenderColors(name);
  el.style.setProperty('--sh', c.hue);
  el.style.setProperty('--sh-bg', c.bg);
  el.style.setProperty('--sh-bg2', c.bg2);
  el.style.setProperty('--sh-label', c.label);
  el.style.setProperty('--sh-label-light', c.labelLight);
}

/* Stable 0–359 hue for a sender name. Returns the hue of the palette entry
   so that any code reading just the hue still produces consistent colours
   with the avatar / label. */
function getSenderHue(senderName) {
  if (!senderName) return 160; // default-teal
  // Same colour as everywhere else (no separate cache that could keep
  // another chat's colours — L-17).
  return getSenderColors(senderName).hue;
}

/* Default group icon — two overlapping silhouettes, WhatsApp-style.
   White fill, applied via .pm-group-photo svg.group-icon CSS class. */
/* One of our line icons (the #icon-sprite symbols) as markup / an element. */
function icon(name, cls) { return `<svg class="ic${cls ? ' ' + cls : ''}" aria-hidden="true" focusable="false"><use href="#i-${name}"/></svg>`; }
function iconEl(name, cls) { const t = document.createElement('template'); t.innerHTML = icon(name, cls); return t.content.firstChild; }

/* Default group icon (as in current WhatsApp): the front person on the
   left; the second one behind on the right, cut back by an even gap
   (paths computed for a 1.4-unit gap — no masks, so it draws the same
   inside hidden or cloned elements). */
const GROUP_ICON_SVG = `<svg class="group-icon" viewBox="0 0.75 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <circle cx="9" cy="8.5" r="4"/>
  <path d="M12.946 4.814A4 4 0 1 1 12.946 12.186A5.4 5.4 0 0 0 12.946 4.814Z"/>
  <path d="M5.5 14H12.5A4 4 0 0 1 16.5 18V19.5A1.5 1.5 0 0 1 15 21H3A1.5 1.5 0 0 1 1.5 19.5V18A4 4 0 0 1 5.5 14Z"/>
  <path d="M16.612 14.5H18.5A4 4 0 0 1 22.5 18.5V19.5A1.5 1.5 0 0 1 21 21H17.9V18A5.4 5.4 0 0 0 16.612 14.5Z"/>
</svg>`;

/* Resolve the group name. Order of preference:
     1. chatMeta.groupName (user-edited)
     2. state.detectedGroupName (parsed from system messages)
     3. fallback: t('group.defaultName')
*/
function getResolvedGroupName() {
  if (state.chatMeta && state.chatMeta.groupName) return state.chatMeta.groupName;
  if (state.detectedGroupName) return state.detectedGroupName;
  return t('group.defaultName');
}

/* Try to extract the group's name from system messages. WhatsApp emits
   lines like:
     "X created group "Family""
     "Group name was changed to "Family""
     "You created group "Family""
     "X 创建了群组「家人」"   (Chinese variants — see patterns)
   Returns the name string, or null if nothing useful is found. */
const GROUP_NAME_PATTERNS = [
  // Most common: "<who> created group "<name>"" or You created
  /(?:created group|created this group|created a group)[^"“「]*["“「]([^"”」]{1,80})["”」]/i,
  // "Group name changed to "X""
  /(?:group name (?:was )?changed to|renamed (?:this )?group to|changed (?:the )?group name to)[^"“「]*["“「]([^"”」]{1,80})["”」]/i,
  // Chinese: "创建了群组「X」" / "创建群组「X」" / "创建了群聊「X」"
  /(?:创建了?群(?:组|聊)|创建了?群)[^「《"]*[「《"]([^」》"]{1,80})[」》"]/,
  // Chinese: "群名(称)?(已)?(被)?(更|修)改为「X」"
  /群(?:名|名称)(?:已|被)?(?:更|修)?改为[「《"]([^」》"]{1,80})[」》"]/,
  // Traditional Chinese: 群組名稱
  /(?:建立了?群(?:組|聊))[^「《"]*[「《"]([^」》"]{1,80})[」》"]/,
];
function extractGroupNameFromMessages(messages) {
  // Only scan system messages, and only the first ~200 of them (group-name
  // setups happen near the start; this keeps the scan O(small)).
  let scanned = 0;
  for (let i = 0; i < messages.length && scanned < 200; i++) {
    const m = messages[i];
    if (!m.isSystem) continue;
    scanned++;
    const text = m.text || '';
    for (const re of GROUP_NAME_PATTERNS) {
      const match = text.match(re);
      if (match && match[1]) {
        const name = match[1].trim();
        if (name && name.length <= 80) return name;
      }
    }
  }
  return null;
}

/* Count of unique non-system senders. */
function getGroupParticipantCount() {
  return (state.senders || []).length;
}

/* The topbar avatar of a group without a photo: the default group icon. */
function setGroupDefaultAvatar() {
  const av = $('avatar');
  if (!av) return;
  av.classList.add('group-default');
  av.innerHTML = GROUP_ICON_SVG;
}

function updateContactDisplayInHeader() {
  // Business chats carry a badge (from the business notice WhatsApp writes).
  $('biz-badge').style.display = state.business ? '' : 'none';
  // ----- Group chats: show group name + participant count, group avatar
  if (isGroupChat()) {
    const groupName = getResolvedGroupName();
    $('contact-name').textContent = groupName;
    // Who is in it, as WhatsApp shows it ("Alex, Jordan, Priya, You"); the
    // count stays in the tooltip (L-17).
    const others = state.senders.filter(p => p !== state.myName).map(p => getResolvedDisplayName(p) || p);
    if (state.senders.includes(state.myName)) others.push(t('group.you'));
    $('contact-sub').textContent = truncateText(others.join(', '), 90);
    $('contact-sub').title = t('group.subtitle', { n: getGroupParticipantCount() });
    // A custom group photo, else the default group icon.
    const groupPhoto = safeImageSrc(state.chatMeta && state.chatMeta.groupPhoto);
    const av = $('avatar');
    if (groupPhoto) {
      av.classList.remove('group-default');
      av.innerHTML = `<img src="${safeImageSrc(groupPhoto)}" alt="">`;
    } else {
      setGroupDefaultAvatar();
    }
    return;
  }
  // ----- 1-on-1: original behaviour
  const realName = state.theirName;
  const display = getResolvedDisplayName(realName);
  $('contact-name').textContent = display;
  // Restore the sub-line to the chat stats (may have been overwritten by
  // a previous group-chat session)
  $('contact-sub').title = '';
  if (state.messages && state.messages.length) {
    const days = new Set(state.messages.map(m => m.date)).size;
    $('contact-sub').textContent = t(days === 1 ? 'header.chatStatsOneDay' : 'header.chatStats', {
      n: (state.saidCount || 0).toLocaleString(), days: days.toLocaleString(), media: state.fileMap.size.toLocaleString(),
    });
  }
  const av = $('avatar');
  av.classList.remove('group-default');
  const photo = getResolvedAvatar(realName);
  setAvatarDisplay(initialOf(display), photo);
}

/* ============================================================
   ACTIVE-USER SWITCHING
   Core operation for both 1-on-1 swap and group "view as another
   participant". Takes a sender name from state.senders and:
     1. Updates state.myName / state.theirName
     2. Re-tags every rendered .msg-row with the right me/them class
     3. Re-positions the avatar (it sits on the right for "me",
        left for "them" — via CSS `order`, no DOM moves needed)
     4. Refreshes the header (group or 1-on-1) and persists choice
   For groups, this is essentially a perspective change — the chat
   stays the same, but bubbles align around the chosen "me".
   ============================================================ */

function switchActiveUser(newMeName) {
  if (!newMeName || !state.senders.includes(newMeName)) return;
  if (newMeName === state.myName) return;
  state.myName = newMeName;
  // theirName is mostly used for the 1-on-1 header. In a group, the
  // header uses the group name, so theirName just points to whatever
  // first "other" sender is — enough to keep the existing 1-on-1 code
  // paths happy.
  state.theirName = state.senders.find(s => s !== newMeName) || state.senders[0];
  // Re-tag every rendered message row. Cheap — only touches DOM elements
  // currently in the window, which is bounded by MAX_RENDERED. Through the
  // DOM queue, so it never lands between a window build and its swap.
  enqueueDomOp(async () => {
    forEachRenderedRow((el, m) => {
      if (m.isSystem) return;
      const isMe = m.sender === state.myName;
      el.classList.toggle('me', isMe);
      el.classList.toggle('them', !isMe);
    });
  }, { mustRun: true });
  // Header: "me" changed, so the 1-on-1 contact name/photo may change.
  updateContactDisplayInHeader();
  // Persist.
  if (!state.chatMeta) {
    state.chatMeta = { chatId: state.chatId, displayNames: {}, avatars: {} };
  }
  state.chatMeta.myName = newMeName;
  state.chatMeta.meConfirmed = true;          // the reader chose (⇄ or "Which one are you?")
  delete state.chatMeta.meNone;
  state.chatMeta.lastOpenedAt = Date.now();
  dbPut(state.chatMeta);
  const who = document.getElementById('who-note');
  if (who) who.remove();
}

/* User-switcher popover: build participant rows and show it under
   the swap button. Used for group chats only. */
function openUserSwitcher(anchorEl) {
  const popover = $('user-switcher');
  if (!popover) return;
  // Position: directly under the anchor button, but right-aligned so
  // long names don't push the popover off-screen. Falls back to a
  // sensible default if anchor isn't passed.
  // A hidden anchor (on a phone the swap button lives in ⋮) measures 0×0
  // at the far left: then the ⋮ button is the anchor. Always kept on screen.
  if (anchorEl && anchorEl.getBoundingClientRect && !anchorEl.getBoundingClientRect().width) anchorEl = $('refresh-menu-btn');
  if (anchorEl && anchorEl.getBoundingClientRect) {
    const rect = anchorEl.getBoundingClientRect();
    // Right edge of popover aligns with right edge of button + small offset
    popover.style.top = Math.max(6, rect.bottom + 6) + 'px';
    popover.style.right = Math.max(6, Math.min(window.innerWidth - 120, window.innerWidth - rect.right)) + 'px';
    popover.style.left = '';   // clear any prior left positioning
  }
  // Build rows. Sort by message count desc so most-active participants
  // are easiest to find. "Me" is shown but highlighted as current.
  const counts = getSenderCounts();
  const sorted = state.senders.slice().sort((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0));
  // Header (i18n) + rows
  popover.innerHTML = '';
  const header = document.createElement('div');
  header.className = 'us-header';
  header.textContent = t('userSwitcher.title');
  popover.appendChild(header);
  for (const s of sorted) {
    const row = document.createElement('div');
    row.className = 'us-row' + (s === state.myName ? ' active' : '');
    row.setAttribute('role', 'menuitemradio');
    row.setAttribute('aria-checked', s === state.myName ? 'true' : 'false');
    // Avatar
    const av = document.createElement('div');
    av.className = 'us-avatar';
    const photo = getResolvedAvatar(s);
    if (photo) {
      av.innerHTML = `<img src="${safeImageSrc(photo)}" alt="">`;
    } else {
      const c = getSenderColors(s);
      av.style.background = `linear-gradient(135deg, ${c.bg}, ${c.bg2})`;
      const disp = getResolvedDisplayName(s) || s;
      av.textContent = initialOf(disp);
    }
    row.appendChild(av);
    // Name + msg count
    const nameWrap = document.createElement('div');
    nameWrap.className = 'us-name-wrap';
    const name = document.createElement('div');
    name.className = 'us-name';
    name.textContent = getResolvedDisplayName(s) || s;
    nameWrap.appendChild(name);
    const cnt = document.createElement('div');
    cnt.className = 'us-count';
    cnt.textContent = t('userSwitcher.msgCount', { n: (counts.get(s) || 0).toLocaleString() });
    nameWrap.appendChild(cnt);
    row.appendChild(nameWrap);
    // Checkmark for the active one
    const check = document.createElement('span');
    check.className = 'us-check';
    check.textContent = '✓';
    row.appendChild(check);
    // Click to switch
    row.addEventListener('click', () => {
      switchActiveUser(s);
      closeUserSwitcher();
    });
    popover.appendChild(row);
  }
  popover.classList.add('open');
  // Close on outside click / Esc — wire one-shot listeners that clean
  // themselves up. Defer attachment to next tick so the opening click
  // doesn't immediately close the popover.
  setTimeout(() => {
    document.addEventListener('click', _userSwitcherOutsideClick, true);
    document.addEventListener('keydown', _userSwitcherEsc);
  }, 0);
}

function closeUserSwitcher() {
  const popover = $('user-switcher');
  if (!popover) return;
  popover.classList.remove('open');
  document.removeEventListener('click', _userSwitcherOutsideClick, true);
  document.removeEventListener('keydown', _userSwitcherEsc);
}

function _userSwitcherOutsideClick(e) {
  const popover = $('user-switcher');
  const btn = $('swap-btn');
  if (!popover) return;
  if (popover.contains(e.target)) return;
  if (btn && btn.contains(e.target)) return; // click on swap-btn toggles
  closeUserSwitcher();
}
function _userSwitcherEsc(e) {
  if (e.key === 'Escape') closeUserSwitcher();
}

/* Get / lazily compute per-sender message counts. Used by the
   user-switcher popover, the group header, and the participants
   list in the profile modal. Cleared when a new chat loads. */
function getSenderCounts() {
  if (state._senderCounts) return state._senderCounts;
  const counts = new Map();
  for (const m of state.messages) {
    if (!m.sender) continue;
    counts.set(m.sender, (counts.get(m.sender) || 0) + 1);
  }
  state._senderCounts = counts;
  return counts;
}

