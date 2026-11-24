/* ============================================================
   CHAT SIDEBAR (wide screens, 2026-11-24)

   On a computer the chat sat in a 980 px column with empty sides (Lai:
   "how would Apple handle this?"). As in Messages on a Mac and WhatsApp
   on a computer, a wide screen (≥ 1200 px, CSS) now has a column on the
   left that is worth its space:
     - this chat at a glance: messages, days, photos & files, and one tap
       to Media, Memories, Bookmarks;
     - the chat month by month, each month's bar its share of the busiest
       month; a tap goes there; the month being read is marked;
     - the other chats opened in this browser (a tap asks for their files,
       which are never stored).
   Built once per chat (O(N) over the messages for the month counts, a few
   ms at 123k) and on a change of names or bookmarks; the marked month
   follows reading in O(1) (sideSyncMonth, from the "where am I" strip).
   ============================================================ */
let _sideMonthEls = new Map(), _sideMonthOn = null;

function _sideMonthKey(d) {
  const p = dateParts(d);
  return p ? `${p[0]}-${String(p[1] + 1).padStart(2, '0')}` : null;
}

async function renderChatSide() {
  const side = $('chat-side');
  if (!side) return;
  if (!state.messages.length) { side.hidden = true; side.replaceChildren(); return; }
  const gen = state.loadGen;
  // Months: messages people said (notices and calls are not speech).
  const months = new Map();
  for (const m of state.messages) {
    if (m.isSystem || isEventKind(m) || m._isReactionRecord) continue;
    const k = _sideMonthKey(m.date);
    if (k) months.set(k, (months.get(k) || 0) + 1);
  }
  const keys = [...months.keys()].sort().reverse();
  const max = Math.max(1, ...months.values());
  const frag = document.createDocumentFragment();

  // This chat at a glance
  const glance = _el('section', 'side-sec');
  glance.appendChild(_el('h2', 'side-h', t('side.thisChat')));
  const stats = _el('div', 'side-stats');
  for (const [id, key] of [['s-msgs', 'stat.messages'], ['s-days', 'stat.days'], ['s-media', 'stat.media']]) {
    const tile = _el('div', 'side-stat');
    tile.appendChild(_el('b', null, ($(id) && $(id).textContent) || '0'));
    tile.appendChild(_el('span', null, t(key)));
    stats.appendChild(tile);
  }
  glance.appendChild(stats);
  const acts = _el('div', 'side-acts');
  for (const [ic, key, run] of [['gallery', 'side.media', () => openGallery()], ['memories', 'side.memories', () => openAnalytics()], ['star', 'side.bookmarks', () => openBookmarks()]]) {
    const b = _el('button', 'side-act');
    b.type = 'button';
    b.appendChild(iconEl(ic));
    b.appendChild(_el('span', null, t(key)));
    b.addEventListener('click', run);
    acts.appendChild(b);
  }
  glance.appendChild(acts);
  frag.appendChild(glance);

  // Month by month
  const mon = _el('section', 'side-sec side-months');
  mon.appendChild(_el('h2', 'side-h', t('side.months')));
  _sideMonthEls = new Map();
  let year = null;
  for (const k of keys) {
    const [y, mo] = k.split('-');
    if (y !== year) { year = y; mon.appendChild(_el('div', 'side-year', y)); }
    const b = _el('button', 'side-month');
    b.type = 'button';
    b.dataset.month = k;
    const label = CURRENT_LANG === 'zh' ? `${+mo}月` : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+mo - 1];
    b.appendChild(_el('span', 'side-month-name', label));
    const bar = _el('span', 'side-bar');
    const fill = _el('i');
    fill.style.width = Math.max(3, Math.round(months.get(k) / max * 100)) + '%';
    bar.appendChild(fill);
    b.appendChild(bar);
    b.appendChild(_el('span', 'side-month-n', months.get(k).toLocaleString()));
    b.title = t('side.monthTitle', { n: months.get(k).toLocaleString() });
    b.addEventListener('click', () => jumpToISODate(`${k}-01`));
    _sideMonthEls.set(k, b);
    mon.appendChild(b);
  }
  frag.appendChild(mon);

  // Other chats in this browser
  let others = [];
  try { others = (await dbGetAll()).filter(r => r && r.chatId !== state.chatId && r.chatId !== state.chatLinkedFrom && !r.linkedTo && !r.hiddenFromRecents); } catch (_) { /* no saved chats */ }
  if (state.loadGen !== gen) return;
  if (others.length) {
    others.sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0));
    const sec = _el('section', 'side-sec');
    sec.appendChild(_el('h2', 'side-h', t('side.others')));
    for (const r of others.slice(0, 6)) {
      const b = _el('button', 'side-chat');
      b.type = 'button';
      b.appendChild(_el('span', 'side-chat-name', _savedChatName(r)));
      if (r.messageCount) b.appendChild(_el('span', 'side-chat-n', t('library.msgCount', { n: r.messageCount.toLocaleString() })));
      b.addEventListener('click', () => { showCorrToast(t('side.pickFiles', { name: _savedChatName(r) })); $('btn-folder').click(); });
      sec.appendChild(b);
    }
    frag.appendChild(sec);
  }
  side.replaceChildren(frag);
  side.hidden = false;
  _sideMonthOn = null;
  sideSyncMonth();
}

/* The month being read is marked (called with the "where am I" strip). O(1). */
function sideSyncMonth(date) {
  if (!_sideMonthEls.size) return;
  const k = date ? _sideMonthKey(date) : _sideMonthOn;
  if (!k || k === _sideMonthOn && date) return;
  if (_sideMonthOn && _sideMonthEls.get(_sideMonthOn)) _sideMonthEls.get(_sideMonthOn).classList.remove('on');
  const el = _sideMonthEls.get(k);
  if (el) { el.classList.add('on'); if (el.scrollIntoView && $('chat-side').scrollHeight > $('chat-side').clientHeight) el.scrollIntoView({ block: 'nearest' }); }
  _sideMonthOn = k;
}
