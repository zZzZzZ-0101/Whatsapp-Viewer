/* ============================================================
   OPTION E STEP 3 (Lai, 2026-11-25): immersive reading and the ⌘K box.

   IMMERSIVE — F (or ⚙ → Immersive reading, or ⌘K) puts away
   everything that is not the chat: the list, the header, the timeline, This
   day. What stays: the "where am I" pill, the chat's name in a small chip,
   and a floating dock at the bottom (search or jump, photos, Memories,
   bookmarks, back). F or Esc brings everything back. Nothing is rebuilt —
   it is one class on <body>, so the chat does not move under the reader.

   ⌘K (Ctrl+K) — one box for everything: type a date ("2024-09-27",
   "2024年9月", "27/9/2024" in this chat's own day/month order), a word to
   search for, a chat's name, or what you want ("photos", "设置"). ↑ ↓ to
   choose, Enter to go, Esc to close. Building the list is O(commands +
   chats) per keystroke; the date is parsed by a few regular expressions and
   found by the existing binary search (jumpToISODate).
   ============================================================ */
function isImmersive() { return document.body.classList.contains('immersive'); }
let _immDay = false;      // This day was open before: it comes back with the rest
function setImmersive(on) {
  if (on && !state.messages.length) return;
  if (!!on === isImmersive()) return;
  if (on) { _immDay = _day.open; if (_day.open) closeDayPanel(true); }
  document.body.classList.toggle('immersive', !!on);
  if (!on && _immDay) { _immDay = false; openDayPanel(); }
  $('imm-chip').hidden = !on;
  $('imm-dock').hidden = !on;
  if (on) {
    $('imm-name').textContent = $('contact-name').textContent;
    const av = $('imm-avatar');
    av.replaceChildren();
    const src = $('avatar');
    const cs = getComputedStyle(src);
    av.style.background = cs.backgroundImage !== 'none' ? cs.backgroundImage : cs.backgroundColor;
    av.style.color = cs.color;              // the header's letter colour (white on a dark avatar, the accent on a light one)
    const img = src.querySelector('img');
    if (img) { const c = img.cloneNode(); c.alt = ''; av.appendChild(c); } else av.textContent = src.textContent;
  }
}
function toggleImmersive() { setImmersive(!isImmersive()); }
$('imm-exit').addEventListener('click', () => setImmersive(false));
$('imm-chip').addEventListener('click', () => setImmersive(false));
$('imm-cmdk').addEventListener('click', () => openCmdk());
$('imm-gallery').addEventListener('click', () => openGallery());
$('imm-memories').addEventListener('click', () => openAnalytics());
$('imm-bookmarks').addEventListener('click', () => openBookmarks());
$('immersive-item').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); closeHeaderMenu(); toggleImmersive(); });
$('cmdk-item').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); closeHeaderMenu(); openCmdk(); });

const _typing = el => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
document.addEventListener('keydown', e => {
  // ⌘K / Ctrl+K: the box, from anywhere (also while typing).
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault();
    if ($('cmdk').classList.contains('open')) closeCmdk(); else openCmdk();
    return;
  }
  // Esc with nothing open over the chat: back from immersive (also when the
  // focus was left in a box — but not the search box, where Esc clears it).
  // An open layer takes Esc first: the overlay dispatcher stops this listener.
  if (e.key === 'Escape' && isImmersive() && _openLayerCount() === 0 && e.target.id !== 'search-input'
      && !(e.target.closest && e.target.closest('[data-own-esc]'))) { setImmersive(false); return; }
  if (e.metaKey || e.ctrlKey || e.altKey || _typing(e.target)) return;
  // F: immersive, when nothing else is open over the chat.
  if ((e.key === 'f' || e.key === 'F') && state.messages.length && _openLayerCount() - (_day.open ? 1 : 0) === 0) {
    e.preventDefault();
    toggleImmersive();
    return;
  }
});

