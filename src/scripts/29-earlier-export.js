/* ============================================================
   SAME CHAT, NEWER EXPORT (L-26, 2026-11-23)

   A chat's saved data (names, photos, bookmarks and notes, corrections,
   the keepsake) is stored under computeChatId(participants, first date).
   A newer export of the same chat often starts later — WhatsApp trims old
   messages, someone joined or left — so it got a key of its own and none
   of what was saved. Bookmarks and corrections are already stored by
   message fingerprint (L-25), so once the right record is found they land
   on the right messages by themselves; only the chat-level lookup is new.

   - Every save of a single export keeps a small SAMPLE: the fingerprints of
     64 messages spread evenly through it (~700 bytes).
   - When an export is opened on its own (not combined, not linked) and has
     not been answered for, every other saved chat is checked: how many of
     its sample messages — or, for a chat saved before samples existed, of
     its bookmarked and corrected messages — are in this export. An identical
     date, time, sender and text in two different chats is practically
     impossible, so >= 3 found (or all, if it has fewer) and >= 1/4 of them
     means the same conversation. Cost: the export's fingerprints into a Set,
     O(N), then O(sample) per saved chat — a few ms, once per open.
   - The reader is asked, never decided for ("corrections, not silent
     guesses"). "Use it": this export's record gets linkedTo = that chat (a
     pointer; nothing is deleted — rule 3), bookmarks made here meanwhile are
     carried over, and the chat reopens with everything. "It's a different
     chat": remembered (notSameAs), never asked again for that chat.
   - Loading follows linkedTo (renderParsedChat → followChatLink); My
     corrections → "What the viewer worked out" shows the link with
     "Not the same chat", which removes it again.
   Combined chats (16) are not offered: they have their own key, and they
   only follow a link their earliest export already has.
   ============================================================ */
const LINK_SAMPLE = 64;

/* The fingerprints this export is known by, kept with its record. */
function chatSample() {
  const fps = state.fps, n = fps ? fps.length : 0;
  if (!n) return [];
  const out = [], k = Math.min(LINK_SAMPLE, n);
  for (let j = 0; j < k; j++) {
    const i = k === 1 ? 0 : Math.round(j * (n - 1) / (k - 1));
    out.push(fps[i].toString(36));
  }
  return [...new Set(out)];
}

/* A stored record that is only a pointer to another chat's record. Returns
   { rec, from } — the record to use, and this export's own key when a link
   was followed (else null). One hop only: a link never points at a link. */
async function followChatLink(ownId, rec) {
  if (!rec || typeof rec.linkedTo !== 'string' || !rec.linkedTo || rec.linkedTo === ownId) return { rec, from: null };
  const target = await dbGet(rec.linkedTo);
  if (!target || target.linkedTo) return { rec, from: null };
  return { rec: target, from: ownId };
}

/* What a record holds that the reader made — what "Use it" would bring. */
function _savedSummary(r) {
  const n = o => (o && typeof o === 'object' ? Object.keys(o).length : 0);
  const c = r.corrections || {};
  const parts = [];
  const bm = n(r.bookmarks);
  if (bm) parts.push(t(bm === 1 ? 'link.bookmarksOne' : 'link.bookmarks', { n: bm.toLocaleString() }));
  const corr = n(c.msgs) + n(c.rules) + n(c.aliases) + n(c.chat) + n(c.words) + (Array.isArray(c.periods) ? c.periods.length : 0) + n(c.days) + (Array.isArray(r.removedSenders) ? r.removedSenders.length : 0);
  if (corr) parts.push(t(corr === 1 ? 'link.correctionsOne' : 'link.corrections', { n: corr.toLocaleString() }));
  if (n(r.displayNames) || n(r.avatars) || r.groupPhoto || (r.groupName && r.groupName !== state.detectedGroupName) || r.customBg) parts.push(t('link.names'));
  if (r.keepsake && (r.keepsake.title || r.keepsake.note)) parts.push(t('link.keepsake'));
  return parts;
}

/* The name a saved chat goes by (as its card in the library shows it). */
function _savedChatName(r) {
  const senders = r.senders || [];
  if (senders.length >= 3) return r.groupName || t('group.defaultName');
  const me = r.myName || senders[senders.length - 1] || '';
  const other = senders.find(s => s !== me) || senders[0] || '';
  return (r.displayNames && r.displayNames[other]) || other || t('group.defaultName');
}

