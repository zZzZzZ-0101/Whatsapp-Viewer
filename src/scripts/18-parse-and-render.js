async function parseAndRender(text, filename) {
  showLoading(t('parse.parsing'));
  // Yield so loading UI shows; the multilingual lexicon finishes inflating
  // meanwhile (a few ms, once per page).
  await new Promise(r => setTimeout(r, 30));
  await lexiconReady;
  await t2sReady;
  const { messages, mediaCount } = await parseChatText(text);
  // Fingerprints are taken from the parsed lines BEFORE any correction, so a
  // correction finds its message again on every load (see CORRECTIONS).
  await yieldToUI();
  const fps = await assignFingerprints(messages);
  await yieldToUI();
  state.fps = fps;                       // with nothing in between: they belong to these messages
  return renderParsedChat(messages, mediaCount, text, filename);
}

/* One export's text → messages: lines, kinds, post-processing, group-name
   leaks, reactions, replies. Sets state.dateFieldOrder / inferredDateOrder
   for this text. Returns { messages, mediaCount, dateOrder }. */
async function parseChatText(text) {
  // A lone CR ends a line too (old Mac line ends; a file saved again by another
  // tool): split only on LF, it was one line and nothing opened (test:fuzz eol:*).
  const lines = text.split(/\r\n|\r|\n/);
  const totalLines = lines.length;
  const messages = [];
  const senderSet = new Set();
  let mediaCount = 0;
  let current = null;

  // Yield to the UI so the progress bar repaints — by time, not by a line
  // count: every ~200 ms of work (2026-11-24: a yield every 10,000 lines cost
  // ~4 ms of browser timer clamping each, 131 ms idle of 2.6 s at 300k).
  // The clock is read every 2,000 lines: O(1).
  const YIELD_MS = 200;
  let lastYield = performance.now();
  for (let li = 0; li < totalLines; li++) {
    const raw = lines[li];
    const line = cleanLine(raw).trim();
    if (!line) {
      if (current) current.text += '\n';
    } else {
      let m = line.match(RE_IOS) || line.match(RE_AND);
      if (m) {
        if (current) messages.push(current);
        const sender = m[3].trim();
        const body = m[4] || '';
        // Detect attachment / media-omitted markers FIRST.
        // iOS prepends U+200E (LRM) to many lines — not just system messages
        // but also attachment lines and any message containing mixed RTL/LTR
        // text. So we cannot treat LRM alone as a "this is a system message"
        // signal — that would mis-demote real attachments to centred grey
        // text. Attachments are detected upfront so they short-circuit the
        // system check.
        const att = detectAttachment(body);
        // What kind of line is this (call, notice, omitted media, …)?
        const lk = att ? null : classifyLine(body);
        const isMediaOmitted = !att && (MEDIA_OMITTED.test(body) || (lk && lk.kind === 'omitted'));

        // Demote only when the body content itself looks system-ish.
        // (LRM is no longer used as a signal here — the pass-2 sweep below
        // catches the "group name leaked as sender" case structurally,
        // and the no-colon RE_IOS_SYS branch already catches LRM-only lines
        // that don't have a "Name:" colon.)
        // iOS marks its own lines: U+200E right after "Name: " (2026-12-15, B7).
        const colon = raw.indexOf(': ');
        const bodyMarked = colon >= 0 && /^[\u200e\u200f]/.test(raw.slice(colon + 2));
        const looksSystem = !att && !isMediaOmitted && !lk &&
                            (looksLikeSystemMessage(body) || looksLikeGroupActionLine(sender, body) ||
                             (bodyMarked && looksLikeMemberAction(body)));
        if (lk && NOTICE_KINDS.has(lk.kind)) {
          // A notice WhatsApp attributed to a name (iOS does this for the
          // business / security / encryption lines). It's not something that
          // person said: centred pill, and the name is not a participant.
          current = {
            date: m[1], time: m[2], sender: null, actor: sender,
            text: body.trim(), attachment: null, isSystem: true,
            kind: lk.kind, meta: lk.meta,
          };
        } else if (looksSystem) {
          // Re-attach the original sender prefix so the text reads as
          // "Alice created group …" rather than just "created group …".
          const reattachSender = sender && !senderSet.has(sender) && !memberActionNamesActor(body.trim());
          current = {
            date: m[1], time: m[2], sender: null,
            text: reattachSender ? `${sender} ${body.trim()}` : body.trim(),
            attachment: null, isSystem: true,
            _wasSender: reattachSender ? sender : undefined,
          };
        } else {
          senderSet.add(sender);
          current = { date: m[1], time: m[2], sender, text: bodyWithMarks(raw, body), attachment: null, isSystem: false };
          if (lk) { current.kind = lk.kind; current.meta = lk.meta; if (!lk.verified) current.meta.unverified = true; }
          if (att) { current.attachment = att.filename; current.text = att.caption; mediaCount++; }
          else if (isMediaOmitted) {
            current.attachmentMissing = true; current.raw = body; current.text = ''; mediaCount++;
            current.kind = 'omitted'; current.meta = (lk && lk.meta) || { mediaType: null };
          }
        }
      } else {
        // Try system message (no `Name:` after the timestamp).
        m = line.match(RE_IOS_SYS) || line.match(RE_AND_SYS);
        if (m) {
          if (current) messages.push(current);
          const sk = classifyLine(m[3]);
          current = { date: m[1], time: m[2], sender: null, text: m[3].trim(), attachment: null, isSystem: true,
                      kind: sk ? sk.kind : 'system', meta: (sk && sk.meta) || {} };
        } else if (current) {
          // Continuation line (someone's own direction marks kept, as above)
          current.text += (current.text ? '\n' : '') + (current.isSystem ? line : bodyWithMarks(raw, line));
        }
      }
    }
    // Yield + repaint about every YIELD_MS so the reader sees real progress.
    if (li > 0 && li % 2000 === 0 && performance.now() - lastYield > YIELD_MS) {
      showLoadingProgress(t('parse.parsing'), li, totalLines);
      await yieldToUI();
      lastYield = performance.now();
    }
  }
  if (current) messages.push(current);
  // Day-first or month-first? Decided once for the whole file (O(N)); the
  // date caches depend on it.
  state.dateFieldOrder = state.inferredDateOrder = inferDateOrder(messages);
  _parseDateMsCache.clear();
  _formatDateCache.clear();
  // Final progress tick to 100% before moving on to post-processing.
  showLoadingProgress(t('parse.parsing'), totalLines, totalLines);
  await yieldToUI();

  // Post-parse pass: trim leading/trailing newlines, detect deleted-message
  // text (rendered as a muted/italic bubble with a 🚫 icon), and strip the
  // edited-message trailer (flagged for label rendering). Combined into a
  // single loop so we walk `messages` once, yielding every CHUNK_MSGS to
  // keep the UI responsive on multi-100k-message chats.
  const CHUNK_MSGS = 8000;
  for (let mi = 0; mi < messages.length; mi++) {
    const msg = messages[mi];
    msg.text = (msg.text || '').replace(/^\n+|\n+$/g, '');
    // Android repeats a document's name as its caption — WhatsApp shows it once.
    if (msg.attachment && msg.text) {
      const nl = msg.text.indexOf('\n');
      if ((nl < 0 ? msg.text : msg.text.slice(0, nl)).trim() === msg.attachment.trim()) msg.text = nl < 0 ? '' : msg.text.slice(nl + 1);
    }
    finalizeKind(msg);
    if (!msg.isSystem && msg.text && msg.kind === 'text') {
      if (looksLikeDeletedMessage(msg.text)) {
        msg.isDeleted = true;
        msg.deletedBy = msg.sender;
        msg.kind = 'deleted';
      } else {
        const m = msg.text.match(EDITED_TRAILER_RE);
        if (m) {
          msg.edited = true;
          msg.text = msg.text.slice(0, m.index).replace(/\s+$/, '');
        }
      }
    }
    if (mi % CHUNK_MSGS === 0 && mi > 0) {
      showLoadingProgress(t('parse.postprocess'), mi, messages.length);
      await yieldToUI();
    }
  }

  // ===== Group-name leak detection (pass 2) =====
  // Some exports wedge group action lines into the "Sender: text" format,
  // where the "sender" is actually the group name (or another non-person
  // string). The LRM check in pass 1 catches most iOS cases, but Android
  // exports lack the LRM marker entirely. This pass uses two signals:
  //   (a) sender has very few messages (≤2)
  //   (b) every one of those messages either looks like a group action
  //       OR is the empty/system-shape string
  // If both hold, we demote those messages to system and drop the sender.
  // Trade-off: a real participant who only ever wrote "added Alice to group"
  // would be falsely demoted, but that's vanishingly unlikely in practice.
  //
  // IMPORTANT: messages that are pure attachments (text == '' because the
  // detector stripped the attachment marker) are NOT counted as system-
  // looking — otherwise a participant who only sent stickers/photos would
  // get demoted along with their media.
  const senderMsgsMap = new Map();
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m.isSystem || !m.sender) continue;
    if (!senderMsgsMap.has(m.sender)) senderMsgsMap.set(m.sender, []);
    senderMsgsMap.get(m.sender).push(i);
  }
  state.diagnostics = { demotedSenders: [] };
  for (const [sender, idxs] of senderMsgsMap) {
    // A "sender" with more lines is a person — unless every line is a member event
    // ("Cy Ong left" …): then it is the group's name in an export without marks (B7).
    if (idxs.length > 2) {
      const allEvents = idxs.every(i => {
        const m = messages[i], b = (m.text || '').trim();
        return !m.attachment && !m.attachmentMissing && !!b && memberActionByName(b);
      });
      if (!allEvents) continue;                   // active sender — leave alone
    }
    const allLookSystem = idxs.every(i => {
      const m = messages[i];
      // A real attachment (even with no text caption) is NOT a system signal.
      if (m.attachment || m.attachmentMissing) return false;
      const body = (m.text || '').trim();
      // An empty body with NO attachment is suspicious. Combined with the
      // ≤2 message bar, this catches the actual "class comm matters only"
      // pattern where the leak appears as zero-body or system-shape body.
      return !body || looksLikeSystemMessage(body) || looksLikeGroupActionLine(sender, body) || memberActionByName(body);
    });
    if (!allLookSystem) continue;
    // Demote
    for (const i of idxs) {
      const m = messages[i];
      m._wasSender = sender;
      const body = (m.text || '').trim();
      m.text = body ? (memberActionByName(body) ? body : `${sender} ${body}`) : sender;
      m.sender = null;
      m.isSystem = true;
      m.kind = 'system';
      m.attachment = null;
    }
    senderSet.delete(sender);
    state.diagnostics.demotedSenders.push({
      name: sender, msgCount: idxs.length, reason: 'group-action-only',
    });
  }

  // ===== Reactions pass =====
  // WhatsApp exports added reaction lines around 2023. Patterns observed:
  //   en iOS: ‎Alice reacted ❤️ to "original text…"
  //   en iOS: ‎Reacted ❤️ to "original text…"   (when actor is You/implicit)
  //   en And: Alice has reacted to your message with ❤️
  //   zh:    Alice 在“original text…”上回应了 ❤️
  //   zh:    Alice 用 ❤️ 对“original text…”做出了回应
  // We detect these in already-parsed messages, attach the reaction to the
  // *target* message as { by, emoji, time }, and demote the reaction message
  // to a hidden (`isReactionRecord`) record so it doesn't appear as a bubble
  // and doesn't pad the sender's count in stats.
  const REACT_PATTERNS = [
    // English: "X reacted EMOJI to 'text'"  (X optional)
    /^(?:(.+?)\s+)?reacted\s+(\S{1,12}?)\s+to\s+["“"]([^"”"]{0,160})["”"]/i,
    // English alt: "X has reacted to your message with EMOJI"
    /^(.+?)\s+(?:has\s+)?reacted\s+(?:to\s+(?:your|the|this)\s+message\s+)?with\s+(\S{1,12})/i,
    // Chinese: "X 在 '…' 上回应了 EMOJI"  (zh-CN/zh-TW with full-width quotes)
    /^(.+?)\s*\u5728[「《"\u201c]([^」》"\u201d]{0,160})[」》"\u201d]\u4e0a\u56de\u5e94\u4e86?\s*(\S{1,12})/,
    // Chinese alt: "X 用 EMOJI 对 '…' 做出了回应"
    /^(.+?)\s*\u7528\s*(\S{1,12})\s*\u5bf9[「《"\u201c]([^」》"\u201d]{0,160})[」》"\u201d]\u505a\u51fa\u4e86?\u56de\u5e94/,
  ];
  // Extract { actor, emoji, snippet } from a body, or null if not a reaction.
  function _parseReaction(body) {
    if (!body) return null;
    const trimmed = body.trim();
    let m;
    // P1: en "reacted EMOJI to 'text'"
    if ((m = trimmed.match(REACT_PATTERNS[0]))) {
      return { actor: (m[1] || '').trim() || null, emoji: m[2], snippet: m[3] };
    }
    // P2: en "with EMOJI"
    if ((m = trimmed.match(REACT_PATTERNS[1]))) {
      return { actor: m[1].trim(), emoji: m[2], snippet: null };
    }
    // P3: zh "在 '…' 上回应了 EMOJI"
    if ((m = trimmed.match(REACT_PATTERNS[2]))) {
      return { actor: m[1].trim(), emoji: m[3], snippet: m[2] };
    }
    // P4: zh "用 EMOJI 对 '…' 做出了回应"
    if ((m = trimmed.match(REACT_PATTERNS[3]))) {
      return { actor: m[1].trim(), emoji: m[2], snippet: m[3] };
    }
    return null;
  }
  // Attach a reaction to the nearest *preceding* message whose text contains
  // the quoted snippet. Falls back to the immediate predecessor if no snippet
  // (e.g. P2 "with EMOJI" form).
  function _attachReactionTo(reactingIdx, react) {
    let targetIdx = -1;
    const SEARCH_BACK = 80;
    const lo = Math.max(0, reactingIdx - SEARCH_BACK);
    if (react.snippet) {
      // Look for a preceding message whose text starts with the snippet
      // (case-insensitive prefix match — snippets are truncated in exports).
      const needle = react.snippet.toLowerCase().slice(0, 40);
      for (let j = reactingIdx - 1; j >= lo; j--) {
        const cand = messages[j];
        if (!cand || cand.isSystem || cand._isReactionRecord) continue;
        const hay = (cand.text || '').toLowerCase().slice(0, 80);
        if (hay && hay.startsWith(needle)) { targetIdx = j; break; }
      }
    }
    if (targetIdx === -1) {
      // No snippet match — attribute to the most recent non-system, non-reaction msg.
      for (let j = reactingIdx - 1; j >= lo; j--) {
        const cand = messages[j];
        if (cand && !cand.isSystem && !cand._isReactionRecord) { targetIdx = j; break; }
      }
    }
    if (targetIdx === -1) return false;
    const target = messages[targetIdx];
    if (!Array.isArray(target.reactions)) target.reactions = [];
    target.reactions.push({
      by: react.actor || messages[reactingIdx].sender || null,
      emoji: react.emoji,
      time: messages[reactingIdx].time,
    });
    return true;
  }
  let _reactionsFound = 0;
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (msg.isSystem || !msg.text) continue;
    // Quick filter: most messages contain none of the trigger words, so a
    // single test against a combined keyword regex saves a lot of work.
    if (!/react|\u56de\u5e94|reacted/i.test(msg.text)) continue;
    const r = _parseReaction(msg.text);
    if (!r) continue;
    if (_attachReactionTo(i, r)) {
      msg._isReactionRecord = true;
      msg.isSystem = true;       // hide from chat view
      msg.kind = 'system';
      msg.attachment = null;
      _reactionsFound++;
    }
  }
  if (_reactionsFound) {
    state.diagnostics.reactionsAttached = _reactionsFound;
  }

  // ===== Reply / quoted-preview pass =====
  // WhatsApp exports of replies aren't standardised. We handle the most
  // common variants:
  //   (a) "> Some text\nMy reply"   — Markdown-style quote prefix (iOS/Android)
  //   (b) First line is the quoted text, separated by a blank line or LF.
  // For each match, attach { quotedText, quotedSender, quotedIdx } to the
  // message and strip the prefix from the message body. The renderer (added
  // separately) uses these fields to draw the WhatsApp-style quoted-strip.
  //
  // Limitations:
  //  - Plaintext exports don't include the original sender, so we infer it
  //    by snippet-matching against recent preceding messages (same approach
  //    as reactions). If no match, we still render the quote, just without
  //    a "Sender" label or click-to-jump.
  //  - We deliberately do NOT match a single "> " line that *contains*
  //    something quoted from a URL etc — only multi-line patterns where the
  //    structure suggests a reply.
  let _repliesAttached = 0;
  for (let i = 1; i < messages.length; i++) {
    const msg = messages[i];
    if (msg.isSystem || msg._isReactionRecord || !msg.text) continue;
    if (msg.attachment) continue;          // skip media-with-caption for now
    const lines = msg.text.split('\n');
    if (lines.length < 2) continue;
    // Variant (a): first non-empty line(s) start with "> "
    let quoteLines = [];
    let bodyStart = 0;
    for (let li = 0; li < lines.length; li++) {
      const l = lines[li];
      if (l.startsWith('> ')) {
        quoteLines.push(l.slice(2));
        bodyStart = li + 1;
      } else if (l.startsWith('>')) {
        quoteLines.push(l.slice(1));
        bodyStart = li + 1;
      } else if (quoteLines.length) {
        break;                              // end of quote block
      } else {
        break;                              // no quote at all
      }
    }
    if (!quoteLines.length) continue;
    const quotedText = quoteLines.join('\n').trim();
    const newBody = lines.slice(bodyStart).join('\n').trim();
    if (!quotedText || !newBody) continue;  // need both
    // Find the message being replied to by snippet match (≤80 messages back)
    let quotedIdx = -1, quotedSender = null;
    const needle = quotedText.toLowerCase().slice(0, 60);
    const lo = Math.max(0, i - 80);
    for (let j = i - 1; j >= lo; j--) {
      const c = messages[j];
      if (!c || c.isSystem || c._isReactionRecord) continue;
      const hay = (c.text || '').toLowerCase().slice(0, 120);
      if (hay && (hay.startsWith(needle) || hay.includes(needle.slice(0, 30)))) {
        quotedIdx = j;
        quotedSender = c.sender;
        break;
      }
    }
    msg.quotedText = quotedText;
    msg.quotedIdx = quotedIdx >= 0 ? quotedIdx : null;
    msg.quotedSender = quotedSender;
    msg.text = newBody;
    _repliesAttached++;
  }
  if (_repliesAttached) {
    state.diagnostics.repliesAttached = _repliesAttached;
  }

  return { messages, mediaCount, dateOrder: state.inferredDateOrder };
}

