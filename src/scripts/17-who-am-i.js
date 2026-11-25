/* ---- "Which one are you?" — asked once per chat, never blocking ----
   The person reading is often not the one who exported (a friend exported
   the chat for you), so the guess of who "me" is can be wrong from the
   start. A quiet banner above the chat asks; the answer is saved with the
   chat (chatMeta.meConfirmed / meNone) and ⇄ still changes it later. */
function showWhoNote() {
  const old = document.getElementById('who-note');
  if (old) old.remove();
  if (state.senders.length < 2 || (state.chatMeta && state.chatMeta.meConfirmed)) return;
  const counts = new Map(), first = new Map();
  for (const m of state.messages) {
    if (m.isSystem || !m.sender) continue;
    counts.set(m.sender, (counts.get(m.sender) || 0) + 1);
    if (!first.has(m.sender)) first.set(m.sender, m.date);
  }
  const note = _corrEl('div', 'media-note who-note');
  note.id = 'who-note';
  note.setAttribute('role', 'group');
  note.appendChild(_corrEl('span', 'who-q', t('who.question')));
  // The five who said most, then "Others…" for everyone (2026-11-24: twelve
  // took 280 px of a laptop's screen, and the quietest could not be picked).
  const all = state.senders.slice().sort((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0));
  const people = showWhoNote.all ? all : all.slice(0, 5);
  for (const p of people) {
    const b = _corrEl('button', 'pm-btn who-btn');
    b.type = 'button';
    b.dataset.who = p;
    b.appendChild(_corrEl('span', 'who-name', getResolvedDisplayName(p) || p));
    b.appendChild(_corrEl('span', 'who-sub', t('who.subShort', { n: (counts.get(p) || 0).toLocaleString() })));
    b.title = t('who.sub', { n: (counts.get(p) || 0).toLocaleString(), date: formatDate(first.get(p)) });
    b.addEventListener('click', () => setWhoAmI(p));
    note.appendChild(b);
  }
  if (people.length < all.length) {
    const more = _corrEl('button', 'pm-btn who-more', t('who.others', { n: (all.length - people.length).toLocaleString() }));
    more.type = 'button';
    more.addEventListener('click', () => { showWhoNote.all = true; showWhoNote(); showWhoNote.all = false; });
    note.appendChild(more);
  }
  const none = _corrEl('button', 'pm-btn who-none', t('who.none'));
  none.type = 'button';
  none.addEventListener('click', () => setWhoAmI(null));
  note.appendChild(none);
  mainStage.prepend(note);
}
async function setWhoAmI(name) {
  const note = document.getElementById('who-note');
  if (note) note.remove();
  if (!state.chatMeta) state.chatMeta = { chatId: state.chatId, displayNames: {}, avatars: {} };
  state.chatMeta.meConfirmed = true;
  if (name) {
    delete state.chatMeta.meNone;
    if (name !== state.myName) switchActiveUser(name);
    else { state.chatMeta.myName = name; await dbPut(state.chatMeta); }
  } else {
    // Just reading: nobody in the chat is "me" — every line on the left.
    state.chatMeta.meNone = true;
    state.myName = 'Me';
    state.chatMeta.myName = 'Me';
    state.theirName = state.senders[0];
    await enqueueDomOp(async () => {
      forEachRenderedRow((el, m) => { if (!m.isSystem) { el.classList.remove('me'); el.classList.add('them'); } });
    }, { mustRun: true });
    updateContactDisplayInHeader();
    await dbPut(state.chatMeta);
  }
}

