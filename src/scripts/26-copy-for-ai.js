/* ============================================================
   COPY FOR AI — Step 0 of docs/AI_BRIDGE.md (Lai approved, 2026-10-14)

   The reader picks some messages (around one message, one day in Memories,
   or the search results) and gets a block of text to paste into an AI they
   already use. The viewer itself sends NOTHING: this file has no network
   code, the text only reaches the clipboard when the reader presses Copy,
   and they see (and can edit) every character first.

   Least data (AI_BRIDGE rule 4): names → Person A/B… (on by default),
   e-mails, phone numbers and the digits in links always masked
   (`_anonScrubber`, shared with "Copy line for a report"); photos, places
   and contact cards become placeholders; hidden photo copies are left out.
   At most AI_MAX_MSGS messages / AI_MAX_CHARS characters, cut on whole
   characters, and the dialog says when it was cut.
   Cost: O(k + total text) for k chosen messages.
   ============================================================ */
const AI_MAX_MSGS = 2000, AI_MAX_CHARS = 200000;
let _aiIdx = [];            // the chosen messages, in chat order

/* One message as one line: "[date time] Person A: text". */
function aiLine(m, scrub, who) {
  const when = `[${m.date} ${m.time}]`;
  if (m.isSystem || isEventKind(m)) {
    const what = (m.kind && m.kind !== 'text' && typeof kindPreview === 'function' && kindPreview(m)) || m.text || '';
    return `${when} (${scrub(what).replace(/\s*\n\s*/g, ' ')})`;
  }
  let body;
  if (m.isDeleted) body = t('ai.ph.deleted');
  else if (m.kind === 'location') body = t('ai.ph.location');
  else if (m.kind === 'contact') body = t('ai.ph.contact');
  else {
    const mt = memMediaType(m);
    const ph = mt === 'photo' ? 'ai.ph.photo' : mt === 'video' ? 'ai.ph.video' : mt === 'audio' ? 'ai.ph.voice'
      : mt === 'sticker' ? 'ai.ph.sticker' : mt ? 'ai.ph.file' : null;
    const text = m.kind && m.kind !== 'text' && !m.text && typeof kindPreview === 'function' ? (kindPreview(m) || '') : (m.text || '');
    body = (ph ? t(ph) + (text ? ' ' : '') : '') + scrub(text);
  }
  if (m.quotedText) body = `(${t('ai.replyTo', { who: who(m.quotedSender) || '?' })} "${truncateText(scrub(m.quotedText).replace(/\s+/g, ' '), 80)}") ` + body;
  // A message of several lines stays one entry: its later lines are indented.
  return `${when} ${who(m.sender) || '?'}: ${body.replace(/\n/g, '\n    ')}`;
}

/* The text for the chosen messages. `names` true = keep real names. */
function aiExcerpt(indices, { names = false } = {}) {
  const msgs = [];
  for (const i of indices) { const m = state.messages[i]; if (m && !m.hiddenCopy) msgs.push(m); }
  const { scrub, who } = _anonScrubber(msgs, { names: !names });
  const head = t(names ? 'ai.headerNames' : 'ai.header');
  const out = [head, ''];
  let chars = head.length + 1, n = 0, cut = false;
  for (const m of msgs) {
    if (n >= AI_MAX_MSGS) { cut = true; break; }
    const line = aiLine(m, scrub, who);
    if (chars + 1 + line.length > AI_MAX_CHARS) {
      const room = AI_MAX_CHARS - chars - 1;
      if (room > 40) { out.push(graphemeCut(line, room)); n++; }
      cut = true;
      break;
    }
    out.push(line); chars += 1 + line.length; n++;
  }
  const text = out.join('\n');
  return { text, n, total: msgs.length, chars: text.length, cut };
}

/* ---- the three ways in ---- */
function aiAround(idx, before = 20, after = 20) {
  const from = Math.max(0, idx - before), to = Math.min(state.messages.length - 1, idx + after);
  const out = [];
  for (let i = from; i <= to; i++) out.push(i);
  return out;
}
function aiDay(day) {
  const model = memModel(), k = day - model.d0, out = [];
  if (k < 0 || k >= model.D) return out;
  for (let i = model.first[k]; i >= 0 && i < model.N && model.msgDay[i] === day; i++) out.push(i);
  return out;
}

/* ---- the preview ---- */
function openAiCopy(indices, what) {
  if (!indices || !indices.length) return;
  _aiIdx = indices.slice().sort((a, b) => a - b);
  $('ai-what').textContent = what;
  $('ai-names').checked = true;
  renderAiCopy();
  $('ai-modal').classList.add('open');
  trapFocus($('ai-modal'));
  $('ai-copy').focus({ preventScroll: true });
}
function renderAiCopy() {
  const x = aiExcerpt(_aiIdx, { names: !$('ai-names').checked });
  $('ai-text').value = x.text;
  $('ai-text').scrollTop = 0;
  let size = t('ai.size', { n: x.n.toLocaleString(), chars: x.chars.toLocaleString() });
  if (x.cut) size += ' ' + t('ai.cut', { total: x.total.toLocaleString(), max: AI_MAX_MSGS.toLocaleString(), chars: AI_MAX_CHARS.toLocaleString() });
  $('ai-size').textContent = size;
}
function closeAiCopy() {
  releaseFocusFrom($('ai-modal'));
  $('ai-modal').classList.remove('open');
  $('ai-text').value = '';       // nothing kept once the dialog is closed
  _aiIdx = [];
}
$('ai-names').addEventListener('change', renderAiCopy);
$('ai-cancel').addEventListener('click', closeAiCopy);
$('ai-modal').addEventListener('click', e => { if (e.target === $('ai-modal')) closeAiCopy(); });
$('ai-copy').addEventListener('click', async () => {
  // What is copied is what the reader sees — including their own edits.
  if (await copyToClipboard($('ai-text').value)) { closeAiCopy(); showCorrToast(t('ai.copied')); }
  else { $('ai-text').focus(); $('ai-text').select(); showCorrToast(t('ai.copyFailed')); }
});
$('sp-ai').addEventListener('click', () => {
  const view = state.searchPanelMatchesView || [];
  openAiCopy(view, t('ai.whatSearch', { n: view.length.toLocaleString() }));
});
