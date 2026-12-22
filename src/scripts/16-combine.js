/* ============================================================
   COMBINE EXPORTS (Phase 3.5) — several exports of the same chat shown as
   one timeline. Typical case: a friend exports two years of the chat from
   their phone, you export your own copy since you reinstalled WhatsApp;
   their old messages + your photos, without duplicates. Read-only: each
   export is parsed exactly as when opened alone, nothing is written.

   1. Each export is parsed on its own (its own date order, iOS/Android,
      EN/ZH) and fingerprinted, so corrections keep finding their messages.
   2. Wall-clock minute per message (Android has no seconds; 上午/下午 and
      a.m./p.m. understood).
   3. Clock offset between the two phones: "anchor" lines — text that occurs
      exactly once in each export — vote with their time difference, rounded
      to 15 minutes (time zones); the most common difference wins. O(n + m)
      with hash maps.
   4. Names: anchor pairs vote (name in A, name in B); greedy assignment by
      votes, each name used once ("Li Lai" in a friend's export ↔ your own
      name in yours).
   5. Merge: B's lines are looked up in A within ±2 minutes (minute buckets,
      O(1) per line): same person and the same words, or a placeholder on one
      side (deleted, media not in export, waiting, edited) → one message, and
      the richer version wins (a real photo beats "media omitted"). The rest
      of B is slotted in by time (stable two-pointer merge). O(n + m).
   6. Reply targets are re-pointed, file names that collide between exports
      are kept apart, and a quiet divider marks where an export starts or
      ends.
   ============================================================ */
const _COMBINE_WINDOW_MIN = 2;

