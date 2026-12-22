/* ============================================================
   CORRECTIONS — the user's own fixes to what the viewer guessed
   (Phase 3, "human-in-the-loop"). Nothing here touches the export:
   corrections live in chatMeta.corrections (IndexedDB, per chat, part of
   every backup) and are re-applied on every load. Each one can be undone
   on its own.

   Identity: every message gets a fingerprint — cyrb53, a 53-bit string
   hash, of its parsed date, time, sender, text and attachment, plus an
   occurrence number for identical lines — taken before any correction. So
   a correction finds its message again after a re-open and in a newer
   export of the same chat. Stored as base-36 strings; at runtime the
   hashes live in one Float64Array (8 bytes per message).

   Apply: restore the originals of the messages touched last time
   (O(touched)), then ONE pass over the messages applies chat-level, merge,
   wording-rule and per-message corrections (Map lookups, O(1) each), then
   the derived model (participants, business, counts) is rebuilt — O(N + C)
   for N messages and C corrections, with no re-parse.
   ============================================================ */
const CORR_KINDS = ['text', 'call', 'notice', 'deleted', 'omitted'];
const RULE_KEY_MAX = 4000;   // first lines longer than this get no "same wording" rule
const _CORR_FIELDS = ['kind', 'meta', 'isSystem', 'sender', 'actor', 'isDeleted', 'deletedBy', 'text', 'raw',
  'attachmentMissing', 'quotedIdx', 'quotedSender', 'reactions', '_wasSender', 'hiddenCopy'];

/* Data generation: bumps on a new chat AND when corrections rebuild the
   derived model, so idle index builders never commit stale results. */
function dataGen() { return state.loadGen * 1e6 + (state.derivedGen | 0); }

/* cyrb53 (public-domain string hash by bryc): two 32-bit lanes mixed into
   53 bits; O(length), no allocation. Collisions at 123k messages ≈ 1e-6. */
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch; i < str.length; i++) {
    ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
/* In slices of 100 ms, so the progress bar goes on moving (0.35 s in one go at 500k). */
async function assignFingerprints(messages) {
  const fps = new Float64Array(messages.length);
  // hash → times seen: a table in two typed arrays, half full at most (2026-12-22: a Map of
  // 500k numbers took as long as the hashing). A slot with count 0 is free.
  let size = 1024;
  while (size < messages.length * 2) size *= 2;
  const mask = size - 1, key = new Float64Array(size), times = new Uint32Array(size);
  let t0 = performance.now();
  for (let i = 0; i < messages.length; i++) {
    if ((i & 8191) === 8191 && performance.now() - t0 >= 100) { await yieldToUI(); t0 = performance.now(); }
    const m = messages[i];
    // Direction marks don't count: the text keeps the ones people typed
    // (2026-10-15), and every fingerprint stays what it was before — so
    // bookmarks and corrections saved earlier still find their message.
    const body = (m.raw != null ? m.raw : (m.text || '')).replace(/[\u200E\u200F\u202A-\u202E]/g, '');
    const h = cyrb53(`${m.date}\u0001${m.time}\u0001${m.sender || m.actor || m._wasSender || ''}\u0001${body}\u0001${m.attachment || ''}`);
    let slot = (h >>> 0) & mask;                // the hash's low 32 bits are well mixed
    while (times[slot] && key[slot] !== h) slot = (slot + 1) & mask;
    const n = times[slot]++;
    key[slot] = h;
    fps[i] = n ? cyrb53(h.toString(36) + '#' + n) : h;
  }
  return fps;
}
function fpOf(idx) { return state.fps && idx >= 0 && idx < state.fps.length ? state.fps[idx].toString(36) : ''; }
function corrStore(create) {
  if (!state.chatMeta) {
    if (!create) return null;
    state.chatMeta = { chatId: state.chatId, displayNames: {}, avatars: {} };
  }
  let c = state.chatMeta.corrections;
  if (!c && create) c = state.chatMeta.corrections = sanitizeCorrections({}, () => {});
  return c || null;
}
function corrChat(key) {
  const c = corrStore(false);
  const e = c && c.chat && c.chat[key];
  return e ? e.v : undefined;
}
function resolveAlias(name, c) {
  c = c || corrStore(false);
  if (!c || !name || !c.aliases[name]) return name;
  // Follow A→B→C. The UI never stores a loop, but a backup could: then every
  // name in the loop resolves to the same one (the alphabetically first),
  // so they still count as one person.
  const path = [];
  let cur = name;
  while (c.aliases[cur] && !path.includes(cur) && path.length < 64) { path.push(cur); cur = c.aliases[cur].to; }
  if (path.includes(cur)) return path.slice(path.indexOf(cur)).sort()[0];
  return cur;
}
function isAlbumSplit(firstIdx) {
  const c = corrStore(false);
  if (!c || !state.fps) return false;
  const r = c.msgs[fpOf(firstIdx)];
  return !!(r && r.album === 'split');
}
function isRewindHidden(idx) {
  const c = corrStore(false);
  const r = c && state.fps ? c.msgs[fpOf(idx)] : null;
  return !!(r && r.rewind === 'hidden');
}
/* All hidden memories as numeric fingerprints — one O(C) build, then an
   O(1) check per message (Rewind scans every message). */
function hiddenRewindFps() {
  const c = corrStore(false), out = new Set();
  if (c) for (const [fp, r] of Object.entries(c.msgs)) if (r.rewind === 'hidden') out.add(parseInt(fp, 36));
  return out;
}
/* Hidden periods (Lai: "hide a hard time"): excluded from analytics and
   Rewind, never from the chat itself. P is tiny, so O(P) per message. */
function hiddenPeriodsMs() {
  const c = corrStore(false);
  if (!c || !c.periods.length) return null;
  return c.periods.map(p => [Date.parse(p.from + 'T00:00:00'), Date.parse(p.to + 'T23:59:59')]);
}
function inHiddenPeriod(m, periods) {
  if (!periods) return false;
  const ts = parseDateMs(m.date);
  if (!ts) return false;
  for (const [a, b] of periods) if (ts >= a && ts <= b) return true;
  return false;
}
function hiddenWords() {
  const c = corrStore(false);
  return c && Object.keys(c.words).length ? new Set(Object.keys(c.words)) : null;
}
/* The first line of what the export said — the key of a wording rule. */
function bodyKey(m) {
  const raw = m.raw != null ? m.raw : (m.text || '');
  return normLine(String(raw).split('\n')[0]);
}

function _touch(i) {
  const m = state.messages[i];
  if (!m._orig) {
    const o = {};
    for (const f of _CORR_FIELDS) o[f] = m[f];
    m._orig = o;
    state.corrTouched.push(i);
  }
  return m;
}
function _restoreOriginals() {
  for (const i of state.corrTouched) {
    const m = state.messages[i];
    if (!m || !m._orig) continue;
    for (const f of _CORR_FIELDS) { if (m._orig[f] === undefined) delete m[f]; else m[f] = m._orig[f]; }
    delete m._orig;
  }
  state.corrTouched = [];
}
/* Turn a message into the kind the user chose. `who` is the person for
   kinds that someone sends (the sheet asks when the line had nobody). */
function _setKind(m, k, who) {
  if (!k || !CORR_KINDS.includes(k.k)) return;
  who = who || m.sender || m.actor || m._wasSender || null;
  m.isDeleted = false; delete m.deletedBy;
  if (k.k === 'notice') {
    if (who) m.actor = who;
    m.sender = null; m.isSystem = true; m.kind = 'system'; m.meta = {};
    return;
  }
  if (!who) return;                                  // a person's message needs a person
  m.isSystem = false; m.sender = who;
  if (k.k === 'text') {
    if (m.attachmentMissing && !m.attachment) { m.attachmentMissing = false; m.text = m.raw != null ? m.raw : m.text; }
    m.kind = 'text'; m.meta = {};
    const n = emojiOnlyCount(m.text);
    if (n) m.meta.jumbo = n;
  } else if (k.k === 'call') {
    m.kind = 'call';
    m.meta = { callType: k.callType === 'video' ? 'video' : 'voice', outcome: k.outcome === 'missed' ? 'missed' : 'answered', group: false };
  } else if (k.k === 'deleted') {
    m.kind = 'deleted'; m.isDeleted = true; m.deletedBy = who; m.meta = {};
  } else if (k.k === 'omitted') {
    if (m.raw == null) m.raw = m.text;
    m.kind = 'omitted'; m.attachmentMissing = true; m.text = ''; m.meta = { mediaType: null };
  }
}

/* Apply every stored correction to state.messages and rebuild the derived
   model. Safe to call repeatedly (always starts from the originals). */
function applyCorrections() {
  _restoreOriginals();
  const msgs = state.messages;
  const c = corrStore(false);
  // Date order: the user's choice, else what inferDateOrder decided.
  const order = (c && c.chat.dateOrder && c.chat.dateOrder.v) || state.inferredDateOrder;
  if (order !== state.dateFieldOrder) {
    state.dateFieldOrder = order;
    _parseDateMsCache.clear();
    _formatDateCache.clear();
  }
  if (c && msgs.length) {
    const hasAliases = Object.keys(c.aliases).length > 0;
    const hasRules = Object.keys(c.rules).length > 0;
    // Resolve every fingerprint the corrections mention in one sweep.
    const want = new Map();                          // numeric fp → index (filled below)
    for (const [fp, r] of Object.entries(c.msgs)) {
      want.set(parseInt(fp, 36), -1);
      if (r.quote) want.set(parseInt(r.quote, 36), -1);
    }
    if (want.size) for (let i = 0; i < msgs.length; i++) if (want.has(state.fps[i])) want.set(state.fps[i], i);
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (m._isReactionRecord) continue;
      if (hasAliases) {
        const s = m.sender && c.aliases[m.sender] ? resolveAlias(m.sender, c) : null;
        const a = m.actor && c.aliases[m.actor] ? resolveAlias(m.actor, c) : null;
        const q = m.quotedSender && c.aliases[m.quotedSender] ? resolveAlias(m.quotedSender, c) : null;
        const rx = Array.isArray(m.reactions) && m.reactions.some(r => r.by && c.aliases[r.by]);
        if (s || a || q || rx) {
          _touch(i);
          if (s) m.sender = s;
          if (a) m.actor = a;
          if (q) m.quotedSender = q;
          if (rx) m.reactions = m.reactions.map(r => (r.by && c.aliases[r.by] ? { ...r, by: resolveAlias(r.by, c) } : r));
        }
      }
      if (hasRules && !m.attachment) {
        const rule = c.rules[bodyKey(m)];
        if (rule) { _touch(i); _setKind(m, rule.kind); }
      }
    }
    for (const [fp, r] of Object.entries(c.msgs)) {
      const i = want.get(parseInt(fp, 36));
      if (i == null || i < 0) continue;              // not in this export
      const m = msgs[i];
      if (r.sender || r.kind || r.quote !== undefined || r.copy) _touch(i);
      // A second copy of a photo the export contains twice: kept in the
      // export, not shown (Lai, 2026-10-14 — see 25-photo-copies.js).
      if (r.copy === 'hidden' && m.attachment) m.hiddenCopy = true;
      const who = r.sender ? resolveAlias(r.sender, c) : null;
      if (r.kind) _setKind(m, r.kind, who);
      else if (who && !m.isSystem) m.sender = who;
    }
    // Quotes last, so the quoted sender reflects every other correction.
    for (const [fp, r] of Object.entries(c.msgs)) {
      if (r.quote === undefined) continue;
      const i = want.get(parseInt(fp, 36));
      if (i == null || i < 0 || !msgs[i].quotedText) continue;
      const j = r.quote ? want.get(parseInt(r.quote, 36)) : -1;
      msgs[i].quotedIdx = j >= 0 ? j : null;
      msgs[i].quotedSender = j >= 0 ? msgs[j].sender : null;
    }
  }
  // "Not a real participant" (profile → remove) is applied last, after
  // merges and corrections, so a merged or re-attributed line follows it —
  // and it is restored like any correction, never stacked on stale originals.
  const removed = (state.chatMeta && state.chatMeta.removedSenders) || [];
  if (removed.length) {
    const rs = new Set(removed);
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (!m.sender || !rs.has(m.sender)) continue;
      _touch(i);
      m._wasSender = m.sender; m.sender = null; m.isSystem = true; m.kind = 'system';
    }
  }
  // A reply names whoever sent the message it quotes, after every correction
  // above (a "sent by someone else", a line made a notice, a participant
  // removed) — not only for quotes corrected by hand (audit BUG-05). O(N).
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    if (m.quotedIdx == null || m.isSystem) continue;
    const q = msgs[m.quotedIdx];
    const who = q && !q.isSystem ? q.sender || null : null;
    if (q && m.quotedSender !== who) { _touch(i); m.quotedSender = who; }
  }
  deriveChatModel();
  state.corrKey = _corrKey();
}
/* The corrections that change what is counted, as a short key: all but the words hidden with
   ✕, and the people who are "not a real participant" (kept beside the corrections). Taken
   when they are applied, not when they are saved: a second correction saved while the first
   was being taken in gave the first one's counts its own key, and they stayed (2026-12-22).
   Read as they will be read when the chat is opened again (same fields, same order), so a
   key kept with the chat still fits then. O(corrections). */