/* ---------------- ⌘K ---------------- */
const _cmdk = { items: [], sel: 0, chats: [] };
const CMDK_COMMANDS = [
  { id: 'newest', key: 'cmd.newest', icon: 'down', chat: true, run: () => navigateTo(state.messages.length - 1) },
  { id: 'oldest', key: 'cmd.oldest', icon: 'up', chat: true, run: () => navigateTo(0, { block: 'start' }) },
  { id: 'day', key: 'cmd.day', icon: 'calendar', chat: true, run: () => { setImmersive(false); openDayPanel(); } },
  { id: 'otd', key: 'cmd.otd', icon: 'memories', chat: true, run: () => openAnalytics('today') },
  { id: 'memories', key: 'cmd.memories', icon: 'memories', chat: true, run: () => openAnalytics() },
  { id: 'year', key: 'cmd.year', icon: 'memories', chat: true, run: () => yrOpenLatest() },
  { id: 'numbers', key: 'cmd.numbers', icon: 'numbers', chat: true, run: () => openAnalytics('numbers') },
  { id: 'gallery', key: 'cmd.gallery', icon: 'gallery', chat: true, run: () => openGallery() },
  { id: 'bookmarks', key: 'cmd.bookmarks', icon: 'star', chat: true, run: () => openBookmarks() },
  { id: 'immersive', key: 'cmd.immersive', icon: 'expand', chat: true, run: () => toggleImmersive() },
  { id: 'contact', key: 'cmd.contact', icon: 'contact', chat: true, run: () => openProfileModal() },
  { id: 'corrections', key: 'cmd.corrections', icon: 'edit', chat: true, run: () => openCorrModal() },
  { id: 'copies', key: 'cmd.copies', icon: 'gallery', chat: true, run: () => openCopiesPanel('all') },
  { id: 'pdf', key: 'cmd.pdf', icon: 'print', chat: true, run: () => openChatPdfModal() },
  { id: 'archive', key: 'cmd.archive', icon: 'keepsake', chat: true, run: () => openArchiveModal() },
  { id: 'open', key: 'cmd.open', icon: 'plus', chat: false, run: () => (IS_IOS ? $('in-zip') : $('in-folder')).click() },
  { id: 'settings', key: 'cmd.settings', icon: 'settings', chat: false, run: () => openSettings() },
  { id: 'info', key: 'cmd.info', icon: 'info', chat: false, run: () => openInfoModal() },
];
/* A typed date → YYYY-MM-DD, or null. "2024-09-27", "2024/9/27", "2024.9",
   "2024年9月27日", "2024年9月", "2024", and "27/9/2024" or "9/27/2024" in
   this chat's own day/month order. */