/* The saved chat this export most likely continues, or null. O(N + Σ sample). */
async function findEarlierChat() {
  if (!state.fps || !state.fps.length || !state.chatMeta || state.chatLinkedFrom) return null;
  const own = state.chatMeta, refused = new Set(Array.isArray(own.notSameAs) ? own.notSameAs : []);
  const all = await dbGetAll();
  let have = null, best = null;
  for (const raw of all) {
    if (!raw || raw.chatId === state.chatId || raw.linkedTo || refused.has(raw.chatId)) continue;
    let keys = Array.isArray(raw.sample) ? raw.sample.filter(k => typeof k === 'string') : [];
    if (!keys.length) {          // saved before samples existed: its bookmarks and corrections
      if (raw.bookmarks && typeof raw.bookmarks === 'object') for (const k of Object.keys(raw.bookmarks)) if (k[0] === 'f') keys.push(k.slice(1));
      const msgs = raw.corrections && raw.corrections.msgs;
      if (msgs && typeof msgs === 'object') keys.push(...Object.keys(msgs));
      keys = [...new Set(keys)].slice(0, 400);
    }
    if (!keys.length) continue;
    if (!have) have = new Set(state.fps);
    let hit = 0;
    for (const k of keys) if (/^[0-9a-z]{1,12}$/.test(k) && have.has(parseInt(k, 36))) hit++;
    if (hit < Math.min(3, keys.length) || hit * 4 < keys.length) continue;
    const r = sanitizeChatMeta(raw);
    if (!r) continue;
    const saved = _savedSummary(r);
    if (!saved.length) continue;     // nothing the reader made there: nothing to bring
    const score = hit / keys.length;
    if (!best || score > best.score) best = { rec: r, score, saved };
  }
  return best;
}

/* After the chat is shown: ask once about a saved chat this export continues. */
async function offerEarlierChat() {
  const old = document.getElementById('link-note');
  if (old) old.remove();
  const gen = state.loadGen;
  let found;
  try { found = await findEarlierChat(); } catch (e) { console.warn('[same chat] not checked', e); return; }
  if (!found || state.loadGen !== gen) return;
  const r = found.rec;
  const note = _corrEl('div', 'media-note copy-note link-note');
  note.id = 'link-note';
  note.setAttribute('role', 'group');
  note.setAttribute('aria-label', t('link.label'));
  const ago = r.lastOpenedAt ? timeAgo(r.lastOpenedAt) : '';
  note.appendChild(_corrEl('span', 'who-q', t(ago ? 'link.question' : 'link.questionNoDate', { name: _savedChatName(r), ago, saved: found.saved.join(t('link.sep')) })));
  const btn = (k, run, cls) => {
    const b = _corrEl('button', 'pm-btn' + (cls ? ' ' + cls : ''), t(k));
    b.type = 'button';
    b.addEventListener('click', async () => { note.remove(); if (state.loadGen === gen) await run(); });
    note.appendChild(b);
  };
  btn('link.use', () => linkToEarlierChat(r.chatId), 'primary');
  btn('link.different', () => refuseEarlierChat(r.chatId));
  btn('copies.notNow', () => {});
  mainStage.appendChild(note);
}

/* "Use it": this export's record points at the saved chat; bookmarks made
   here meanwhile go with it (the saved chat's own win where both have one). */
async function linkToEarlierChat(targetId) {
  const ownId = state.chatId;
  if (!state.chatMeta || ownId === targetId) return;
  state.chatMeta.linkedTo = targetId;
  await dbPut(state.chatMeta);
  const mine = await dbGet(ownId);
  const carried = mine && mine.bookmarks && typeof mine.bookmarks === 'object' ? mine.bookmarks : null;
  if (carried) await dbUpdate(targetId, rec => { rec.bookmarks = { ...carried, ...(rec.bookmarks || {}) }; });
  await reopenCurrentChat();
  showCorrToast(t('link.done', { name: _savedChatName(state.chatMeta || {}) }));
}

/* "It's a different chat": remembered, never asked again for that chat. */
async function refuseEarlierChat(targetId) {
  if (!state.chatMeta) return;
  const list = Array.isArray(state.chatMeta.notSameAs) ? state.chatMeta.notSameAs.filter(x => x !== targetId) : [];
  list.push(targetId);
  state.chatMeta.notSameAs = list.slice(-50);
  await dbPut(state.chatMeta);
}

/* "Not the same chat" (My corrections): the link goes; the export opens
   with its own saved data again, and is not asked about that chat again. */
async function unlinkEarlierChat() {
  const ownId = state.chatLinkedFrom, targetId = state.chatId;
  if (!ownId) return;
  await dbUpdate(ownId, rec => {
    delete rec.linkedTo;
    const list = Array.isArray(rec.notSameAs) ? rec.notSameAs.filter(x => x !== targetId) : [];
    list.push(targetId);
    rec.notSameAs = list.slice(-50);
  });
  await reopenCurrentChat();
  showCorrToast(t('link.undone'));
}