function _corrKey() {
  const raw = corrStore(false), c = raw && sanitizeCorrections(raw, () => {}), rest = {};
  if (c) for (const k of Object.keys(c)) {
    const v = c[k];
    if (k === 'words' || k === 'v' || (v && typeof v === 'object' && !Object.keys(v).length)) continue;
    rest[k] = v;
  }
  const removed = (state.chatMeta && state.chatMeta.removedSenders) || [];
  if (removed.length) rest.removed = removed;
  const s = JSON.stringify(rest);
  return `${s.length}|${cyrb53(s)}`;
}

/* Participants, "me", business and counts from the (corrected) messages. */
function deriveChatModel() {
  const msgs = state.messages;
  const removed = new Set((state.chatMeta && state.chatMeta.removedSenders) || []);
  const seen = new Set(), order = [];
  let said = 0;
  let media = 0;
  for (const m of msgs) {
    if ((m.attachment || m.attachmentMissing) && !m.hiddenCopy) media++;
    if (m.isSystem || m._isReactionRecord || m.hiddenCopy) continue;   // a hidden second copy is not said twice
    if (m.sender && !removed.has(m.sender) && !seen.has(m.sender)) { seen.add(m.sender); order.push(m.sender); }
    if (!isEventKind(m)) said++;
  }
  state.senders = order;
  state.saidCount = said;
  state.mediaCount = media;
  state._senderCounts = null;
  const me = resolveAlias(state.myName);
  if (state.chatMeta && state.chatMeta.meNone && order.length) {
    // The reader said they are none of these ("just reading").
    state.myName = 'Me'; state.theirName = order[0];
  } else if (order.length >= 2) {
    if (order.includes(me)) state.myName = me;
    else if (!order.includes(state.myName)) state.myName = order[1];
    state.theirName = order.find(s => s !== state.myName) || order[0];
  } else if (order.length === 1) {
    // One person left in the export: they are "them" unless the user said
    // that person is "me" (same as the parser's default).
    state.theirName = order[0];
    state.myName = me === order[0] ? order[0] : 'Me';
  } else {
    state.theirName = 'Unknown'; state.myName = 'Me';
  }
  const biz = corrChat('business');
  const detected = detectBusiness(msgs, seen);
  state.business = biz === false ? null : (biz === true ? (detected || { name: isGroupChat() ? null : state.theirName }) : detected);
  invalidateNameAvatarCache();
}

/* After the user changes a correction: persist, re-apply, rebuild what
   depends on the messages, and re-render the visible window from scratch
   through the single DOM mutator. O(N + C) plus one window build. */
async function commitCorrections() {
  const gen = state.loadGen;
  let saved = true;
  try { saved = (await dbPut(state.chatMeta)) !== false; } catch (e) { saved = false; console.warn('[corrections] save failed', e); }
  if (gen !== state.loadGen || !state.chatArea) return saved;   // another chat opened meanwhile — it applies its own
  state.derivedGen = (state.derivedGen | 0) + 1;
  applyCorrections();
  computeBundles();
  buildImageList();
  await buildIndices({ keepRows: true });
  if (gen !== state.loadGen) return saved;
  setDatePickerBounds();
  scheduleSearchIndex();
  state.wordList = null; state.wordFreq = null; scheduleWordIndex();
  updateContactDisplayInHeader();
  $('s-msgs').textContent = state.saidCount.toLocaleString();
  $('s-media').textContent = state.mediaCount.toLocaleString();
  await enqueueDomOp(async () => {
    if (gen !== state.loadGen || !state.chatArea) return;
    // Where the reader is NOW (inside the op: earlier queued ops have run).
    const centre = getDisplayableIdx(topVisibleIdx());
    // Rows were built from the old messages: rebuild the window from scratch
    // (`fresh` builds every row anew and commits the refs only after the one
    // atomic swap — if a builder throws, the old window stays intact).
    await renderWindowAround(centre, null, { fresh: true });
    if (!scrollMsgIntoView(centre, 'start')) {
      await new Promise(r => requestAnimationFrame(r));
      scrollMsgIntoView(centre, 'start');
    }
  }, { mustRun: true });
  const q = $('search-input') && $('search-input').value.trim();
  if (q) doSearch(q, { keepPosition: true });     // refresh matches, don't jump
  if ($('analytics') && $('analytics').classList.contains('open')) refreshAnalyticsBody();
  return saved;
}

/* Validate corrections from storage or an imported backup (L-11 rules:
   nothing unexpected survives; every string is length-capped). */