function cmdkDate(q) {
  const s = q.trim();
  let y, m = 1, d = 1, x;
  if ((x = /^(\d{4})\s*(?:[-/.年]\s*(\d{1,2})\s*(?:[-/.月]\s*(\d{1,2})\s*日?|月)?)?$/.exec(s))) { y = +x[1]; if (x[2]) m = +x[2]; if (x[3]) d = +x[3]; }
  else if ((x = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s))) {
    y = +x[3];
    if (state.dateFieldOrder === 'mdy') { m = +x[1]; d = +x[2]; } else { d = +x[1]; m = +x[2]; }
  } else return null;
  if (!(y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  if (d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;    // 31 Feb is not a day (it rolled into March)
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function _cmdkBuild(q) {
  const out = [];
  const chat = state.messages.length > 0;
  const ql = q.trim().toLowerCase();
  if (chat && ql) {
    const iso = cmdkDate(q);
    if (iso) {
      const [y, m, d] = iso.split('-').map(Number);
      const label = new Intl.DateTimeFormat(CURRENT_LANG === 'zh' ? 'zh-CN' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(y, m - 1, d));
      out.push({ icon: 'calendar', label: t('cmdk.jumpTo', { date: label }), run: () => jumpToISODate(iso) });
    }
  }
  for (const c of CMDK_COMMANDS) {
    if (c.chat && !chat) continue;
    const label = t(c.key);
    if (ql && !label.toLowerCase().includes(ql) && !c.id.includes(ql)) continue;
    out.push({ icon: c.icon, label, run: c.run });
  }
  for (const meta of _cmdk.chats) {
    const name = recentChatName(meta);
    if (ql && !name.toLowerCase().includes(ql)) continue;
    if (meta.chatId === state.chatId && chat) continue;
    out.push({ icon: 'chats', label: t('cmdk.chat', { name }), run: async () => { if (!(await openKeptChat(meta.chatId))) (IS_IOS ? $('in-zip') : $('in-folder')).click(); } });
    if (!ql && out.length > 12) break;
  }
  if (ql.length >= 2 && typeof runCrossChatSearch === 'function') {
    const rawQ = q.trim();
    out.push({
      icon: 'chats',
      label: t('cmdk.searchAllChats', { q: truncateText(rawQ, 32) }),
      run: () => {
        setImmersive(false);
        const inp = $('cl-search');
        if (inp) {
          if (inp.parentNode) inp.parentNode.style.display = '';
          inp.value = rawQ;
          inp.focus();
          refreshRecentChats();
        }
        runCrossChatSearch(rawQ);
      },
    });
  }
  if (chat && ql.length >= 1) out.push({ icon: 'search', label: t('cmdk.searchFor', { q: truncateText(q.trim(), 40) }), run: () => { $('search-input').value = q.trim(); doSearch(q.trim()); } });
  return out;
}
function _cmdkRender() {
  const list = $('cmdk-list');
  _cmdk.items = _cmdkBuild($('cmdk-input').value);
  if (_cmdk.sel >= _cmdk.items.length) _cmdk.sel = 0;
  const frag = document.createDocumentFragment();
  _cmdk.items.forEach((it, i) => {
    const li = document.createElement('li');
    li.id = 'cmdk-opt-' + i;
    li.className = 'cmdk-opt' + (i === _cmdk.sel ? ' on' : '');
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', i === _cmdk.sel ? 'true' : 'false');
    li.appendChild(iconEl(it.icon));
    const sp = document.createElement('span');
    sp.textContent = it.label;
    li.appendChild(sp);
    li.addEventListener('mousemove', () => { if (_cmdk.sel !== i) { _cmdk.sel = i; _cmdkMark(); } });
    li.addEventListener('click', () => _cmdkRun(i));
    frag.appendChild(li);
  });
  if (!_cmdk.items.length) { const li = document.createElement('li'); li.className = 'cmdk-none'; li.textContent = t('cmdk.none'); frag.appendChild(li); }
  list.replaceChildren(frag);
  _cmdkMark();
}
function _cmdkMark() {
  const opts = $('cmdk-list').querySelectorAll('.cmdk-opt');
  opts.forEach((o, i) => { o.classList.toggle('on', i === _cmdk.sel); o.setAttribute('aria-selected', i === _cmdk.sel ? 'true' : 'false'); });
  const on = opts[_cmdk.sel];
  if (on) { $('cmdk-input').setAttribute('aria-activedescendant', on.id); on.scrollIntoView({ block: 'nearest' }); }
  else $('cmdk-input').removeAttribute('aria-activedescendant');
}
function _cmdkRun(i) {
  const it = _cmdk.items[i];
  if (!it) return;
  closeCmdk();
  try { const r = it.run(); if (r && r.catch) r.catch(e => console.error(e)); } catch (e) { console.error(e); }
}
async function openCmdk(prefill) {
  const box = $('cmdk');
  if (box.classList.contains('open')) return;
  closeHeaderMenu();
  _cmdk.sel = 0;
  $('cmdk-input').value = prefill || '';
  box.classList.add('open');
  trapFocus(box);
  $('cmdk-input').focus();
  _cmdkRender();
  try { _cmdk.chats = (await dbGetAll()).filter(m => !m.hiddenFromRecents && !m.linkedTo).sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0)); } catch (_) { _cmdk.chats = []; }
  if (box.classList.contains('open')) _cmdkRender();
}
function closeCmdk() {
  const box = $('cmdk');
  if (!box.classList.contains('open')) return;
  box.classList.remove('open');
  releaseFocusFrom(box);
}
$('cmdk-input').addEventListener('input', () => { _cmdk.sel = 0; _cmdkRender(); });
$('cmdk-input').addEventListener('keydown', e => {
  const n = _cmdk.items.length;
  if (e.key === 'ArrowDown') { e.preventDefault(); if (n) { _cmdk.sel = (_cmdk.sel + 1) % n; _cmdkMark(); } }
  else if (e.key === 'ArrowUp') { e.preventDefault(); if (n) { _cmdk.sel = (_cmdk.sel - 1 + n) % n; _cmdkMark(); } }
  else if (e.key === 'Enter') { e.preventDefault(); _cmdkRun(_cmdk.sel); }
});
$('cmdk').addEventListener('click', e => { if (e.target === $('cmdk')) closeCmdk(); });