/* Show parsed messages: participants, "me", saved chat data and
   corrections, header, indexes, first window. `opts.chatId` overrides the
   chat identity (a combined chat keeps its earliest export's). */
async function renderParsedChat(messages, mediaCount, text, filename, opts = {}) {
  const senderSet = new Set();
  // Determine who is "me" (heuristic: shorter message count = often "me" since the OTHER person exported)
  // But actually: the original poster (whoever you actually are) usually has FEWER messages in their friend's export.
  // We'll just pick the first sender as "them" and second as "me", then offer a swap button.
  // Participants = people who said something. Notice lines (business,
  // security, encryption, disappearing) were never attributed, so a
  // business that only "sent" its notice is not a participant.
  state.corrTouched = [];
  senderSet.clear();
  for (const m of messages) if (!m.isSystem && m.sender && !m._isReactionRecord) senderSet.add(m.sender);
  state.business = detectBusiness(messages, senderSet);
  // "Messages" in every stat = things people said (not calls, notices,
  // pins or system lines).
  state.saidCount = 0;
  for (const m of messages) if (!m.isSystem && !isEventKind(m) && !m._isReactionRecord) state.saidCount++;
  state.senders = Array.from(senderSet);
  if (state.senders.length === 0) {
    state.theirName = 'Unknown'; state.myName = 'Me';
  } else if (state.senders.length === 1) {
    state.theirName = state.senders[0]; state.myName = 'Me';
  } else {
    // Use first appearance order
    const firstAppearance = {};
    for (let i = 0; i < messages.length; i++) {
      const s = messages[i].sender;
      if (s && firstAppearance[s] === undefined) firstAppearance[s] = i;
    }
    const sorted = state.senders.slice().sort((a, b) => firstAppearance[a] - firstAppearance[b]);
    state.theirName = sorted[0];
    state.myName = sorted[1] || sorted[0];
  }

  state.messages = messages;
  state.mediaCount = mediaCount;
  // Reset per-load caches and detect group name from system messages.
  // _senderCounts is computed lazily by getSenderCounts() and other
  // helpers; detectedGroupName is best-effort scrape of "X created group
  // 'Family'" style system messages (see extractGroupNameFromMessages).
  state._senderCounts = null;
  state.detectedGroupName = extractGroupNameFromMessages(messages);

  // Compute unique days
  const days = new Set(messages.map(m => m.date)).size;

  // ----- DIAGNOSTIC: if nothing parsed, show useful info instead of empty UI -----
  if (messages.length === 0 && !text.trim()) {   // an empty file: say so plainly
    showError(t('parse.emptyFile', { file: filename }));
    return;
  }
  if (messages.length === 0) {
    const sampleLines = text.split(/\r\n|\r|\n/, 20);
    // Build a hex preview of the first 64 bytes for encoding diagnosis
    const blob = new Blob([text.slice(0, 64)]);
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0') + ' ';
      if ((i + 1) % 16 === 0) hex += '\n';
    }
    const lineDisplay = sampleLines.map((l, i) =>
      `<div class="pd-line"><span class="pd-no">${i+1}</span><code>${escapeHtml(graphemeCut(l, 220))}</code></div>`
    ).join('');

    // Theme colours (the fixed dark-theme greys were unreadable on light
    // themes), and a way to try another file.
    // Plain words first, with the way to export a chat; the technical details
    // folded away (2026-11-24: a first-time reader who dropped a shopping
    // list got a hex dump and "send these lines to the maintainer").
    mainStage.innerHTML = `
      <div class="parse-diag">
        <h2 class="load-error" role="alert" style="font-weight:600;margin-bottom:8px">${escapeHtml(t('parse.notChat'))}</h2>
        <p style="margin-bottom:6px">${escapeHtml(t('parse.notChatBody', { file: filename }))}</p>
        ${howToExportHtml()}
        <button class="opt-btn ghost" onclick="location.reload()" style="margin:14px 0 18px">${escapeHtml(t('parse.tryAgain'))}</button>
        <details class="pd-details"><summary>${escapeHtml(t('parse.details'))}</summary>
        <p style="margin:10px 0 18px">${t('parse.diagRead', { n: text.length.toLocaleString() })}</p>
        <div class="pd-box" style="font-size:12.5px">${lineDisplay || `<em>${escapeHtml(t('parse.fileEmpty'))}</em>`}</div>
        <h3 style="font-size:12px;text-transform:uppercase;letter-spacing:0.6px;margin-bottom:6px">${escapeHtml(t('parse.firstBytes'))}</h3>
        <pre class="pd-box" style="font-size:11.5px;overflow:auto">${hex.trim()}</pre>
        <p style="margin-top:18px;font-size:13px">${escapeHtml(t('parse.diagReasons'))}</p>
        <ul style="padding-left:22px;margin-top:6px;font-size:13px">${t('parse.diagReasonList')}</ul>
        </details>
      </div>`;
    return;
  }
  // ----- end diagnostic -----

  // Compute chat ID and load any saved metadata (display name, avatars, "me" choice).
  state.chatId = opts.chatId || computeChatId(state.senders, state.messages[0] && state.messages[0].date || '');
  // Another export of the same chat the reader linked (L-26, 29): its saved
  // data lives under the chat it was linked to.
  const linked = await followChatLink(state.chatId, await dbGet(state.chatId));
  state.chatLinkedFrom = linked.from;
  if (linked.from) state.chatId = linked.rec.chatId;
  // Re-checked on every load: older versions stored imports unvalidated (L-11).
  state.chatMeta = sanitizeChatMeta(linked.rec);
  // Always re-read: a chat with no saved bookmarks must not inherit the
  // bookmarks the previous chat kept aside (audit BUG-04).
  if (state.chatMeta && state.chatMeta.bookmarks) state.chatMeta.bookmarks = bookmarksFromStore(state.chatMeta.bookmarks);
  else bookmarksFromStore(null);
  invalidateNameAvatarCache();
  // Photos seen on an earlier visit get their real box before the chat is
  // drawn (cached previews, 27); never wait long for it.
  await Promise.race([previewsOpenChat(), new Promise(r => setTimeout(r, 400))]);

  // Apply per-chat custom background (from chatMeta.customBg) now that
  // chatMeta has been resolved.
  applyChatBackground();

  // Apply persisted "me" choice if present and still valid
  if (state.chatMeta && state.chatMeta.myName && state.senders.includes(state.chatMeta.myName)) {
    state.myName = state.chatMeta.myName;
    state.theirName = state.senders.find(s => s !== state.myName) || state.senders[0];
  }

  // Persisted "removed senders" (not a real participant, e.g. a group-name
  // leak) are applied inside applyCorrections(), after merges.
  // The user's own corrections (Phase 3): kinds, senders, merges, quotes,
  // albums, group/business/date order. O(N + corrections).
  applyCorrections();
  // Whatever was counted since the messages were set (Memories asked for in that moment)
  // was counted without them.
  state.derivedGen = (state.derivedGen | 0) + 1;

  // Update header / stats. Once the contact name reflects the chat (not the
  // generic app title), remove data-i18n so applyTranslations() can't
  // overwrite it back to the app name on a language toggle.
  const nameEl = $('contact-name');
  const subEl = $('contact-sub');
  nameEl.removeAttribute('data-i18n');
  subEl.removeAttribute('data-i18n');
  // updateContactDisplayInHeader() now does the right thing for both
  // 1-on-1 chats AND group chats — sets the name, sub-line, and avatar
  // (default icon or photo) appropriately based on isGroupChat().
  updateContactDisplayInHeader();
  $('s-msgs').textContent = state.saidCount.toLocaleString();
  $('s-days').textContent = days.toLocaleString();
  $('s-media').textContent = mediaCount.toLocaleString();
  $('stats-bar').style.display = 'flex';
  $('toolbar').style.display = 'flex';
  $('timeline-bar').style.display = 'flex';
  setPositionStripVisible(true);
  $('swap-btn').style.display = 'flex';
  $('refresh-menu-wrapper').style.display = 'inline-block';
  document.body.classList.add('chat-open');
  $('contact-info').tabIndex = 0;          // the chat's name opens Contact info (keyboard too)
  $('gallery-btn').style.display = 'flex';
  $('switch-chat-btn').style.display = chatSources.list.length > 1 ? 'flex' : 'none';
  $('analytics-btn').style.display = 'flex';
  $('bookmarks-btn').style.display = 'flex';

  // Hide the landing page (it lives inside main-content and is replaced by chat area later)

  // Pre-compute image bundles (runs of 3+ consecutive image-only messages)
  computeBundles();

  // Build search/date indices. This is the expensive synchronous-feeling
  // phase for big chats; the function yields between chunks so the
  // progress bar can repaint.
  await buildIndices();

  // Chat chrome (swap, reset, refresh menu, toolbar, slider) is wired once
  // per page; only the per-chat date-picker range changes. (L-06: wiring
  // on every load stacked a second copy of every listener per dropped chat
  // — search ran twice per keystroke, the slider rendered twice.)
  if (!wireChatChromeOnce.done) wireChatChromeOnce();
  setDatePickerBounds();

  await renderAllMessages();
  markChatShown();
  showMediaNote();
  showWhoNote();

  // Save / update the chat meta in IndexedDB (incl. counts and last-opened time)
  const metaToSave = state.chatMeta || {
    chatId: state.chatId,
    displayNames: {},
    avatars: {},
  };
  metaToSave.chatId = state.chatId;
  if (!opts.combined) metaToSave.senders = state.senders;
  metaToSave.myName = state.myName;
  if (!opts.combined) {      // a combined chat must not rewrite its earliest export's own summary
    metaToSave.messageCount = state.saidCount;   // what people said, as the header counts it
    metaToSave.firstDate = state.messages[0] && state.messages[0].date;
    metaToSave.lastDate = state.messages[state.messages.length - 1] && state.messages[state.messages.length - 1].date;
    metaToSave.sample = chatSample();      // how another export of this chat finds it (L-26)
  }
  metaToSave.lastOpenedAt = Date.now();
  metaToSave.hiddenFromRecents = false;
  // Group chats: persist the auto-detected group name so the Recent
  // Chats card shows something meaningful even before the user opens
  // the profile modal. A user-set groupName (if present) is preserved —
  // we only fill in detected name when no custom one exists.
  if (isGroupChat()) {
    if (!metaToSave.groupName && state.detectedGroupName) {
      metaToSave.groupName = state.detectedGroupName;
    }
  }
  state.chatMeta = metaToSave;
  await dbPut(metaToSave);
  keepOpenChatText();                        // the list opens it with one click next time (32)
  showKeptTextNote();
  if (typeof maybeShowBackupNudge === 'function') maybeShowBackupNudge();
  markOpenChatInList();                      // the list beside the chat shows which one is open (04)
  resumeReading();                           // back where it was last read (37)
  dayAfterOpen();                            // This day (33)
  // Is this another export of a chat opened before? Asked, never assumed (L-26).
  if (!opts.combined && !state.chatLinkedFrom) offerEarlierChat();
  // Photos the export contains twice: looked for once per chat, when idle.
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => scanPhotoCopiesOnce(), { timeout: 4000 });
  else setTimeout(scanPhotoCopiesOnce, 1500);
}