function sanitizeCorrections(raw, bad) {
  const plain = v => v && typeof v === 'object' && !Array.isArray(v);
  if (!plain(raw)) { bad(); return undefined; }
  const str = (v, max = 200) => typeof v === 'string' && v.length > 0 && v.length <= max;
  const FP = /^[0-9a-z]{1,12}$/;
  const at = v => (typeof v === 'number' && isFinite(v) ? v : 0);
  const kind = k => {
    if (!plain(k) || !CORR_KINDS.includes(k.k)) return null;
    const o = { k: k.k };
    if (k.k === 'call') { o.callType = k.callType === 'video' ? 'video' : 'voice'; o.outcome = k.outcome === 'missed' ? 'missed' : 'answered'; }
    return o;
  };
  // Maps keyed by user text (wordings, names, words) have no prototype, so a
  // line reading "constructor" or "__proto__" can never hit an inherited
  // property; "__proto__" keys are refused outright.
  const map = () => Object.create(null);
  const out = { v: 1, msgs: map(), rules: map(), aliases: map(), chat: map(), words: map(), periods: [], unpair: map(), days: map(), apart: map() };
  const okKey = k => k !== '__proto__';
  if (plain(raw.msgs)) for (const [fp, r] of Object.entries(raw.msgs)) {
    if (!FP.test(fp) || !plain(r)) { bad(); continue; }
    const o = { at: at(r.at) };
    if (r.kind !== undefined) { const k = kind(r.kind); if (k) o.kind = k; else bad(); }
    if (r.sender !== undefined) { if (str(r.sender)) o.sender = r.sender; else bad(); }
    if (r.quote !== undefined) { if (r.quote === '' || (typeof r.quote === 'string' && FP.test(r.quote))) o.quote = r.quote; else bad(); }
    if (r.album !== undefined) { if (r.album === 'split') o.album = 'split'; else bad(); }
    if (r.rewind !== undefined) { if (r.rewind === 'hidden') o.rewind = 'hidden'; else bad(); }
    if (r.copy !== undefined) { if (r.copy === 'hidden') o.copy = 'hidden'; else bad(); }
    // Which photo stayed, and why this one was taken for a copy (shown to
    // the reader beside it — every hidden copy says why).
    if (r.keep !== undefined) { if (typeof r.keep === 'string' && FP.test(r.keep)) o.keep = r.keep; else bad(); }
    if (r.why !== undefined) { if (['same', 'sure', 'maybe', 'manual'].includes(r.why)) o.why = r.why; else bad(); }
    if (r.snippet !== undefined) { if (typeof r.snippet === 'string' && r.snippet.length <= 200) o.snippet = r.snippet; else bad(); }
    if (Object.keys(o).length > 1) out.msgs[fp] = o;
  }
  if (plain(raw.rules)) for (const [key, r] of Object.entries(raw.rules)) {
    const k = plain(r) ? kind(r.kind) : null;
    if (!okKey(key) || !str(key, RULE_KEY_MAX) || !k) { bad(); continue; }
    out.rules[key] = { kind: k, sample: typeof r.sample === 'string' ? truncateText(r.sample, 200) : '', at: at(r.at) };
  }
  if (plain(raw.aliases)) for (const [name, r] of Object.entries(raw.aliases)) {
    if (!okKey(name) || !str(name) || !plain(r) || !str(r.to) || r.to === name || r.to === '__proto__') { bad(); continue; }
    out.aliases[name] = { to: r.to, at: at(r.at) };
  }
  if (plain(raw.chat)) {
    for (const key of ['group', 'business']) {
      const e = raw.chat[key];
      if (e === undefined) continue;
      if (plain(e) && typeof e.v === 'boolean') out.chat[key] = { v: e.v, at: at(e.at) }; else bad();
    }
    const d = raw.chat.dateOrder;
    if (d !== undefined) { if (plain(d) && ['dmy', 'mdy', 'ymd'].includes(d.v)) out.chat.dateOrder = { v: d.v, at: at(d.at) }; else bad(); }
  }
  if (plain(raw.words)) for (const [w, a] of Object.entries(raw.words)) { if (okKey(w) && str(w, 60)) out.words[w] = at(a); else bad(); }
  // Spellings the reader said are "not the same word" (What you say most): counted on their own.
  if (plain(raw.apart)) for (const [w, a] of Object.entries(raw.apart).slice(0, 2000)) { if (okKey(w) && str(w, 60)) out.apart[w] = at(a); else bad(); }
  else if (raw.apart !== undefined) bad();
  // Days not to be shown as a memory (Phase 4): "YYYY-MM-DD" → when.
  if (plain(raw.days)) for (const [d, a] of Object.entries(raw.days).slice(0, 5000)) { if (/^\d{4}-\d{2}-\d{2}$/.test(d)) out.days[d] = at(a); else bad(); }
  else if (raw.days !== undefined) bad();
  if (plain(raw.unpair)) for (const [bn, an] of Object.entries(raw.unpair)) { if (okKey(bn) && str(bn) && str(an) && an !== '__proto__') out.unpair[bn] = an; else bad(); }
  if (Array.isArray(raw.periods)) for (const p of raw.periods.slice(0, 200)) {
    const D = /^\d{4}-\d{2}-\d{2}$/;
    if (plain(p) && D.test(p.from) && D.test(p.to) && p.from <= p.to) out.periods.push({ from: p.from, to: p.to, at: at(p.at) }); else bad();
  } else if (raw.periods !== undefined) bad();
  return out;
}

/* ============================================================
   CORRECTIONS UI — one entry point everywhere: right-click, or a long
   press on touch screens, opens a small menu; "Not right?" opens a sheet
   with only the choices that fit the item. Every change shows a short
   "Saved · Undo" notice; "My corrections" lists each one with its own undo.
   ============================================================ */
