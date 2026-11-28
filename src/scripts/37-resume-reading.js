/* ============================================================
   CONTINUE WHERE YOU LEFT OFF (2026-11-29). Reopening a chat used to start
   at its newest message every time — for someone who comes back to read a
   chat over weeks or years, the biggest gap left. Now the chat opens at the
   message that was at the top of the screen when it was last read, with a
   quiet notice and "Newest ↓"; at the newest messages it opens there, as
   before. Settings → Behaviour switches it off.

   The place is the message's fingerprint (15-corrections.js), so it finds
   its message again in a newer export of the same chat. Saved 1.5 s after
   the reading stops moving, one field with dbUpdate (never the whole record);
   nothing is saved until the reopening has landed, so the newest-messages
   start never overwrites the place it is about to open.
   Cost: O(1) per scroll frame (a timer); O(n) once per opening (finding the
   fingerprint).
   ============================================================ */
let _resumeTimer = 0, _resumeGen = -1;
function noteReadingPlace(idx) {
  if (settings.resumeReading === false || !state.chatMeta || !state.fps || _resumeGen !== state.loadGen) return;
  clearTimeout(_resumeTimer);
  _resumeTimer = setTimeout(() => {
    const ca = state.chatArea, meta = state.chatMeta;
    if (_resumeGen !== state.loadGen || _scrubbingActive || !ca || !meta || idx >= state.messages.length) return;
    const atEnd = state.renderEndIdx >= state.messages.length && ca.scrollTop + ca.clientHeight >= ca.scrollHeight - 40;
    const place = atEnd ? null : { fp: fpOf(idx), at: Date.now() };
    const cur = meta.lastRead || null;
    if ((cur && cur.fp) === (place && place.fp)) return;
    meta.lastRead = place;
    dbUpdate(meta.chatId, r => { if (place) r.lastRead = place; else delete r.lastRead; }).catch(() => { /* not kept this time: the next stop saves it */ });
  }, 1500);
}
async function resumeReading() {
  const meta = state.chatMeta, gen = state.loadGen;
  _resumeGen = -1;
  const place = meta && meta.lastRead;
  let idx = -1;
  if (settings.resumeReading !== false && place && typeof place.fp === 'string' && state.fps) {
    const want = parseInt(place.fp, 36);
    for (let i = state.fps.length - 1; i >= 0; i--) if (state.fps[i] === want) { idx = i; break; }
  }
  if (idx < 0 || idx >= state.messages.length - 3) { _resumeGen = gen; return; }
  await navigateTo(idx, { block: 'start', flashMs: 0 });
  if (gen !== state.loadGen) return;
  _resumeGen = gen;
  showCorrToast(t('resume.here', { date: formatDate(state.messages[idx].date) }), null, { label: t('resume.newest'), run: () => jumpBtn.click() });
}