/* "3:05 pm", "下午3:05", "15:05:09", "3:05 p. m.", "晚上 9:30" → ms since midnight. */
function timeOfDayMs(t) {
  const s = String(t || '');
  const m = s.match(/(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?/);
  if (!m) return 0;
  let h = parseInt(m[1], 10), mi = parseInt(m[2], 10), sec = parseInt(m[3] || '0', 10);
  const low = s.toLowerCase();
  if (/半夜|午夜|深夜|夜里|夜裡|夜間|夜间/.test(low)) {           // night: 9–11 pm, 12–5 am
    if (h === 12) h = 0; else if (h >= 9 && h < 12) h += 12;
  } else if (/中午|正午/.test(low)) {                              // around noon: 11, 12, 1–2
    if (h < 11) h += 12;
  } else if (/p\.?\s?m\.?|下午|晚上|傍晚|午後/.test(low)) { if (h < 12) h += 12; }
  else if (/a\.?\s?m\.?|上午|早上|凌晨|午前/.test(low) && h === 12) h = 0;
  return ((h * 60 + mi) * 60 + sec) * 1000;
}
/* Wall-clock time of a parsed line as if it were UTC (no DST surprises). */
function wallMs(m, order) {
  const p = String(m.date || '').split(/[\/\.\-]/);
  if (p.length < 3) return 0;
  let y, mo, da;
  if (p[0].length === 4) [y, mo, da] = p;
  else if (order === 'mdy') [mo, da, y] = p;
  else [da, mo, y] = p;
  const yy = y.length === 2 ? 2000 + parseInt(y, 10) : parseInt(y, 10);
  return Date.UTC(yy, parseInt(mo, 10) - 1, parseInt(da, 10)) + timeOfDayMs(m.time);
}
function _ymd(ms) { const d = new Date(ms); return `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}`; }
function _hm(ms) { const d = new Date(ms); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; }
/* A file whose name collides between two exports is kept under "<n>~name";
   people only ever see (and save as) the real name. */
function displayFileName(name) { return String(name || '').replace(/^\d+~/, ''); }
function _cmbText(m) { return normLine(m.attachment ? 'att:' + getMediaType(m.attachment) + ' ' + (m.text || '') : (m.text || m.raw || '')); }
function _isPlaceholder(m) { return !!(m.isDeleted || m.attachmentMissing || m.kind === 'pending' || m.kind === 'view-once' || m.kind === 'deleted'); }

/* parsed: [{ messages, dateOrder, fps, src, media }] (earliest export first).
   Returns { messages, mediaCount, fileMap, report } or null when the
   exports don't look like the same chat. */
function combineParsed(parsed, opts = {}) {
  const veto = opts.unpair || Object.create(null);   // "not the same person" (My corrections)
  const fileMap = new Map(parsed[0].media);
  let A = parsed[0].messages.map((m, i) => Object.assign(m, { _ts: wallMs(m, parsed[0].dateOrder), _src: 0, _fp: parsed[0].fps[i], _oi: i }));
  // Reply targets as message objects, so they survive re-indexing.
  const linkQuotes = list => { for (const m of list) if (m.quotedIdx != null) m._q = list[m.quotedIdx]; };
  linkQuotes(A);
  const report = { exports: parsed.length, both: 0, added: 0, offsets: [], names: [] };
  // The time each export covers (merged lines count for their own export).
  const span = list => {
    let lo = Infinity, hi = -Infinity;
    for (const m of list) if (!m._isReactionRecord) { if (m._ts < lo) lo = m._ts; if (m._ts > hi) hi = m._ts; }
    return [lo, hi];
  };
  const covers = [span(A)];
  for (let s = 1; s < parsed.length; s++) {
    const P = parsed[s];
    const B = P.messages.map((m, i) => Object.assign(m, { _ts: wallMs(m, P.dateOrder), _src: s, _fp: P.fps[i] }));
    linkQuotes(B);
    // Files: same name in two exports may be two different photos (Android
    // numbers them per phone) — keep the second one under its own key.
    for (const [k, ref] of P.media) {
      if (!fileMap.has(k)) fileMap.set(k, ref);
      else if (fileMap.get(k) !== ref) fileMap.set(`${s}~${k}`, ref);
    }
    for (const m of B) if (m.attachment && fileMap.has(`${s}~${m.attachment.toLowerCase()}`)) m.attachment = `${s}~${m.attachment}`;

    // 3. Clock offset from anchors (unique, non-trivial texts).
    const once = list => {
      const seen = new Map();
      for (const m of list) {
        if (m.isSystem || m._isReactionRecord || m.attachment) continue;
        const k = _cmbText(m);
        if (k.length < 6) continue;
        seen.set(k, seen.has(k) ? null : m);
      }
      return seen;
    };
    const onceA = once(A), onceB = once(B);
    const votes = new Map(), pairs = [];
    for (const [k, b] of onceB) {
      const a = onceA.get(k);
      if (!a || !b) continue;
      const d = Math.round((a._ts - b._ts) / 900000) * 900000;   // 15-minute steps
      votes.set(d, (votes.get(d) || 0) + 1);
      pairs.push([a, b, d]);
    }
    let offset = 0, best = 0;
    for (const [d, n] of votes) if (n > best || (n === best && Math.abs(d) < Math.abs(offset))) { best = n; offset = d; }
    // Same chat? Enough anchors must agree. With (almost) no anchors, the
    // exports may only continue each other: then they must not overlap in
    // time and must share a person. O(n + m).
    const [aFirst, aLast] = span(A), [bFirst, bLast] = span(B);
    if (pairs.length >= 3) {
      if (best < Math.max(3, pairs.length * 0.5)) return null;
    } else {
      const peopleA = new Set();
      for (const m of A) if (m.sender) peopleA.add(m.sender);
      let shared = false;
      for (const m of B) if (m.sender && peopleA.has(m.sender)) { shared = true; break; }
      const apart = bFirst + offset > aLast || bLast + offset < aFirst;
      if (!shared || !apart) return null;
    }
    report.offsets.push(offset);

    // 4. Names: votes from anchor pairs that agree with the offset.
    const nv = new Map();
    for (const [a, b, d] of pairs) {
      if (d !== offset || !a.sender || !b.sender) continue;
      const key = b.sender + '\u0001' + a.sender;
      nv.set(key, (nv.get(key) || 0) + 1);
    }
    const map = new Map(), usedA = new Set();
    for (const [key, n] of [...nv].sort((x, y) => y[1] - x[1])) {
      const [bn, an] = key.split('\u0001');
      if (map.has(bn) || usedA.has(an)) continue;
      if (bn !== an && veto[bn] === an) continue;      // the reader said: not the same person
      map.set(bn, an); usedA.add(an);
      if (bn !== an) report.names.push([bn, an, n]);
    }
    const who = m => (m.sender ? map.get(m.sender) || m.sender : null);

    // 5. Match B into A (±2 min buckets), then merge by time.
    const buckets = new Map();
    for (let i = 0; i < A.length; i++) {
      const k = Math.floor(A[i]._ts / 60000);
      (buckets.get(k) || buckets.set(k, []).get(k)).push(i);
    }
    const taken = new Uint8Array(A.length);
    const extra = [];
    const mapName = n => (n && map.has(n) ? map.get(n) : n);
    const live = [];
    for (const b of B) {
      if (b._isReactionRecord) continue;
      b._ts += offset;
      if (b.sender) b.sender = who(b);
      for (const f of ['actor', 'quotedSender', 'deletedBy', '_wasSender']) if (b[f]) b[f] = mapName(b[f]);
      if (Array.isArray(b.reactions)) b.reactions = b.reactions.map(r => (r.by && map.has(r.by) ? { ...r, by: map.get(r.by) } : r));
      live.push(b);
    }
    // Pass 1 takes every exact match, pass 2 pairs the leftovers — so a
    // placeholder can never take the line that matches another one exactly.
    const hitOf = new Map();
    const scan = (b, exact) => {
      const mk = Math.floor(b._ts / 60000), kb = exact ? _cmbText(b) : null;
      for (let d = -_COMBINE_WINDOW_MIN; d <= _COMBINE_WINDOW_MIN; d++) {
        for (const i of buckets.get(mk + d) || []) {
          if (taken[i]) continue;
          const a = A[i];
          if (!!a.isSystem !== !!b.isSystem || (a.sender || null) !== (b.sender || null)) continue;
          if (exact) { if (_cmbText(a) === kb) return i; continue; }
          if (a.isSystem) {
            // The same event worded by each phone ("You added Bea" / "Ann added
            // Bea"): same kind, the same minute.
            if (a.kind === b.kind && Math.abs(d) <= 1) return i;
            continue;
          }
          if (_isPlaceholder(a) || _isPlaceholder(b) || a.edited || b.edited ||
              (a.kind === b.kind && a.kind !== 'text') ||
              (a.attachment && b.attachment && getMediaType(a.attachment) === getMediaType(b.attachment))) return i;
        }
      }
      return -1;
    };
    for (const b of live) { const i = scan(b, true); if (i >= 0) { taken[i] = 1; hitOf.set(b, i); } }
    for (const b of live) { if (hitOf.has(b)) continue; const i = scan(b, false); if (i >= 0) { taken[i] = 1; hitOf.set(b, i); } }
    for (const b of live) {
      const hit = hitOf.has(b) ? hitOf.get(b) : -1;
      if (hit < 0) { if (offset) { b.date = _ymd(b._ts); b.time = _hm(b._ts); } extra.push(b); continue; }
      report.both++;
      const a = A[hit];
      b._mergedInto = a;
      // The richer version wins: a real file over "media omitted", words
      // over a deleted/waiting placeholder; reactions are united.
      if (a.attachmentMissing && b.attachment) { a.attachment = b.attachment; a.attachmentMissing = false; a.kind = b.kind; a.meta = b.meta; a.text = b.text; delete a.raw; }
      else if (_isPlaceholder(a) && !_isPlaceholder(b) && !a.attachment) {
        for (const f of ['text', 'kind', 'meta', 'attachment', 'edited']) a[f] = b[f];
        a.isDeleted = false; delete a.deletedBy; a.attachmentMissing = false;
      }
      if (Array.isArray(b.reactions) && b.reactions.length) {
        const have = new Set((a.reactions || []).map(r => r.by + '\u0001' + r.emoji));
        a.reactions = (a.reactions || []).concat(b.reactions.filter(r => !have.has(r.by + '\u0001' + r.emoji)));
      }
      if (!a.quotedText && b.quotedText) { a.quotedText = b.quotedText; a._q = b._q; a.quotedSender = b.quotedSender; }
    }
    report.added += extra.length;
    covers.push(span(B));
    // Stable two-pointer merge by time; ties keep A first.
    const out = new Array(A.length + extra.length);
    let i = 0, j = 0, k = 0;
    while (i < A.length || j < extra.length) {
      if (j >= extra.length || (i < A.length && A[i]._ts <= extra[j]._ts)) out[k++] = A[i++];
      else out[k++] = extra[j++];
    }
    A = out;
  }

  // 6. Seams: where each later export starts, where an export ends early.
  const seams = [];
  const allFirst = A[0]._ts, allLast = A[A.length - 1]._ts;
  for (let s = 0; s < parsed.length; s++) {
    const [first, last] = covers[s];
    if (s > 0 && first > allFirst) seams.push({ ts: first, label: parsed[s].src.label, which: 'start', before: true });
    if (last < allLast - 60000) seams.push({ ts: last, label: parsed[s].src.label, which: 'end', before: false });
  }
  for (const sm of seams.sort((x, y) => y.ts - x.ts)) {
    let at = A.findIndex(m => (sm.before ? m._ts >= sm.ts : m._ts > sm.ts));
    if (at < 0) at = A.length;
    A.splice(at, 0, { date: _ymd(sm.ts), time: _hm(sm.ts), sender: null, text: '', attachment: null, isSystem: true,
      kind: 'system', meta: { seam: sm.which, label: sm.label }, _ts: sm.ts, _fp: cyrb53('seam\u0001' + sm.which + '\u0001' + sm.label + '\u0001' + sm.ts) });
  }

  // Dates in one format for every export (year first: no order to guess),
  // reply targets back to indices, fingerprints aligned with the list.
  const pos = new Map();
  A.forEach((m, i) => { pos.set(m, i); m.date = _ymd(m._ts); });
  let media = 0;
  for (const m of A) {
    let q = m._q;
    while (q && q._mergedInto) q = q._mergedInto;
    if (m._q !== undefined || m.quotedIdx != null) {
      m.quotedIdx = q && pos.has(q) ? pos.get(q) : null;
      if (q && pos.has(q)) m.quotedSender = q.sender;
    }
    if (m.attachment || m.attachmentMissing) media++;
    delete m._q;
  }
  return { messages: A, mediaCount: media, fileMap, report, fps: Float64Array.from(A, m => m._fp) };
}

async function readSourceText(src) {
  let blob = src.text;
  if (!(blob instanceof Blob)) {
    blob = await zipEntryBlob(src.text);
    if ((await crc32OfBlob(blob)) !== src.text.crc) throw new ZipError('corrupt', 'chat text CRC');
  }
  return readTextWithEncoding(blob);
}

/* Open several exports of one chat as one. The combined chat keeps the
   identity (names, photos, bookmarks, corrections) of its earliest export. */
async function openCombinedSources(srcs) {
  // If these turn out not to be one chat, the reader gets back what they
  // had open (reading replaces the chat area, so it is reopened).
  const before = currentSources();
  closeChatChooser();
  if (state.messages.length) resetState();
  chatSources.current = { combined: srcs };
  showLoading(t('combine.reading', { n: srcs.length }));
  try {
    await lexiconReady;
    await t2sReady;
    const parsed = [];
    for (const src of srcs) {
      const text = await readSourceText(src);
      const p = await parseChatText(text);
      p.fps = await assignFingerprints(p.messages);
      p.src = src; p.text = text; p.media = src.media;
      const people = new Set();
      for (const m of p.messages) if (!m.isSystem && m.sender && !m._isReactionRecord) people.add(m.sender);
      p.chatId = computeChatId([...people], p.messages[0] ? p.messages[0].date : '');
      // That export's own date-order correction (made when it was open alone).
      p.meta = sanitizeChatMeta(await dbGet(p.chatId));
      const ord = p.meta && p.meta.corrections && p.meta.corrections.chat.dateOrder;
      if (ord) p.dateOrder = ord.v;
      p.first = p.messages.length ? wallMs(p.messages[0], p.dateOrder) : Infinity;
      parsed.push(p);
    }
    parsed.sort((a, b) => a.first - b.first);
    const c0 = parsed[0].meta && parsed[0].meta.corrections;
    const res = parsed.every(p => p.messages.length) ? combineParsed(parsed, { unpair: c0 ? c0.unpair : undefined }) : null;
    if (!res) {
      if (before.length) {
        await (before.length > 1 ? openCombinedSources(before) : openChatSource(before[0]));
        showCorrToast(t('combine.different'));
      } else showError(t('combine.different'));
      return;
    }
    state.fileMap = res.fileMap;
    state.dateFieldOrder = state.inferredDateOrder = 'ymd';
    _parseDateMsCache.clear(); _formatDateCache.clear();
    state.fps = res.fps;
    state.combineReport = res.report;
    await renderParsedChat(res.messages, res.mediaCount, parsed[0].text, parsed[0].src.textName, { chatId: parsed[0].chatId, combined: true });
    const r = res.report;
    const offH = r.offsets.find(o => o) || 0;
    // Everything the merge decided on its own is said out loud (and the
    // name pairing can be undone in My corrections).
    showCorrToast(t('combine.done', { n: r.exports, total: state.messages.length.toLocaleString(), both: r.both.toLocaleString() }) +
      (offH ? ' ' + t('combine.offset', { h: Math.abs(offH / 3600000) }) : '') +
      (r.names.length ? ' ' + t('combine.paired', { list: r.names.map(([bn, an]) => `“${bn}” = “${an}”`).join(', ') }) : ''));
  } catch (e) {
    (e instanceof ZipError ? console.warn : console.error)(e);
    // An export that can't be read must not cost the reader the chat they had open.
    const same = before.length === srcs.length && before.every(x => srcs.includes(x));
    if (before.length && !same) {
      await (before.length > 1 ? openCombinedSources(before) : openChatSource(before[0]));
      showCorrToast(zipErrorMessage(e));
    } else showError(zipErrorMessage(e));
  }
}
/* The exports behind the open chat (one source or a combined set). */
function currentSources() {
  const c = chatSources.current;
  return !c ? [] : (c.combined ? c.combined.slice() : [c]);
}
/* "Add another export of this chat…": pick a .zip / chat .txt (+ media). */
async function addExportToCurrent(files) {
  const nodes = [...files].map(f => ({ path: f.webkitRelativePath || f.name, ref: f }));
  let found;
  // Nothing has been replaced yet: a file that can't be read leaves the open
  // chat as it is, with a notice.
  try { found = await discoverChatSources(nodes); }
  catch (e) { showCorrToast(zipErrorMessage(e)); return; }
  if (!found.length) { showCorrToast(t(nodes.length === 1 ? 'load.noChatOne' : 'load.noChat', { n: nodes.length.toLocaleString() })); return; }
  const srcs = currentSources().concat(found);
  chatSources.list = Array.from(new Set(chatSources.list.concat(found)));
  markLoadStart();
  await openCombinedSources(srcs);
}