function _corrEl(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const _CORR_KIND_KEY = { text: 'corr.kind.text', call: 'corr.kind.call', notice: 'corr.kind.notice', deleted: 'corr.kind.deleted', omitted: 'corr.kind.omitted' };
/* The correction choice a message matches today (null for kinds the sheet
   doesn't offer, e.g. a poll — then the sheet says what it is shown as). */
function corrKindOf(m) {
  if (m.isSystem) return m._isReactionRecord ? null : 'notice';
  if (m.kind === 'call' || m.kind === 'deleted' || m.kind === 'omitted' || m.kind === 'text') return m.kind;
  return null;
}
function kindLabel(m) {
  const k = corrKindOf(m);
  if (k) return t(_CORR_KIND_KEY[k]);
  const KEYS = { poll: 'kind.poll', location: 'kind.location', contact: 'kind.contact', pending: 'kind.pending', 'view-once': 'kind.viewOnce' };
  return KEYS[m.kind] ? t(KEYS[m.kind]) : t('corr.kind.media');
}
function _snippet(m) {
  return truncateText(((m.text || m.raw || m.attachment || '') + '').replace(/\s+/g, ' ').trim(), 80);
}

/* ---- Undo notice ---- */
let _corrToastTimer = null;
function showCorrToast(text, undoFn, extra) {
  const el = $('corr-toast');
  el.replaceChildren(_corrEl('span', 'corr-toast-text', text));
  // An optional second action, e.g. "See them" after hiding photo copies.
  if (extra) {
    const b = _corrEl('button', 'corr-toast-undo', extra.label);
    b.addEventListener('click', () => { el.classList.remove('open'); extra.run(); });
    el.appendChild(b);
  }
  if (undoFn) {
    const b = _corrEl('button', 'corr-toast-undo', t('corr.undo'));
    b.addEventListener('click', () => { el.classList.remove('open'); undoFn(); });
    el.appendChild(b);
  }
  el.classList.add('open');
  clearTimeout(_corrToastTimer);
  _corrToastTimer = setTimeout(() => el.classList.remove('open'), 6000);
}
/* Run a change to the corrections, persist + re-apply, offer Undo. */
async function changeCorrections(mutate, savedText, extra, quiet) {
  const c = corrStore(true);
  const before = JSON.stringify(c);
  mutate(c);
  if (JSON.stringify(c) === before) return null;
  const meta = state.chatMeta, gen = state.loadGen;
  const saved = await commitCorrections();
  if (saved !== false && typeof noteBackupChange === 'function') noteBackupChange();
  // Undo belongs to THIS chat: if another chat has been opened since, it
  // does nothing (the notice is also closed when a chat is reset).
  const undo = async () => {
    if (state.loadGen !== gen || state.chatMeta !== meta) return;
    state.chatMeta.corrections = sanitizeCorrections(JSON.parse(before), () => {});
    await commitCorrections();
    if ($('corr-modal').classList.contains('open')) renderCorrModal();
  };
  // `quiet`: the caller says it in its own words (and offers this Undo itself).
  if (quiet && saved !== false) return undo;
  showCorrToast(saved === false ? t('corr.saveFailed') : (savedText || t('corr.saved')), undo, extra);
  return undo;
}

async function copyToClipboard(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (_) {
    const ta = _corrEl('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    ta.remove();
    return ok;
  }
}

/* ---- Message / word menu ---- */
let _menuOpenAt = 0;
function openMiniMenu(items, x, y) {
  const menu = $('msg-menu');
  menu.replaceChildren();
  for (const it of items) {
    const b = _corrEl('button', 'ctx-item', it.label);
    b.setAttribute('role', 'menuitem');
    b.addEventListener('click', e => { e.stopPropagation(); closeMsgMenu(); it.run(); });
    menu.appendChild(b);
  }
  menu.classList.add('open');
  const w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
  menu.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
  _menuOpenAt = Date.now();
  const first = menu.querySelector('button');
  if (first) first.focus({ preventScroll: true });
}
function closeMsgMenu() { $('msg-menu').classList.remove('open'); }
function openMsgMenu(idx, x, y, photoIdx) {
  const m = state.messages[idx];
  if (!m || !state.fps) return;
  // "Hide this copy" acts on one photo: on an album, only the tile under the
  // pointer (the time or the bubble's edge name no photo).
  const inAlbum = !!(state.bundleByMsgIdx && state.bundleByMsgIdx[idx] >= 0);
  if (photoIdx == null) photoIdx = inAlbum ? -1 : idx;
  const photo = photoIdx >= 0 ? state.messages[photoIdx] : null;
  const bm = !!(state.chatMeta && state.chatMeta.bookmarks && state.chatMeta.bookmarks[idx]);
  const items = [];
  if (!m.isSystem) items.push({ label: t(bm ? 'corr.menu.unbookmark' : 'corr.menu.bookmark'), run: () => toggleBookmark(idx) });
  if (m.text) items.push({ label: t('corr.menu.copy'), run: async () => showCorrToast(t(await copyToClipboard(m.text) ? 'corr.copiedText' : 'corr.copyFailed')) });
  if (m.attachment && hasMedia(m.attachment)) items.push({ label: t('corr.menu.save'), run: async () => {
    // The browser's own "save image" is not reachable on a long press here.
    const url = getMediaUrl(m.attachment) || await getMediaUrlAsync(m.attachment);
    if (!url) return;
    const a = _corrEl('a'); a.href = url; a.download = displayFileName(m.attachment); document.body.appendChild(a); a.click(); a.remove();
  } });
  if (!m.isSystem) items.push({ label: t('sel.menu'), run: () => enterMsgSelectMode(idx) });
  items.push({ label: t('corr.menu.notRight'), run: () => openCorrSheet(idx) });
  // A photo the export contains twice: hide this copy (undoable in My corrections).
  if (isCopyablePhoto(photo)) items.push({ label: t('corr.menu.hideCopy'), run: () => setCopyHidden(photoIdx, true) });
  if (!m.isSystem) {
    const hidden = isRewindHidden(idx);
    items.push({ label: t(hidden ? 'corr.menu.showRewind' : 'corr.menu.hideRewind'), run: () => setRewindHidden(idx, !hidden) });
  }
  items.push({ label: t('ai.menu'), run: () => openAiCopy(aiAround(idx), t('ai.whatAround')) });
  items.push({ label: t('corr.menu.report'), run: async () => showCorrToast(t(await copyToClipboard(anonymisedLine(idx)) ? 'corr.copied' : 'corr.copyFailed')) });
  items.push({ label: t('corr.menu.all'), run: () => openCorrModal() });
  openMiniMenu(items, x, y);
}
function openWordMenu(word, x, y) {
  word = (word || '').trim();
  if (!word) return;
  openMiniMenu([
    { label: t('corr.searchWord', { w: word }), run: () => { closeAnalytics(); const s = $('search-input'); s.value = word; doSearch(word); } },
    { label: t('corr.hideWord', { w: word }), run: () => changeCorrections(c => { c.words[word.toLowerCase()] = Date.now(); }) },
  ], x, y);
}
function setRewindHidden(idx, hide) {
  const fp = fpOf(idx);
  return changeCorrections(c => {
    const r = c.msgs[fp] || (c.msgs[fp] = { at: Date.now(), snippet: _snippet(state.messages[idx]) });
    if (hide) r.rewind = 'hidden'; else delete r.rewind;
    r.at = Date.now();
    _pruneMsgRecord(c, fp);
  });
}
function _pruneMsgRecord(c, fp) {
  const r = c.msgs[fp];
  if (r && !r.kind && !r.sender && r.quote === undefined && !r.album && !r.rewind && !r.copy) delete c.msgs[fp];
}

/* Right-click / long-press wiring — once, delegated, so it covers every
   row the window ever builds (rows come and go with scrolling). */
(function wireCorrectionMenus() {
  let lp = null, swallowUntil = 0;
  const rowOf = el => (el && el.closest ? el.closest('#chat-area .msg-row[data-msg-idx]') : null);
  const wordOf = el => (el && el.closest ? el.closest('#an-body .wc-word') : null);
  // On an album, the photo under the finger is the one "Hide this copy" acts on.
  const photoOf = (el, row) => { const tile = el && el.closest ? el.closest('.album-tile[data-photo-idx]') : null; return tile && row.contains(tile) ? parseInt(tile.dataset.photoIdx, 10) : undefined; };
  const open = (row, word, x, y, el) => { if (row) openMsgMenu(parseInt(row.dataset.msgIdx, 10), x, y, photoOf(el, row)); else if (word) openWordMenu(word.textContent, x, y); };
  document.addEventListener('contextmenu', e => {
    // Links and selected text keep the browser's own menu (copy link, copy).
    if (e.target.closest && e.target.closest('a[href]')) return;
    const sel = window.getSelection && String(window.getSelection() || '').trim();
    if (sel) return;
    const row = rowOf(e.target), word = !row && wordOf(e.target);
    if (!row && !word) return;
    e.preventDefault();
    if (lp) { clearTimeout(lp.t); lp.fired = true; }
    open(row, word, e.clientX, e.clientY, e.target);
  });
  document.addEventListener('pointerdown', e => {
    if ($('msg-menu').classList.contains('open') && !e.target.closest('#msg-menu')) closeMsgMenu();
    if (e.pointerType === 'mouse') return;
    const row = rowOf(e.target), word = !row && wordOf(e.target);
    if (!row && !word) return;
    const x = e.clientX, y = e.clientY, el = e.target;
    if (lp) clearTimeout(lp.t);
    lp = { x, y, fired: false, t: setTimeout(() => { lp.fired = true; open(row, word, x, y, el); }, 500) };
  }, { passive: true });
  const cancel = e => {
    if (!lp || lp.fired) return;
    if (e.type === 'pointermove' && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) < 10) return;
    clearTimeout(lp.t); lp = null;
  };
  document.addEventListener('pointermove', cancel, { passive: true });
  document.addEventListener('pointercancel', () => { if (lp) clearTimeout(lp.t); lp = null; }, { passive: true });
  document.addEventListener('pointerup', e => {
    // The click that ends a long press (if the browser sends one) comes
    // right after; only that one is swallowed — never a later tap.
    if (lp && lp.fired) { swallowUntil = Date.now() + 400; lp = null; return; }
    cancel(e);
  }, { passive: true });
  // The click that ends a long press must not also open a photo or a link.
  document.addEventListener('click', e => {
    if (Date.now() < swallowUntil && !(e.target.closest && e.target.closest('#msg-menu'))) {
      swallowUntil = 0; e.stopPropagation(); e.preventDefault();
    }
  }, true);
  window.addEventListener('resize', closeMsgMenu);
  document.addEventListener('scroll', () => { if (Date.now() - _menuOpenAt > 300) closeMsgMenu(); }, true);
})();

/* ---- "Not right?" sheet for one message ---- */
let _sheetIdx = -1;
function openCorrSheet(idx) {
  const m = state.messages[idx];
  if (!m) return;
  _sheetIdx = idx;
  const inner = $('corr-sheet-inner');
  inner.replaceChildren();
  const orig = m._orig || m;
  const fp = fpOf(idx);
  const c = corrStore(false);
  const rec = (c && c.msgs[fp]) || {};
  const head = _corrEl('div', 'corr-head');
  head.appendChild(_corrEl('h3', 'corr-title', t('corr.title')));
  const close = _corrEl('button', 'icon-btn');
  close.appendChild(iconEl('close'));
  close.id = 'corr-sheet-close';
  close.title = t('btn.close');
  close.setAttribute('aria-label', t('btn.close'));
  close.addEventListener('click', closeCorrSheet);
  head.appendChild(close);
  inner.appendChild(head);
  inner.appendChild(_corrEl('p', 'corr-intro', t('corr.intro')));
  const quoteBox = _corrEl('div', 'corr-msg');
  quoteBox.appendChild(_corrEl('div', 'corr-msg-meta', `${formatDate(m.date)} · ${formatTime(m.time)}${m.sender || m.actor ? ' · ' + (getResolvedDisplayName(m.sender || m.actor) || m.sender || m.actor) : ''}`));
  quoteBox.appendChild(_corrEl('div', 'corr-msg-text', _snippet(orig.text != null ? { text: orig.text, raw: m.raw, attachment: m.attachment } : m) || '—'));
  inner.appendChild(quoteBox);
  const form = _corrEl('form', 'corr-form');
  form.addEventListener('submit', e => { e.preventDefault(); saveCorrSheet(); });

  // What is this?
  const canKind = !m.attachment && !m._isReactionRecord;
  if (canKind) {
    const sec = _corrEl('fieldset', 'corr-sec');
    sec.appendChild(_corrEl('legend', null, t('corr.what')));
    const nowK = corrKindOf(m);
    if (!nowK) sec.appendChild(_corrEl('div', 'corr-hint', t('corr.now', { kind: kindLabel(m) })));
    for (const k of CORR_KINDS) {
      const lab = _corrEl('label', 'corr-opt');
      const r = _corrEl('input');
      r.type = 'radio'; r.name = 'corr-kind'; r.value = k; r.checked = k === nowK;
      lab.appendChild(r);
      lab.appendChild(_corrEl('span', null, t(_CORR_KIND_KEY[k])));
      sec.appendChild(lab);
      if (k === 'call') {
        const sub = _corrEl('div', 'corr-sub');
        sub.id = 'corr-call-sub';
        const mk = (name, opts, cur) => {
          const sel = _corrEl('select');
          sel.name = name;
          for (const [v, key] of opts) { const o = _corrEl('option', null, t(key)); o.value = v; o.selected = v === cur; sel.appendChild(o); }
          return sel;
        };
        const meta = m.kind === 'call' ? m.meta || {} : {};
        sub.appendChild(mk('corr-call-type', [['voice', 'corr.call.voice'], ['video', 'corr.call.video']], meta.callType === 'video' ? 'video' : 'voice'));
        sub.appendChild(mk('corr-call-outcome', [['answered', 'corr.call.answered'], ['missed', 'corr.call.missed']], meta.outcome === 'missed' ? 'missed' : 'answered'));
        sec.appendChild(sub);
      }
    }
    // Same wording elsewhere → one rule instead of N corrections.
    const key = bodyKey(orig.text != null ? { text: orig.text, raw: m.raw } : m);
    let same = 0;
    if (key && key.length <= RULE_KEY_MAX) for (let i = 0; i < state.messages.length; i++) {
      if (i === idx) continue;
      const o = state.messages[i];
      if (!o.attachment && !o._isReactionRecord && bodyKey(o._orig ? { text: o._orig.text, raw: o.raw } : o) === key) same++;
    }
    if (same) {
      const lab = _corrEl('label', 'corr-opt corr-all');
      const cb = _corrEl('input');
      cb.type = 'checkbox'; cb.name = 'corr-all'; cb.checked = !!(c && c.rules[key]);
      lab.appendChild(cb);
      lab.appendChild(_corrEl('span', null, t('corr.allLike', { n: same.toLocaleString() })));
      sec.appendChild(lab);
    }
    form.appendChild(sec);
  }

  // Who sent it?
  const people = state.senders.slice();
  for (const extra of [m.sender, m.actor, m._wasSender, orig.sender]) if (extra && !people.includes(extra) && !(c && c.aliases[extra])) people.push(extra);
  if (people.length) {
    const sec = _corrEl('fieldset', 'corr-sec');
    sec.id = 'corr-who-sec';
    sec.appendChild(_corrEl('legend', null, t('corr.who')));
    const sel = _corrEl('select');
    sel.name = 'corr-who';
    const cur = m.sender || m.actor || m._wasSender || '';
    const pick = _corrEl('option', null, t('corr.whoPick')); pick.value = ''; sel.appendChild(pick);
    for (const p of people) { const o = _corrEl('option', null, getResolvedDisplayName(p) || p); o.value = p; o.selected = p === cur; sel.appendChild(o); }
    sec.appendChild(sel);
    form.appendChild(sec);
  }

  // This reply quotes…
  if (m.quotedText) {
    const sec = _corrEl('fieldset', 'corr-sec');
    sec.appendChild(_corrEl('legend', null, t('corr.quote')));
    sec.appendChild(_corrEl('div', 'corr-hint', '“' + truncateText(m.quotedText.replace(/\s+/g, ' '), 80) + '”'));
    const needle = m.quotedText.toLowerCase().replace(/\s+/g, ' ').slice(0, 24);
    const cands = [];
    if (m.quotedIdx != null) cands.push(m.quotedIdx);
    for (let j = idx - 1; j >= Math.max(0, idx - 400) && cands.length < 6; j--) {
      const o = state.messages[j];
      if (!o || o.isSystem || j === m.quotedIdx) continue;
      if ((o.text || '').toLowerCase().replace(/\s+/g, ' ').includes(needle)) cands.push(j);
    }
    for (const j of cands) {
      const o = state.messages[j];
      const lab = _corrEl('label', 'corr-opt');
      const r = _corrEl('input');
      r.type = 'radio'; r.name = 'corr-quote'; r.value = fpOf(j); r.checked = j === m.quotedIdx;
      lab.appendChild(r);
      lab.appendChild(_corrEl('span', null, `${formatDate(o.date)} ${formatTime(o.time)} · ${getResolvedDisplayName(o.sender) || o.sender || ''}: ${_snippet(o)}`));
      sec.appendChild(lab);
    }
    const lab = _corrEl('label', 'corr-opt');
    const r = _corrEl('input');
    r.type = 'radio'; r.name = 'corr-quote'; r.value = ''; r.checked = m.quotedIdx == null;
    lab.appendChild(r);
    lab.appendChild(_corrEl('span', null, t('corr.quoteNone')));
    sec.appendChild(lab);
    form.appendChild(sec);
  }

  // Album
  let bundleFirst = -1, bundleCount = 0;
  if (state.bundleByMsgIdx && state.bundleByMsgIdx[idx] >= 0) { const b = state.bundles[state.bundleByMsgIdx[idx]]; bundleFirst = b.firstIdx; bundleCount = b.count; }
  else if (isAlbumSplit(idx)) { bundleFirst = idx; let j = idx; bundleCount = 1; while (j + 1 < state.messages.length && isBundleable(state.messages[j + 1]) && state.messages[j + 1].sender === m.sender && state.messages[j + 1].date === m.date) { j++; if (!state.messages[j].hiddenCopy) bundleCount++; } }
  if (bundleFirst >= 0) {
    const sec = _corrEl('fieldset', 'corr-sec');
    const lab = _corrEl('label', 'corr-opt');
    const cb = _corrEl('input');
    cb.type = 'checkbox'; cb.name = 'corr-split'; cb.checked = isAlbumSplit(bundleFirst);
    cb.dataset.first = bundleFirst;
    lab.appendChild(cb);
    lab.appendChild(_corrEl('span', null, t('corr.album', { n: bundleCount })));
    sec.appendChild(lab);
    form.appendChild(sec);
  }

  const actions = _corrEl('div', 'pm-actions');
  if (Object.keys(rec).some(k => k !== 'at' && k !== 'snippet')) {
    const u = _corrEl('button', 'pm-btn corr-undo-msg', t('corr.undoMsg'));
    u.type = 'button';
    u.addEventListener('click', () => { closeCorrSheet(); changeCorrections(cc => { delete cc.msgs[fp]; }); });
    actions.appendChild(u);
  }
  const cancel = _corrEl('button', 'pm-btn', t('btn.cancel'));
  cancel.type = 'button';
  cancel.addEventListener('click', closeCorrSheet);
  const save = _corrEl('button', 'pm-btn primary', t('btn.save'));
  save.type = 'submit';
  actions.appendChild(cancel); actions.appendChild(save);
  form.appendChild(actions);
  inner.appendChild(form);
  const syncCall = () => {
    const k = form.querySelector('input[name="corr-kind"]:checked');
    const sub = $('corr-call-sub');
    if (sub) sub.classList.toggle('on', !!k && k.value === 'call');
    const who = $('corr-who-sec');
    if (who) who.classList.toggle('off', !!k && k.value === 'notice');
  };
  form.addEventListener('change', syncCall);
  syncCall();
  $('corr-sheet').classList.add('open');
  trapFocus($('corr-sheet'));
}
function closeCorrSheet() { releaseFocusFrom($('corr-sheet')); $('corr-sheet').classList.remove('open'); _sheetIdx = -1; }

function saveCorrSheet() {
  const idx = _sheetIdx;
  const m = state.messages[idx];
  if (!m) return closeCorrSheet();
  const form = $('corr-sheet-inner').querySelector('form');
  const fp = fpOf(idx);
  const orig = m._orig || m;
  const val = n => { const el = form.querySelector(`[name="${n}"]`); return el ? el.value : null; };
  const kEl = form.querySelector('input[name="corr-kind"]:checked');
  const allEl = form.querySelector('input[name="corr-all"]');
  const qEl = form.querySelector('input[name="corr-quote"]:checked');
  const splitEl = form.querySelector('input[name="corr-split"]');
  const who = val('corr-who');
  // A message someone wrote needs a someone: a line with nobody attached
  // (e.g. a system line) asks for the sender instead of saving a no-op.
  if (kEl && kEl.value !== 'notice' && !who && !(m.sender || m.actor || m._wasSender)) {
    const sec = $('corr-who-sec');
    if (sec) { sec.classList.add('need'); const sel = sec.querySelector('select'); if (sel) sel.focus(); }
    return;
  }
  closeCorrSheet();
  changeCorrections(c => {
    const r = c.msgs[fp] || { at: Date.now() };
    r.snippet = _snippet(orig.text != null ? { text: orig.text, raw: m.raw, attachment: m.attachment } : m);
    // Kind: compare with what the export said (the originals), not with
    // what an earlier correction made of it.
    const origKind = corrKindOf(orig.isSystem !== undefined ? { ...m, ...orig } : m);
    let kind = null;
    if (kEl) {
      kind = { k: kEl.value };
      if (kind.k === 'call') { kind.callType = val('corr-call-type') === 'video' ? 'video' : 'voice'; kind.outcome = val('corr-call-outcome') === 'missed' ? 'missed' : 'answered'; }
    }
    const key = bodyKey(orig.text != null ? { text: orig.text, raw: m.raw } : m);
    if (allEl && allEl.checked && kind) {
      c.rules[key] = { kind, sample: truncateText(String(m.raw != null ? m.raw : orig.text || '').split('\n')[0], 120), at: Date.now() };
      delete r.kind;
    } else {
      if (allEl && !allEl.checked) delete c.rules[key];
      const origMeta = orig.meta || {};
      const same = kind && kind.k === origKind && (kind.k !== 'call' || (kind.callType === (origMeta.callType === 'video' ? 'video' : 'voice') && kind.outcome === (origMeta.outcome === 'missed' ? 'missed' : 'answered')));
      if (kind && !same) r.kind = kind; else delete r.kind;
    }
    const origWho = orig.sender || orig.actor || m._wasSender || '';
    if (who && who !== origWho) r.sender = who; else delete r.sender;
    if (qEl) {
      const origQ = m._orig && m._orig.quotedIdx !== undefined ? m._orig.quotedIdx : m.quotedIdx;
      const origFp = origQ != null ? fpOf(origQ) : '';
      if (qEl.value !== origFp) r.quote = qEl.value; else delete r.quote;
    }
    c.msgs[fp] = r;
    if (splitEl) {
      const ffp = fpOf(parseInt(splitEl.dataset.first, 10));
      const fr = c.msgs[ffp] || (c.msgs[ffp] = { at: Date.now(), snippet: _snippet(state.messages[parseInt(splitEl.dataset.first, 10)]) });
      if (splitEl.checked) fr.album = 'split'; else delete fr.album;
      _pruneMsgRecord(c, ffp);
    }
    r.at = Date.now();
    _pruneMsgRecord(c, fp);
  });
}

/* ---- "My corrections" — the chat-level choices and the full list ---- */
function openCorrModal() {
  if (!state.messages.length) return;
  renderCorrModal();
  $('corr-modal').classList.add('open');
  trapFocus($('corr-modal'));
}
function closeCorrModal() { releaseFocusFrom($('corr-modal')); $('corr-modal').classList.remove('open'); }
/* What the viewer worked out by itself while reading the export (Lai,
   2026-10-15: "make every operation transparent and readable"): each
   decision it made without asking, with how many lines it touched and where
   to change it. The choices with a setting (group, business, dates) are in
   the section below; this lists the rest. O(N), on opening the window. */
function _corrReadSection() {
  const sec = _corrEl('div', 'corr-sec corr-read');
  sec.appendChild(_corrEl('h4', null, t('corr.readSection')));
  sec.appendChild(_corrEl('div', 'corr-hint', t('corr.readIntro')));
  // Counted on the lines as the viewer read them, before the reader's own
  // corrections (those are listed further down).
  let notices = 0, replies = 0, reactions = 0, copies = 0;
  for (const cur of state.messages) {
    if (cur._isReactionRecord) continue;
    if (cur.hiddenCopy) copies++;
    const m = cur._orig ? { ...cur, ...cur._orig } : cur;
    if (m.isSystem || isEventKind(m)) notices++;
    if (m.quotedIdx != null) replies++;
    if (Array.isArray(m.reactions)) reactions += m.reactions.length;
  }
  const line = (text, btn, run) => {
    const r = _corrEl('div', 'corr-item');
    r.appendChild(_corrEl('span', 'corr-item-label', text));
    if (btn) {
      const b = _corrEl('button', 'pm-btn', btn);
      b.type = 'button';
      b.addEventListener('click', run);
      r.appendChild(b);
    }
    sec.appendChild(r);
  };
  if (notices) line(t('corr.readNotices', { n: notices.toLocaleString() }));
  if (replies) line(t('corr.readReplies', { n: replies.toLocaleString() }));
  if (reactions) line(t('corr.readReactions', { n: reactions.toLocaleString() }));
  if (state.bundles && state.bundles.length) line(t('corr.readAlbums', { n: state.bundles.length.toLocaleString() }));
  if (copies) line(t('corr.readCopies', { n: copies.toLocaleString() }), t('copies.seeThem'), () => { closeCorrModal(); openHiddenCopies(); });
  // Names that only ever appeared in group-notice shapes ("X joined") are
  // read as notices, not as people (18-parse-and-render, pass 2).
  for (const d of (state.diagnostics && state.diagnostics.demotedSenders) || []) {
    const first = state.messages.findIndex(m => m._wasSender === d.name && m.isSystem);
    line(t('corr.readDemoted', { name: d.name, n: d.msgCount.toLocaleString() }), first >= 0 ? t('corr.readShow') : null, async () => {
      closeCorrModal();
      await goToMessageByIdx(first);
      openCorrSheet(first);
    });
  }
  // Another export of this chat, linked by the reader (L-26).
  if (state.chatLinkedFrom) line(t('link.readLine', { name: _savedChatName(state.chatMeta || {}) }), t('link.unlink'), () => { closeCorrModal(); unlinkEarlierChat(); });
  line(state.trigramIndex ? t('corr.readIndex', { n: state.messages.length.toLocaleString() }) : t('corr.readIndexBuilding'));
  return sec;
}

function renderCorrModal() {
  const inner = $('corr-modal-inner');
  const keepScroll = inner.scrollTop;
  inner.replaceChildren();
  const c = corrStore(false) || { msgs: {}, rules: {}, aliases: {}, chat: {}, words: {}, periods: [], unpair: {}, days: {}, apart: {} };
  const head = _corrEl('div', 'corr-head');
  head.appendChild(_corrEl('h3', 'corr-title', t('corr.modalTitle')));
  const close = _corrEl('button', 'icon-btn');
  close.appendChild(iconEl('close'));
  close.id = 'corr-modal-close';
  close.title = t('btn.close');
  close.setAttribute('aria-label', t('btn.close'));
  close.addEventListener('click', closeCorrModal);
  head.appendChild(close);
  inner.appendChild(head);
  inner.appendChild(_corrEl('p', 'corr-intro', t('corr.modalIntro')));
  inner.appendChild(_corrReadSection());

  // About this chat — each select applies at once.
  const sec = _corrEl('div', 'corr-sec');
  sec.appendChild(_corrEl('h4', null, t('corr.chatSection')));
  const row = (label, name, opts, cur, onPick) => {
    const r = _corrEl('label', 'corr-row');
    r.appendChild(_corrEl('span', null, label));
    const sel = _corrEl('select');
    sel.name = name;
    for (const [v, text] of opts) { const o = _corrEl('option', null, text); o.value = v; o.selected = v === cur; sel.appendChild(o); }
    sel.addEventListener('change', () => onPick(sel.value));
    r.appendChild(sel);
    sec.appendChild(r);
  };
  const setChat = (key, v) => changeCorrections(cc => { if (v === 'auto') delete cc.chat[key]; else cc.chat[key] = { v, at: Date.now() }; }).then(renderCorrModal);
  const groupNow = (() => { const saved = c.chat.group; if (saved) delete c.chat.group; const g = isGroupChat(); if (saved) c.chat.group = saved; return g; })();
  row(t('corr.groupLabel'), 'corr-group', [['auto', t('corr.auto', { v: t(groupNow ? 'corr.group' : 'corr.oneToOne') })], ['group', t('corr.group')], ['one', t('corr.oneToOne')]],
    c.chat.group ? (c.chat.group.v ? 'group' : 'one') : 'auto', v => setChat('group', v === 'auto' ? 'auto' : v === 'group'));
  const bizDetected = !!detectBusiness(state.messages, new Set(state.senders));
  row(t('corr.bizLabel'), 'corr-business', [['auto', t('corr.auto', { v: t(bizDetected ? 'corr.yes' : 'corr.no') })], ['yes', t('corr.yes')], ['no', t('corr.no')]],
    c.chat.business ? (c.chat.business.v ? 'yes' : 'no') : 'auto', v => setChat('business', v === 'auto' ? 'auto' : v === 'yes'));
  const ORD = { dmy: 'corr.dmy', mdy: 'corr.mdy', ymd: 'corr.ymd' };
  if (!state.combineReport) row(t('corr.datesLabel'), 'corr-dates', [['auto', t('corr.auto', { v: t(ORD[state.inferredDateOrder]) })], ['dmy', t('corr.dmy')], ['mdy', t('corr.mdy')], ['ymd', t('corr.ymd')]],
    c.chat.dateOrder ? c.chat.dateOrder.v : 'auto', v => setChat('dateOrder', v));
  if (state.combineReport) sec.appendChild(_corrEl('div', 'corr-hint', t('combine.datesHint')));
  inner.appendChild(sec);

  // Combined exports: the names the merge paired on its own.
  if (state.combineReport && state.combineReport.names.length) {
    const cs = _corrEl('div', 'corr-sec');
    cs.appendChild(_corrEl('h4', null, t('combine.namesSection')));
    for (const [bn, an] of state.combineReport.names) {
      const r = _corrEl('div', 'corr-item');
      r.appendChild(_corrEl('span', 'corr-item-label', `“${bn}” = “${an}”`));
      const u = _corrEl('button', 'pm-btn corr-unpair', t('combine.unpair'));
      u.type = 'button';
      u.addEventListener('click', async () => {
        corrStore(true).unpair[bn] = an;
        await dbPut(state.chatMeta);
        closeCorrModal();
        markLoadStart();
        await openCombinedSources(currentSources());
      });
      r.appendChild(u);
      cs.appendChild(r);
    }
    inner.appendChild(cs);
  }

  // Same person, two names.
  const people = state.senders.slice();
  if (people.length >= 2 || Object.keys(c.aliases).length) {
    const ms = _corrEl('div', 'corr-sec');
    ms.appendChild(_corrEl('h4', null, t('corr.mergeSection')));
    if (people.length >= 2) {
      const r = _corrEl('div', 'corr-row corr-merge');
      const a = _corrEl('select'); a.name = 'corr-merge-from'; a.setAttribute('aria-label', t('corr.mergeFromLabel'));
      const b = _corrEl('select'); b.name = 'corr-merge-to'; b.setAttribute('aria-label', t('corr.mergeToLabel'));
      for (const p of people) {
        const o1 = _corrEl('option', null, getResolvedDisplayName(p) || p); o1.value = p; a.appendChild(o1);
        const o2 = _corrEl('option', null, getResolvedDisplayName(p) || p); o2.value = p; b.appendChild(o2);
      }
      b.selectedIndex = 1;
      const go = _corrEl('button', 'pm-btn', t('corr.mergeBtn'));
      go.type = 'button';
      go.addEventListener('click', () => {
        if (a.value === b.value) return;
        changeCorrections(cc => {
          // Merging A into B when B was merged into A: the newer choice wins,
          // no cycle is ever stored.
          if (resolveAlias(b.value, cc) === a.value) delete cc.aliases[b.value];
          cc.aliases[a.value] = { to: b.value, at: Date.now() };
        }).then(renderCorrModal);
      });
      r.appendChild(a); r.appendChild(_corrEl('span', 'corr-merge-word', t('corr.mergeInto'))); r.appendChild(b); r.appendChild(go);
      ms.appendChild(r);
    }
    for (const [from, e] of Object.entries(c.aliases)) {
      ms.appendChild(_corrListRow(`${from} → ${e.to}`, null, () => changeCorrections(cc => { delete cc.aliases[from]; }).then(renderCorrModal)));
    }
    inner.appendChild(ms);
  }

  // Hidden periods.
  const ps = _corrEl('div', 'corr-sec');
  ps.appendChild(_corrEl('h4', null, t('corr.periodSection')));
  ps.appendChild(_corrEl('div', 'corr-hint', t('corr.periodHint')));
  const pr = _corrEl('div', 'corr-row corr-period');
  const iso = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const first = state.dateOrder.length ? iso(state.dateOrder[0].ts) : '', last = state.dateOrder.length ? iso(state.dateOrder[state.dateOrder.length - 1].ts) : '';
  const from = _corrEl('input'); from.type = 'date'; from.name = 'corr-period-from'; from.min = first; from.max = last; from.value = first;
  from.setAttribute('aria-label', t('corr.periodFromLabel'));
  const to = _corrEl('input'); to.type = 'date'; to.name = 'corr-period-to'; to.min = first; to.max = last; to.value = first;
  to.setAttribute('aria-label', t('corr.periodToLabel'));
  const hide = _corrEl('button', 'pm-btn', t('corr.hideBtn'));
  hide.type = 'button';
  hide.addEventListener('click', () => {
    if (!from.value || !to.value) return;
    const [f, tt] = from.value <= to.value ? [from.value, to.value] : [to.value, from.value];
    changeCorrections(cc => { cc.periods.push({ from: f, to: tt, at: Date.now() }); }).then(renderCorrModal);
  });
  pr.appendChild(_corrEl('span', null, t('corr.from'))); pr.appendChild(from); pr.appendChild(_corrEl('span', null, t('corr.to'))); pr.appendChild(to); pr.appendChild(hide);
  ps.appendChild(pr);
  c.periods.forEach((p, k) => ps.appendChild(_corrListRow(`${p.from} → ${p.to}`, null, () => changeCorrections(cc => { cc.periods.splice(k, 1); }).then(renderCorrModal))));
  inner.appendChild(ps);

  // Words hidden from the word cloud.
  const ws = _corrEl('div', 'corr-sec');
  ws.appendChild(_corrEl('h4', null, t('corr.wordsSection')));
  const wr = _corrEl('div', 'corr-row');
  const wi = _corrEl('input'); wi.type = 'text'; wi.name = 'corr-word'; wi.placeholder = t('corr.wordPlaceholder'); wi.maxLength = 60;
  const wb = _corrEl('button', 'pm-btn', t('corr.hideBtn'));
  wb.type = 'button';
  wb.addEventListener('click', () => { const w = wi.value.trim().toLowerCase(); if (w) changeCorrections(cc => { cc.words[w] = Date.now(); }).then(renderCorrModal); });
  wr.appendChild(wi); wr.appendChild(wb);
  ws.appendChild(wr);
  for (const w of Object.keys(c.words)) ws.appendChild(_corrListRow(w, null, () => changeCorrections(cc => { delete cc.words[w]; }).then(renderCorrModal)));
  inner.appendChild(ws);

  // Spellings counted on their own ("not the same word", What you say most) — undo puts them back together.
  const ap = Object.keys(c.apart || {});
  if (ap.length) {
    const as = _corrEl('div', 'corr-sec');
    as.appendChild(_corrEl('h4', null, t('corr.apartSection')));
    for (const w of ap) as.appendChild(_corrListRow(w, null, () => changeCorrections(cc => { delete cc.apart[w]; }).then(renderCorrModal)));
    inner.appendChild(as);
  }

  // People marked "not a real person" (Group info) — undoable here.
  const removedList = (state.chatMeta && state.chatMeta.removedSenders) || [];
  if (removedList.length) {
    const rs = _corrEl('div', 'corr-sec');
    rs.appendChild(_corrEl('h4', null, t('corr.removedSection')));
    for (const who of removedList) rs.appendChild(_corrListRow(who, null, () => restoreSenderAsParticipant(who).then(renderCorrModal)));
    inner.appendChild(rs);
  }

  // Days not shown as a memory (they still count everywhere).
  const dayKeys = Object.keys(c.days || {}).sort();
  if (dayKeys.length) {
    const ds = _corrEl('div', 'corr-sec');
    ds.appendChild(_corrEl('h4', null, t('mem.daysSection')));
    for (const d of dayKeys) {
      const p = d.split('-').map(Number);
      ds.appendChild(_corrListRow(memDayLabel(_memDayNo(p[0], p[1] - 1, p[2])), null, () => changeCorrections(cc => { delete cc.days[d]; }).then(renderCorrModal)));
    }
    inner.appendChild(ds);
  }

  // Photos the export contains twice.
  if (hiddenCopyCount() || state.messages.some(_copyCandidate)) renderCopiesSection(inner);

  // Every message correction and wording rule.
  const ls = _corrEl('div', 'corr-sec');
  ls.appendChild(_corrEl('h4', null, t('corr.msgsSection')));
  const entries = Object.entries(c.msgs).sort((x, y) => (y[1].at || 0) - (x[1].at || 0));
  const rules = Object.entries(c.rules);
  if (!entries.length && !rules.length) ls.appendChild(_corrEl('div', 'corr-hint', t('corr.none')));
  for (const [key, r] of rules) {
    ls.appendChild(_corrListRow(t('corr.rule', { text: r.sample || key }) + ' — ' + t('corr.ch.kind', { kind: t(_CORR_KIND_KEY[r.kind.k]) }), null,
      () => changeCorrections(cc => { delete cc.rules[key]; }).then(renderCorrModal)));
  }
  // Resolve all fingerprints in one sweep (O(N)) rather than one scan each.
  const where = new Map(entries.map(([fp]) => [parseInt(fp, 36), -1]));
  if (where.size && state.fps) for (let i = 0; i < state.fps.length; i++) if (where.has(state.fps[i])) where.set(state.fps[i], i);
  for (const [fp, r] of entries) {
    const i = where.get(parseInt(fp, 36));
    const m = i >= 0 ? state.messages[i] : null;
    const what = [];
    if (r.kind) what.push(t('corr.ch.kind', { kind: t(_CORR_KIND_KEY[r.kind.k]) }));
    if (r.sender) what.push(t('corr.ch.sender', { name: getResolvedDisplayName(r.sender) || r.sender }));
    if (r.quote !== undefined) what.push(t('corr.ch.quote'));
    if (r.album) what.push(t('corr.ch.album'));
    if (r.rewind) what.push(t('corr.ch.rewind'));
    if (r.copy) what.push(t('corr.ch.copy'));
    const label = (m ? `${formatDate(m.date)} ${formatTime(m.time)} · ` : '') + `“${r.snippet || ''}” — ${what.join(', ')}`;
    ls.appendChild(_corrListRow(label, m ? i : null, () => changeCorrections(cc => { delete cc.msgs[fp]; }).then(renderCorrModal), !m));
  }
  inner.appendChild(ls);
  inner.scrollTop = keepScroll;
}
function _corrListRow(label, goIdx, undo, missing) {
  const r = _corrEl('div', 'corr-item');
  const l = _corrEl('span', 'corr-item-label', label);
  if (missing) l.appendChild(_corrEl('span', 'corr-item-missing', ' · ' + t('corr.notInExport')));
  r.appendChild(l);
  if (goIdx != null) {
    const g = _corrEl('button', 'pm-btn', t('corr.goTo'));
    g.type = 'button';
    g.addEventListener('click', () => { closeCorrModal(); goToMessageByIdx(goIdx); });
    r.appendChild(g);
  }
  const u = _corrEl('button', 'pm-btn', t('corr.undo'));
  u.type = 'button';
  u.addEventListener('click', undo);
  r.appendChild(u);
  return r;
}

/* ---- "Copy this line for a report" ----
   The line rebuilt from the parsed message (the original file is not kept
   in memory), with names → Person A/B…, e-mails, phone numbers and the
   digits in links replaced; plus what the viewer detected. Clipboard only —
   nothing is sent anywhere. */
/* Names → Person A/B…, e-mails, phone numbers and the digits in links
   masked. Shared by "Copy line for a report" and "Copy for AI" (26).
   Names: every sender, the people named in `msgs` (actors, quoted senders),
   merged aliases, and the names the reader typed in (a "Mum" is a name too).
   `names: false` keeps the names (the reader unticked "hide names") and
   masks the rest. Build O(P) for P names; scrub O(length) per text. */
function _anonScrubber(msgs, { names: hideNames = true } = {}) {
  const names = new Set(state.senders);
  for (const m of msgs) for (const msg of [m, m._orig || m]) for (const n of [msg.sender, msg.actor, msg._wasSender, msg.quotedSender]) if (n) names.add(n);
  const c = corrStore(false);
  if (c) for (const [a, e] of Object.entries(c.aliases)) { names.add(a); names.add(e.to); }
  const typed = (state.chatMeta && state.chatMeta.displayNames) || {};
  const alias = new Map();
  [...names].forEach((n, k) => alias.set(n, 'Person ' + String.fromCharCode(65 + (k % 26)) + (k >= 26 ? Math.floor(k / 26) : '')));
  for (const [raw, shown] of Object.entries(typed)) if (shown && alias.has(raw) && !alias.has(shown)) alias.set(shown, alias.get(raw));
  // People are called by their first name in the text ("see you Mei"): a
  // first word shared by no other name maps to the same Person. Masking a
  // word that only looks like a name is the safe mistake here.
  const firstOf = new Map();
  for (const n of [...alias.keys()]) {
    const w = n.trim().split(/\s+/)[0];
    if (w && w !== n && w.length >= 2 && /\p{L}/u.test(w)) firstOf.set(w, firstOf.has(w) && firstOf.get(w) !== alias.get(n) ? null : alias.get(n));
  }
  for (const [w, a] of firstOf) if (a && !alias.has(w)) alias.set(w, a);
  // One pass over the text, longest name first, whole words only — so a
  // short name never hits the inside of another word, and an inserted
  // "Person A" is never rewritten by a later name.
  const byLength = [...alias.keys()].sort((a, b) => b.length - a.length);
  const nameRe = hideNames && byLength.length ? new RegExp('(?<![\\p{L}\\p{N}])(?:' + byLength.map(_escapeRe).join('|') + ')(?![\\p{L}\\p{N}])', 'gu') : null;
  const scrub = s => {
    let out = String(s || '');
    if (nameRe) out = out.replace(nameRe, n => alias.get(n));
    out = out.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, 'name@example.com');
    out = out.replace(/(https?:\/\/[^\s]+)/g, u => u.replace(/\d/g, '0'));
    out = out.replace(/\+?\d[\d\s().-]{6,}\d/g, p => p.replace(/\d/g, '0'));
    return out;
  };
  const who = n => !n ? '' : hideNames ? (alias.get(n) || 'Person ?') : (getResolvedDisplayName(n) || n);
  return { scrub, who };
}
function anonymisedLine(idx) {
  const m = state.messages[idx];
  const o = m._orig || m;
  const { scrub, who: name } = _anonScrubber([m]);
  const who = o.sender || o.actor || m._wasSender || '';
  let body = m.raw != null ? m.raw : (o.text || '');
  if (m.attachment) body = `<attached: ${m.attachment.replace(/\d/g, '0')}>` + (body ? ' ' + body : '');
  if (m.quotedText) body = m.quotedText.split('\n').map(l => '> ' + l).join('\n') + '\n' + body;
  const line = `[${m.date}, ${m.time}] ${who ? name(who) + ': ' : ''}${scrub(body)}`;
  const meta = o.meta && Object.keys(o.meta).length ? ' ' + JSON.stringify(o.meta) : '';
  const fixed = m._orig ? ` → ${m.kind}` : '';
  return `${line}\n-- kind: ${o.kind || '?'}${meta}${fixed} · date order: ${state.dateFieldOrder}`;
}

/* ============================================================
   REPLY THREAD DRAWER & MULTI-MESSAGE SELECTION (P2 #9)
   ============================================================ */
function openThreadDrawer(rootIdx) {
  const root = state.messages[rootIdx];
  const replies = state.repliesByIdx ? state.repliesByIdx.get(rootIdx) : null;
  if (!root || !replies || !replies.length) return;
  const drawer = $('thread-drawer');
  const body = $('td-body');
  if (!drawer || !body) return;
  const titleEl = $('td-title');
  if (titleEl) titleEl.textContent = `${t('thread.title')} · ${t('thread.replies', { n: replies.length.toLocaleString() })}`;
  body.replaceChildren();
  const buildCard = (idx, isRoot) => {
    const m = state.messages[idx];
    if (!m) return null;
    const btn = _corrEl('button', 'td-item' + (isRoot ? ' td-root' : ''));
    btn.type = 'button';
    const who = getResolvedDisplayName(m.sender) || m.sender || t('lightbox.system');
    const meta = _corrEl('div', 'td-meta', (isRoot ? `${t('thread.root')} · ` : '') + `${who} · ${formatDate(m.date)} ${formatTime(m.time)}`);
    const textVal = m.text || (m.attachment ? `📎 ${displayFileName(m.attachment)}` : (kindPreview(m) || ''));
    const txt = _corrEl('div', 'td-text', truncateText(textVal, 320));
    txt.dir = 'auto';
    btn.append(meta, txt);
    btn.addEventListener('click', () => {
      closeThreadDrawer();
      goToMessageByIdx(idx);
    });
    return btn;
  };
  const rootCard = buildCard(rootIdx, true);
  if (rootCard) body.appendChild(rootCard);
  for (const rIdx of replies) {
    const card = buildCard(rIdx, false);
    if (card) body.appendChild(card);
  }
  drawer.classList.add('open');
  trapFocus(drawer);
}
function closeThreadDrawer() {
  const drawer = $('thread-drawer');
  if (!drawer || !drawer.classList.contains('open')) return;
  releaseFocusFrom(drawer);
  drawer.classList.remove('open');
}
if ($('td-close')) $('td-close').addEventListener('click', closeThreadDrawer);
if ($('thread-drawer')) {
  $('thread-drawer').addEventListener('click', e => {
    if (e.target.id === 'thread-drawer') closeThreadDrawer();
  });
}

function _isSelectableMsg(i) {
  const m = state.messages[i];
  if (!m || m.isSystem || m.hiddenCopy || m._isReactionRecord) return false;
  if (state.bundleByMsgIdx && state.bundleByMsgIdx[i] !== undefined && state.bundleByMsgIdx[i] !== -1) {
    const b = state.bundles[state.bundleByMsgIdx[i]];
    if (b && b.firstIdx !== i) return false;
  }
  return true;
}
function _syncMsgSelBar() {
  const bar = $('msg-sel-bar');
  if (!bar) return;
  bar.hidden = !state.msgSelectMode;
  const n = state.selectedMsgs ? state.selectedMsgs.size : 0;
  if ($('msb-count')) $('msb-count').textContent = t('sel.count', { n: n.toLocaleString() });
  for (const id of ['msb-copy', 'msb-ai', 'msb-pdf', 'msb-bm']) {
    if ($(id)) $(id).disabled = n === 0;
  }
}
function enterMsgSelectMode(initialIdx) {
  if (!state.messages.length) return;
  state.msgSelectMode = true;
  if (!state.selectedMsgs) state.selectedMsgs = new Set();
  state.selectedMsgs.clear();
  state.lastSelectedMsgIdx = -1;
  document.body.classList.add('msg-select-mode');
  if (typeof initialIdx === 'number' && _isSelectableMsg(initialIdx)) {
    state.selectedMsgs.add(initialIdx);
    state.lastSelectedMsgIdx = initialIdx;
    const el = state.messageEls[initialIdx];
    if (el) el.classList.add('msg-selected');
  }
  _syncMsgSelBar();
}
function exitMsgSelectMode() {
  if (!state.msgSelectMode && (!state.selectedMsgs || !state.selectedMsgs.size)) {
    const bar = $('msg-sel-bar');
    if (bar) bar.hidden = true;
    document.body.classList.remove('msg-select-mode');
    return;
  }
  state.msgSelectMode = false;
  if (state.selectedMsgs) state.selectedMsgs.clear();
  state.lastSelectedMsgIdx = -1;
  document.body.classList.remove('msg-select-mode');
  if (typeof forEachRenderedRow === 'function') {
    forEachRenderedRow(el => el.classList.remove('msg-selected'));
  }
  _syncMsgSelBar();
}
function _toggleMsgSelect(idx, shiftKey) {
  if (!_isSelectableMsg(idx)) return;
  if (shiftKey && state.lastSelectedMsgIdx >= 0 && state.lastSelectedMsgIdx !== idx) {
    const lo = Math.min(state.lastSelectedMsgIdx, idx);
    const hi = Math.max(state.lastSelectedMsgIdx, idx);
    for (let k = lo; k <= hi; k++) {
      if (!_isSelectableMsg(k)) continue;
      state.selectedMsgs.add(k);
      const rowEl = state.messageEls[k];
      if (rowEl) rowEl.classList.add('msg-selected');
    }
  } else if (state.selectedMsgs.has(idx)) {
    state.selectedMsgs.delete(idx);
    const rowEl = state.messageEls[idx];
    if (rowEl) rowEl.classList.remove('msg-selected');
  } else {
    state.selectedMsgs.add(idx);
    const rowEl = state.messageEls[idx];
    if (rowEl) rowEl.classList.add('msg-selected');
  }
  state.lastSelectedMsgIdx = idx;
  _syncMsgSelBar();
}
(function wireMsgSelectMode() {
  const main = $('main-content');
  if (main) {
    main.addEventListener('click', e => {
      if (!state.msgSelectMode) return;
      const row = e.target && e.target.closest ? e.target.closest('#chat-area .msg-row[data-msg-idx]') : null;
      if (!row || row.classList.contains('system') || row.classList.contains('bundle-ghost')) return;
      const idx = parseInt(row.dataset.msgIdx, 10);
      if (!Number.isFinite(idx)) return;
      e.preventDefault();
      e.stopPropagation();
      _toggleMsgSelect(idx, e.shiftKey);
    }, true);
  }
  if ($('msb-cancel')) $('msb-cancel').addEventListener('click', exitMsgSelectMode);
  if ($('msb-copy')) $('msb-copy').addEventListener('click', async () => {
    const idxs = [...state.selectedMsgs].sort((a, b) => a - b);
    if (!idxs.length) return;
    const lines = idxs.map(i => {
      const m = state.messages[i];
      const who = getResolvedDisplayName(m.sender) || m.sender || '';
      const body = m.text || (m.attachment ? `[${displayFileName(m.attachment)}]` : (kindPreview(m) || ''));
      return `[${formatDate(m.date)} ${formatTime(m.time)}] ${who}: ${body}`;
    });
    const ok = await copyToClipboard(lines.join('\n'));
    exitMsgSelectMode();
    showCorrToast(ok ? t('sel.copied', { n: idxs.length.toLocaleString() }) : t('corr.copyFailed'));
  });
  if ($('msb-ai')) $('msb-ai').addEventListener('click', () => {
    const idxs = [...state.selectedMsgs].sort((a, b) => a - b);
    if (!idxs.length) return;
    exitMsgSelectMode();
    openAiCopy(idxs, t('sel.aiWhat', { n: idxs.length.toLocaleString() }));
  });
  if ($('msb-pdf')) $('msb-pdf').addEventListener('click', () => {
    const idxs = [...state.selectedMsgs].sort((a, b) => a - b);
    if (!idxs.length) return;
    exitMsgSelectMode();
    openChatPdfModal(idxs);
  });
  if ($('msb-bm')) $('msb-bm').addEventListener('click', async () => {
    const idxs = [...state.selectedMsgs].sort((a, b) => a - b);
    if (!idxs.length) return;
    if (!state.chatMeta) state.chatMeta = { chatId: state.chatId, displayNames: {}, avatars: {}, bookmarks: {} };
    if (!state.chatMeta.bookmarks) state.chatMeta.bookmarks = {};
    const added = [];
    const now = Date.now();
    for (const i of idxs) {
      if (!state.chatMeta.bookmarks[i]) {
        state.chatMeta.bookmarks[i] = _bookmarkRecord(i, now + added.length);
        added.push(i);
        const rowEl = state.messageEls[i];
        if (rowEl) rowEl.classList.add('bookmarked');
      }
    }
    exitMsgSelectMode();
    if (!added.length) {
      showCorrToast(t('sel.alreadyBookmarked'));
      return;
    }
    state.chatMeta.lastOpenedAt = now;
    const saved = await _bmSave();
    if (saved && typeof noteBackupChange === 'function') noteBackupChange();
    const gen = state.loadGen;
    showCorrToast(t('sel.bookmarked', { n: added.length.toLocaleString() }), async () => {
      if (state.loadGen !== gen || !state.chatMeta || !state.chatMeta.bookmarks) return;
      for (const i of added) {
        delete state.chatMeta.bookmarks[i];
        const rowEl = state.messageEls[i];
        if (rowEl) rowEl.classList.remove('bookmarked');
      }
      await _bmSave();
    });
  });
})();


