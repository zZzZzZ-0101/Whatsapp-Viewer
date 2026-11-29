/* ---------- Index building ---------- */
/* One O(N) sweep for what the first paint needs:
     1. dateIndex / dateOrder — date picker and timeline
     2. galleryState.items     — facts only; HTML/URLs are built lazily
   Message rows are NOT built here (L-03): the render window builds the
   ≤ MAX_RENDERED rows it shows, so state.messageEls[i] is non-null ⟺
   renderStartIdx <= i < renderEndIdx. The search index is built after the
   chat is on screen (scheduleSearchIndex). */
async function buildIndices(opts = {}) {
  const total = state.messages.length;
  state.trigramIndex = null;
  state.dateIndex = new Map();
  state.dateOrder = [];
  state.repliesByIdx = new Map();
  // keepRows: corrections rebuild the indices while the window is on screen;
  // the rows are replaced afterwards by one atomic re-render (single mutator).
  if (!opts.keepRows) state.messageEls = new Array(total).fill(null);
  galleryState.items = [];
  const CHUNK = 20000;
  for (let i = 0; i < total; i++) {
    const m = state.messages[i];
    if (m.quotedIdx != null && !m.hiddenCopy && !m.isSystem && !m._isReactionRecord) {
      let arr = state.repliesByIdx.get(m.quotedIdx);
      if (!arr) { arr = []; state.repliesByIdx.set(m.quotedIdx, arr); }
      arr.push(i);
    }
    if (m.attachment && !m.hiddenCopy) {
      galleryState.items.push({
        msgIdx: i,
        filename: m.attachment,
        date: m.date,
        time: m.time,
        sender: m.sender,
        type: getMediaType(m.attachment),
        ts: parseDateMs(m.date),
        html: null,                       // built lazily
      });
    }
    const d = m.date;
    if (!state.dateIndex.has(d)) {
      state.dateIndex.set(d, i);
      state.dateOrder.push({ date: d, idx: i, ts: parseDateMs(d) });
    }
    if (i > 0 && i % CHUNK === 0 && !opts.keepRows) {
      showLoadingProgress(t('parse.indexing'), i, total);
      await yieldToUI();
    }
  }
  if (total) {
    $('tl-start').textContent = formatDate(state.messages[0].date);
    $('tl-end').textContent = formatDate(state.messages[total - 1].date);
  }
  // Timeline scrubber model — strictly-increasing per-message timestamps.
  buildScrubModel();
  scheduleRiver();                 // the month bars behind it, when idle (33)
}

/* ---------- Search index: trigrams in compressed-sparse-row form ----------
   Every distinct trigram (three UTF-16 units of the lower-cased "text +
   sender", packed into one 48-bit number — no substring allocation) gets an
   id; its postings are post[off[id] .. off[id+1]): ascending message
   indices in ONE Uint32Array for the whole chat.
   Build, two passes, in idle slices after the chat is painted:
     pass 1  tokenise each searchable message once into a temporary id
             stream, counting an id once per message (lastSeen[id] === i,
             O(1) — no per-message Set);
     pass 2  prefix-sum the counts into offsets and scatter the stream.
   O(total chars) time; 4 bytes per posting (a JS array of numbers costs
   ~8–9 bytes plus per-array headers and growth slack — 2.7 M postings at
   123k messages). Query: rarest list first, then galloping intersection,
   O(k·log(n/k)) for lists of k ≤ n entries instead of O(k + n). Until the
   index is ready, searchCandidates() returns null and doSearch scans. */
/* Search compares FOLDED text: lower case, direction marks ignored (a Hebrew
   or Arabic writer's keyboard puts them inside words), Greek final ς as σ,
   accents ignored (below).
   A highlight is found in the folded text and mapped back to the original —
   lower-casing can change the length (İ → i̇, two code units), so mapping by
   position marked the wrong letters and cut emoji in half (torture K3/K5).
   searchFold: O(length). foldedRanges: O(length), for the few texts shown. */
const _SEARCH_MARKS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
/* OpenCC 1-to-1 Traditional → Simplified BMP map (Apache-2.0, tools/opencc/).
   Inflated once via DecompressionStream into a Uint16Array(65536) for O(1)
   per-character folding without allocating Maps. 1-to-1 mapping keeps
   foldedRanges() character indices exact so 简体 highlights 繁體 and vice versa. */
const OPENCC_T2S_DATA = /* @opencc:begin */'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'/* @opencc:end */;
let _t2sTable = null;
const t2sReady = (async () => {
  if (!OPENCC_T2S_DATA || typeof DecompressionStream !== 'function') return null;
  try {
    const bin = Uint8Array.from(atob(OPENCC_T2S_DATA), c => c.charCodeAt(0));
    const txt = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    const nl = txt.indexOf('\n');
    if (nl > 0) {
      const trad = txt.slice(0, nl), simp = txt.slice(nl + 1);
      const tbl = new Uint16Array(65536);
      for (let i = 0, n = Math.min(trad.length, simp.length); i < n; i++) tbl[trad.charCodeAt(i)] = simp.charCodeAt(i);
      _t2sTable = tbl;
    }
    return _t2sTable;
  } catch (e) {
    console.warn('[opencc] unavailable:', e);
    return null;
  }
})();
function _foldT2S(s) {
  if (!_t2sTable) return s;
  let out = null;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0x3400) {
      const m = _t2sTable[c];
      if (m) {
        if (!out) out = s.slice(0, i);
        out += String.fromCharCode(m);
        continue;
      }
    }
    if (out) out += s[i];
  }
  return out || s;
}
/* Accents are ignored too (2026-11-27, MARKET idea 1): "cafe" finds "café",
   "sao paulo" "São Paulo" — what people type on a phone. NFD, drop the
   combining accents U+0300–036F, then NFC again: plain NFD would leave
   Korean split into jamo, and Japanese dakuten / Indic vowel signs are
   outside that range, so they stay. Letters with no decomposition come
   from a small table. ASCII text takes the old path. O(length). */
const _SEARCH_ACCENTS = /[\u0300-\u036f]/g;
const _SEARCH_LETTERS = { 'ł': 'l', 'ø': 'o', 'đ': 'd', 'ħ': 'h', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe' };
const _SEARCH_LETTER_RE = /[łøđħßæœ]/g;
function _foldAccents(low) {
  return _foldT2S(low.normalize('NFD').replace(_SEARCH_ACCENTS, '').normalize('NFC').replace(_SEARCH_LETTER_RE, c => _SEARCH_LETTERS[c]));
}
function searchFold(s) {
  const low = String(s || '').toLowerCase().replace(_SEARCH_MARKS, '').replace(/ς/g, 'σ');
  return /[^\x00-\x7f]/.test(low) ? _foldAccents(low) : low;
}
/* Parse a YYYY / YYYY-MM / YYYY-MM-DD bound for before:/after: search modifiers.
   endOfPeriod=true returns the exclusive upper bound (first ms after the date). */
function _searchDateBound(s, endOfPeriod) {
  const m = /^(\d{4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/.exec(String(s || '').trim());
  if (!m) return null;
  const y = +m[1], mo = m[2] ? +m[2] - 1 : (endOfPeriod ? 11 : 0);
  if (mo < 0 || mo > 11) return null;
  const maxD = new Date(y, mo + 1, 0).getDate();
  const d = m[3] ? +m[3] : (endOfPeriod ? maxD : 1);
  if (d < 1 || d > maxD) return null;
  return endOfPeriod ? new Date(y, mo, d + 1).getTime() : new Date(y, mo, d).getTime();
}
/* Search 2.0 query parser: supports structured operators (from:, has:, before:,
   after:, is:bookmarked), quoted phrases ("exact phrase"), multi-word AND,
   negation (-word, -"phrase"), and explicit OR between clauses. O(|query|). */
function parseSearchQuery(raw) {
  const s = String(raw || '').trim();
  const q = { raw: s, clauses: [[]], neg: [], from: null, has: [], beforeMs: null, afterMs: null, bookmarked: false, terms: [], phrase: '' };
  if (!s) return q;
  // Tokenise respecting quoted strings and operator:value pairs.
  const tokRe = /(-?(?:from|has|before|after|is):(?:"[^"]*"|'[^']*'|[^\s]+)|-"[^"]*"|"[^"]*"|[^\s]+)/gi;
  let m;
  const bareWords = [];
  while ((m = tokRe.exec(s)) !== null) {
    const tok = m[1];
    const op = /^(-?)(from|has|before|after|is):(.*)$/i.exec(tok);
    if (op) {
      const k = op[2].toLowerCase();
      let v = op[3].replace(/^["']|["']$/g, '').trim();
      if (!v) continue;
      if (k === 'from') q.from = searchFold(v);
      else if (k === 'has') q.has.push(v.toLowerCase());
      else if (k === 'before') { const ms = _searchDateBound(v, false); if (ms != null) q.beforeMs = ms; }
      else if (k === 'after') { const ms = _searchDateBound(v, true); if (ms != null) q.afterMs = ms; }
      else if (k === 'is' && /^(bookmarked|bookmark|starred|star)$/i.test(v)) q.bookmarked = true;
      continue;
    }
    if (tok === 'OR' && q.clauses[q.clauses.length - 1].length > 0) {
      q.clauses.push([]);
      continue;
    }
    const neg = tok.startsWith('-') && tok.length > 1;
    const body = (neg ? tok.slice(1) : tok).replace(/^"|"$/g, '');
    const folded = searchFold(body).trim();
    if (!folded) continue;
    if (neg) {
      q.neg.push(folded);
    } else {
      q.clauses[q.clauses.length - 1].push(folded);
      if (!q.terms.includes(folded)) q.terms.push(folded);
      bareWords.push(folded);
    }
  }
  q.clauses = q.clauses.filter(c => c.length > 0);
  q.phrase = bareWords.length > 1 && q.clauses.length === 1 ? bareWords.join(' ') : (q.terms[0] || '');
  return q;
}
/* → [[start, end), …] in the ORIGINAL text, whole characters, at most `max`.
   `q` may be a folded string OR an array of folded strings (multi-word search). */
function foldedRanges(text, q, max = Infinity) {
  text = String(text || '');
  const terms = Array.isArray(q) ? q.filter(Boolean) : (q ? [q] : []);
  if (!terms.length) return [];
  let fs = '';
  const starts = [], ends = [];
  for (let i = 0; i < text.length;) {
    const ch = String.fromCodePoint(text.codePointAt(i)), n = ch.length;
    _SEARCH_MARKS.lastIndex = 0;
    if (!_SEARCH_MARKS.test(ch)) {
      let low = ch.toLowerCase().replace(/ς/g, 'σ');
      if (low.charCodeAt(0) > 0x7f || low.length > 1) low = _foldAccents(low);
      for (let k = 0; k < low.length; k++) { starts.push(i); ends.push(i + n); }
      fs += low;
    }
    i += n;
  }
  const raw = [];
  for (const term of terms) {
    let from = 0, at;
    while (raw.length < max * 4 && (at = fs.indexOf(term, from)) !== -1) {
      raw.push([graphemeFloor(text, starts[at]), graphemeCeil(text, ends[at + term.length - 1])]);
      from = at + term.length;
    }
  }
  if (raw.length <= 1) return raw.slice(0, max);
  raw.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const out = [];
  for (const r of raw) {
    const prev = out[out.length - 1];
    if (prev && r[0] < prev[1]) { if (r[1] > prev[1]) prev[1] = r[1]; }
    else { out.push([r[0], r[1]]); if (out.length >= max) break; }
  }
  return out;
}
/* "Did you mean …?" (2026-11-27, MARKET idea 3): a one-word search that
   finds nothing suggests the chat's own words within one typing slip
   (two for words over five letters) — a letter more, less, changed, or two
   swapped (optimal string alignment distance) — nearest first, then the
   most used. Only Latin words (the index autocomplete builds); runs only
   when nothing was found. O(V · L²) for V words, each row cut off as soon
   as it can no longer be within the limit. */
function searchSuggestions(query, max = 3) {
  const q = searchFold(String(query || '')).trim();
  if (!state.wordFreq || !/^[a-z][a-z'\u2019]{3,24}$/.test(q)) return [];
  const lim = q.length <= 5 ? 1 : 2;
  const out = [];
  for (const [w, n] of state.wordFreq) {
    if (w === q || Math.abs(w.length - q.length) > lim) continue;
    const d = _osaDistance(q, w, lim);
    if (d <= lim) out.push({ w, n, d });
  }
  out.sort((a, b) => a.d - b.d || b.n - a.n || (a.w < b.w ? -1 : 1));
  return out.slice(0, max);
}
function _osaDistance(a, b, lim) {
  const m = a.length, n = b.length;
  let prev2 = null, prev = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    const cur = new Array(n + 1);
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= n; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > lim) return lim + 1;
    prev2 = prev; prev = cur;
  }
  return prev[n];
}
function isSearchable(m) {
  // Calls, notices, pins and other events are not "said" — WhatsApp's own
  // search doesn't find them either (Lai, Phase 2 decision 4).
  return !!m && !m.isSystem && !isEventKind(m) && !m._isReactionRecord && !m.hiddenCopy;   // a hidden copy is found once, as the photo kept
}
function _tgKey(s, p) {
  return s.charCodeAt(p) * 4294967296 + s.charCodeAt(p + 1) * 65536 + s.charCodeAt(p + 2);
}
/* Chinese, Japanese and Korean words are often two characters (吃饭, 妈妈,
   사랑), shorter than a trigram, so those searches read every message.
   Pairs with a CJK character get a key of their own (negative, so it never
   meets a trigram key). Audit ALG-02, 2026-10-17. */
function _isCjkUnit(c) {
  return (c >= 0x3040 && c <= 0x30FF) || (c >= 0x3400 && c <= 0x9FFF) || (c >= 0xAC00 && c <= 0xD7AF) || (c >= 0xF900 && c <= 0xFAFF);
}
function _bgKey(s, p) {
  const a = s.charCodeAt(p), b = s.charCodeAt(p + 1);
  return _isCjkUnit(a) || _isCjkUnit(b) ? -(a * 65536 + b) - 1 : 0;
}
async function buildSearchIndex(gen) {
  const msgs = state.messages, N = msgs.length;
  const ids = new Map();                   // trigram / CJK-pair key → id
  let counts = [], lastSeen = [];          // per id
  let stream = new Uint32Array(1 << 16), len = 0;
  const msgEnd = new Uint32Array(N);       // stream end per message
  const SLICE = 4000;
  const add = (key, i) => {
    let id = ids.get(key);
    if (id === undefined) { id = counts.length; ids.set(key, id); counts.push(0); lastSeen.push(-1); }
    if (lastSeen[id] === i) return;
    lastSeen[id] = i;
    counts[id]++;
    if (len === stream.length) { const g = new Uint32Array(len * 2); g.set(stream); stream = g; }
    stream[len++] = id;
  };
  for (let i = 0; i < N; i++) {
    const m = msgs[i];
    if (isSearchable(m)) {
      const hay = searchFold((m.text || '') + ' ' + (m.sender || ''));
      for (let p = 0, L = hay.length - 2; p < L; p++) add(_tgKey(hay, p), i);
      for (let p = 0, L = hay.length - 1; p < L; p++) { const k = _bgKey(hay, p); if (k) add(k, i); }
    }
    msgEnd[i] = len;
    if (i % SLICE === SLICE - 1) {
      await yieldToUI();
      if (gen !== dataGen()) return null;
    }
  }
  const T = counts.length;
  const off = new Uint32Array(T + 1);
  for (let t = 0; t < T; t++) off[t + 1] = off[t] + counts[t];
  const post = new Uint32Array(len);
  const cursor = off.slice(0, T);
  counts = lastSeen = null;
  let start = 0;
  for (let i = 0; i < N; i++) {
    const end = msgEnd[i];
    for (let k = start; k < end; k++) post[cursor[stream[k]]++] = i;
    start = end;
    if (i % (SLICE * 4) === SLICE * 4 - 1) {
      await yieldToUI();
      if (gen !== dataGen()) return null;
    }
  }
  return { ids, off, post, postings: len };
}
/* ============================================================
   INLINE BLOB WEB WORKER — OFF-THREAD SEARCH & WORD INDEXING (P3 #12)

   Builds BOTH the CSR trigram/CJK-bigram index (`state.trigramIndex`) and
   the autocomplete word/bigram frequency list (`state.wordFreq`,
   `state.wordList`) off the main thread in one folded pass, returning the
   typed arrays via zero-copy Transferables. Written as a real JS function
   and serialized via `.toString()` so ESLint and static-checks validate it
   with zero duplicate source files. Falls back transparently to the
   main-thread idle-sliced builders if `Worker` is unavailable or fails.
   CSP allows `worker-src 'self' blob:` while `connect-src 'none'` continues
   to block any network access from inside the worker.
   ============================================================ */
let _idxWorker = null;
let _idxWorkerUrl = null;
let _idxWorkerGen = -1;

function terminateIndexWorker() {
  _idxWorkerGen = -1;
  if (_idxWorker) {
    try { _idxWorker.terminate(); } catch (_) { /* ignore */ }
    _idxWorker = null;
  }
  if (_idxWorkerUrl) {
    try { URL.revokeObjectURL(_idxWorkerUrl); } catch (_) { /* ignore */ }
    _idxWorkerUrl = null;
  }
}

function _indexWorkerMain() {
  const MARKS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
  const ACCENTS = /[\u0300-\u036f]/g;
  const LETTERS = { 'ł': 'l', 'ø': 'o', 'đ': 'd', 'ħ': 'h', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe' };
  const LETTER_RE = /[łøđħßæœ]/g;
  const LATIN_RE = /[a-z][a-z0-9'\u2019]{2,24}/g;
  const CJK_RE = /[\u3400-\u9FFF\uF900-\uFAFF]+/g;

  self.onmessage = e => {
    const { idxs, flags, joined, t2s, buildWords } = e.data;
    const M = idxs.length;
    const foldT2S = s => {
      if (!t2s) return s;
      let out = null;
      for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if (c >= 0x3400) {
          const m = t2s[c];
          if (m) {
            if (!out) out = s.slice(0, i);
            out += String.fromCharCode(m);
            continue;
          }
        }
        if (out) out += s[i];
      }
      return out || s;
    };
    const fold = s => {
      const low = s.toLowerCase().replace(MARKS, '').replace(/ς/g, 'σ');
      if (!/[^\x00-\x7f]/.test(low)) return low;
      return foldT2S(low.normalize('NFD').replace(ACCENTS, '').normalize('NFC').replace(LETTER_RE, c => LETTERS[c]));
    };
    const tgKey = (s, p) => s.charCodeAt(p) * 4294967296 + s.charCodeAt(p + 1) * 65536 + s.charCodeAt(p + 2);
    const isCjk = c => (c >= 0x3040 && c <= 0x30FF) || (c >= 0x3400 && c <= 0x9FFF) || (c >= 0xAC00 && c <= 0xD7AF) || (c >= 0xF900 && c <= 0xFAFF);
    const bgKey = (s, p) => {
      const a = s.charCodeAt(p), b = s.charCodeAt(p + 1);
      return isCjk(a) || isCjk(b) ? -(a * 65536 + b) - 1 : 0;
    };

    const ids = new Map();
    const keyArr = [], counts = [], lastSeen = [];
    let stream = new Uint32Array(1 << 16), len = 0;
    const recEnd = new Uint32Array(M);
    const senderCache = new Map();
    const freq = buildWords ? new Map() : null;

    const add = (key, msgIdx) => {
      let id = ids.get(key);
      if (id === undefined) {
        id = counts.length;
        ids.set(key, id);
        keyArr.push(key);
        counts.push(0);
        lastSeen.push(-1);
      }
      if (lastSeen[id] === msgIdx) return;
      lastSeen[id] = msgIdx;
      counts[id]++;
      if (len === stream.length) {
        const g = new Uint32Array(len * 2);
        g.set(stream);
        stream = g;
      }
      stream[len++] = id;
    };

    let pos = 0;
    for (let r = 0; r < M; r++) {
      let end = joined.indexOf('\u0000', pos);
      if (end < 0) end = joined.length;
      const rec = joined.slice(pos, end);
      pos = end + 1;
      const sep = rec.indexOf('\u0001');
      const rawText = sep >= 0 ? rec.slice(0, sep) : rec;
      const rawSender = sep >= 0 ? rec.slice(sep + 1) : '';
      const ft = rawText ? fold(rawText) : '';
      let fs = '';
      if (rawSender) {
        fs = senderCache.get(rawSender);
        if (fs === undefined) { fs = fold(rawSender); senderCache.set(rawSender, fs); }
      }
      const hay = ft + ' ' + fs;
      const msgIdx = idxs[r];
      for (let p = 0, L = hay.length - 2; p < L; p++) add(tgKey(hay, p), msgIdx);
      for (let p = 0, L = hay.length - 1; p < L; p++) { const k = bgKey(hay, p); if (k) add(k, msgIdx); }
      recEnd[r] = len;

      if (freq && (flags[r] & 1) && ft) {
        LATIN_RE.lastIndex = 0;
        let lm;
        while ((lm = LATIN_RE.exec(ft)) !== null) {
          const w = lm[0];
          freq.set(w, (freq.get(w) || 0) + 1);
        }
        CJK_RE.lastIndex = 0;
        let cm;
        while ((cm = CJK_RE.exec(ft)) !== null) {
          const run = cm[0];
          if (run.length === 1) {
            freq.set(run, (freq.get(run) || 0) + 1);
          } else {
            for (let k = 0; k + 1 < run.length; k++) {
              const bg = run.slice(k, k + 2);
              freq.set(bg, (freq.get(bg) || 0) + 1);
            }
          }
        }
      }
    }

    const T = counts.length;
    const keys = Float64Array.from(keyArr);
    const off = new Uint32Array(T + 1);
    for (let t = 0; t < T; t++) off[t + 1] = off[t] + counts[t];
    const post = new Uint32Array(len);
    const cursor = off.slice(0, T);
    let start = 0;
    for (let r = 0; r < M; r++) {
      const end = recEnd[r], msgIdx = idxs[r];
      for (let k = start; k < end; k++) post[cursor[stream[k]]++] = msgIdx;
      start = end;
    }

    let wordList = null, wordCounts = null;
    const transfer = [keys.buffer, off.buffer, post.buffer];
    if (freq) {
      wordList = [...freq.keys()].sort((a, b) => (freq.get(b) - freq.get(a)) || (a < b ? -1 : 1));
      wordCounts = new Uint32Array(wordList.length);
      for (let i = 0; i < wordList.length; i++) wordCounts[i] = freq.get(wordList[i]);
      transfer.push(wordCounts.buffer);
    }
    self.postMessage({ keys, off, post, postings: len, wordList, wordCounts }, transfer);
  };
}

function _buildIndexesInWorker(gen, buildWords) {
  if (typeof Worker !== 'function' || typeof Blob !== 'function' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return Promise.resolve(null);
  }
  const msgs = state.messages, N = msgs.length;
  const idxArr = [], flagArr = [], parts = [];
  for (let i = 0; i < N; i++) {
    const m = msgs[i];
    if (!isSearchable(m)) continue;
    idxArr.push(i);
    flagArr.push(m.isDeleted ? 0 : 1);
    let txt = m.text || '';
    let snd = m.sender || '';
    if (txt.indexOf('\u0000') >= 0 || txt.indexOf('\u0001') >= 0) txt = txt.replace(/[\u0000\u0001]/g, ' ');
    if (snd.indexOf('\u0000') >= 0 || snd.indexOf('\u0001') >= 0) snd = snd.replace(/[\u0000\u0001]/g, ' ');
    parts.push(snd ? (txt + '\u0001' + snd) : txt);
  }
  const idxs = Uint32Array.from(idxArr);
  const flags = Uint8Array.from(flagArr);
  const joined = parts.join('\u0000');

  return new Promise(resolve => {
    terminateIndexWorker();
    _idxWorkerGen = gen;
    let settled = false;
    const done = val => {
      if (settled) return;
      settled = true;
      if (_idxWorkerGen === gen) terminateIndexWorker();
      resolve(val);
    };
    try {
      const blob = new Blob([`(${_indexWorkerMain.toString()})();`], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      const worker = new Worker(url);
      _idxWorker = worker;
      _idxWorkerUrl = url;
      worker.onmessage = e => {
        if (gen !== dataGen()) { done(null); return; }
        const { keys, off, post, postings, wordList, wordCounts } = e.data || {};
        if (!keys || !off || !post) { done(null); return; }
        const ids = new Map();
        for (let t = 0; t < keys.length; t++) ids.set(keys[t], t);
        let wordFreq = null;
        if (wordList && wordCounts) {
          wordFreq = new Map();
          for (let i = 0; i < wordList.length; i++) wordFreq.set(wordList[i], wordCounts[i]);
        }
        done({ trigramIndex: { ids, off, post, postings }, wordList, wordFreq });
      };
      worker.onerror = () => done(null);
      worker.postMessage(
        { idxs, flags, joined, t2s: _t2sTable || null, buildWords: !!buildWords },
        [idxs.buffer, flags.buffer]
      );
    } catch (_) {
      done(null);
    }
  });
}

function scheduleSearchIndex(opts = {}) {
  const gen = dataGen();
  const wantWords = !!opts.withWords || !state.wordList;
  const run = async () => {
    if (gen !== dataGen()) return;
    try {
      const res = await _buildIndexesInWorker(gen, wantWords);
      if (gen !== dataGen()) return;
      if (res && res.trigramIndex) {
        state.trigramIndex = res.trigramIndex;
        if (res.wordFreq && res.wordList) {
          state.wordFreq = res.wordFreq;
          state.wordList = res.wordList;
        }
        state._indexWorkerUsed = true;
        return;
      }
      // Graceful fallback: main-thread idle-sliced builders.
      state._indexWorkerUsed = false;
      const idx = await buildSearchIndex(gen);
      if (idx && gen === dataGen()) state.trigramIndex = idx;
      if (wantWords && gen === dataGen() && !state.wordList) await buildWordIndex();
    } catch (e) {
      console.warn('[search index] failed:', e);
    }
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1500 });
  else setTimeout(run, 300);
}
function _postings(idx, key) {
  const id = idx.ids.get(key);
  return id === undefined ? null : idx.post.subarray(idx.off[id], idx.off[id + 1]);
}
/* Galloping intersection of two ascending lists, small ⊆-scan into big. */
function gallopIntersect(small, big) {
  const out = [];
  const n = big.length;
  let lo = 0;
  for (let i = 0; i < small.length && lo < n; i++) {
    const x = small[i];
    if (big[lo] < x) {
      let prev = lo, step = 1, hi = lo + 1;
      while (hi < n && big[hi] < x) { prev = hi; step <<= 1; hi = prev + step; }
      let l = prev + 1, r = hi < n ? hi : n;
      while (l < r) { const mid = (l + r) >>> 1; if (big[mid] < x) l = mid + 1; else r = mid; }
      lo = l;
    }
    if (lo < n && big[lo] === x) { out.push(x); lo++; }
  }
  return out;
}

/* Build the autocomplete word/bigram index. Yields between chunks so it can
   run in the background without blocking interaction. Resolves when done; on
   completion the suggestion chips light up. */
async function buildWordIndex() {
  // Safety: a chat reset between scheduling and running would leave us with
  // an empty messages array. Bail out instead of writing junk into state.
  if (!state.messages || !state.messages.length) return;
  const freq = new Map();
  const LATIN_RE = /[a-z][a-z0-9'\u2019]{2,24}/g; // ≥3 char alpha-leading words
  const CJK_RE = /[\u3400-\u9FFF\uF900-\uFAFF]+/g; // Han characters
  const total = state.messages.length;
  const CHUNK = 5000;
  // Snapshot the load identity so a reset between yields doesn't let us
  // commit a half-built index against the WRONG chat. Length comparison
  // was the previous guard but missed the case where two consecutive
  // chats had the same message count (rare but real on standardized
  // exports). loadGen bumps unconditionally on resetState.
  const startGen = dataGen();
  for (let i = 0; i < total; i++) {
    // Per-chunk check: a swap during a yield means our `freq` / `state`
    // refs are no longer the right targets. Bail before doing more work.
    if (dataGen() !== startGen) return;
    const m = state.messages[i];
    if (m.isSystem || m.isDeleted || isEventKind(m)) {
      if (i > 0 && i % CHUNK === 0) {
        await yieldToUI();
      }
      continue;
    }
    const text = m.text;
    if (text) {
      const folded = searchFold(text);
      LATIN_RE.lastIndex = 0;
      let lm;
      while ((lm = LATIN_RE.exec(folded)) !== null) {
        const w = lm[0];
        freq.set(w, (freq.get(w) || 0) + 1);
      }
      CJK_RE.lastIndex = 0;
      let cm;
      while ((cm = CJK_RE.exec(folded)) !== null) {
        const run = cm[0];
        if (run.length === 1) {
          freq.set(run, (freq.get(run) || 0) + 1);
        } else {
          for (let k = 0; k + 1 < run.length; k++) {
            const bg = run.substr(k, 2);
            freq.set(bg, (freq.get(bg) || 0) + 1);
          }
        }
      }
    }
    if (i > 0 && i % CHUNK === 0) {
      // No progress UI here — the index builds silently in the background
      // after the chat is already rendered. Yielding keeps interaction smooth.
      await yieldToUI();
    }
  }
  // Final guard before commit. The loop completed without a swap, but the
  // post-loop yields below give one more window where a reset could land —
  // re-check loadGen each time and bail without writing into state.
  if (dataGen() !== startGen) return;
  state.wordFreq = freq;
  // Yield before the (potentially) big sort, then again after. For 100k
  // tokens this finishes in <100ms.
  await yieldToUI();
  if (dataGen() !== startGen) return;
  state.wordList = [...freq.keys()].sort((a, b) =>
    (freq.get(b) - freq.get(a)) || (a < b ? -1 : 1)
  );
}

/* Kick off buildWordIndex() AFTER the chat is on screen. We try the
   requestIdleCallback API first (browsers that support it) so the index
   builds during idle frames; falls back to setTimeout where unsupported. */
function scheduleWordIndex() {
  // Already built, or the off-thread index worker is building it now? Skip.
  if (state.wordList || _idxWorkerGen === dataGen()) return;
  const start = () => { if (!state.wordList && _idxWorkerGen !== dataGen()) buildWordIndex().catch(e => console.warn('wordIndex failed:', e)); };
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(start, { timeout: 2500 });
  } else {
    setTimeout(start, 800);
  }
}

/* Return up to `limit` suggested tokens that start with `prefix` (case
   insensitive for Latin). Falls back to substring match if no prefix hits. */
function getSuggestions(prefix, limit = 6) {
  if (!prefix || !state.wordList) return [];
  const p = searchFold(prefix);
  // Skip suggesting the query itself.
  const out = [];
  for (let i = 0; i < state.wordList.length && out.length < limit; i++) {
    const w = state.wordList[i];
    if (w === p) continue;
    if (w.startsWith(p)) out.push(w);
  }
  if (out.length === 0) {
    // No prefix hits — try substring as a fallback so e.g. typing "ppy"
    // still surfaces "happy". Capped low to stay fast.
    for (let i = 0; i < state.wordList.length && out.length < limit; i++) {
      const w = state.wordList[i];
      if (w === p) continue;
      if (w.includes(p)) out.push(w);
    }
  }
  return out;
}

/* ============================================================
   SEARCH RESULTS SIDE PANEL — lazy-loaded list of matches with
   context, sort, autocomplete suggestions. Independent from the
   chat-area renderer: it only reads state.matches / state.messages.
   ============================================================ */

const SP_PAGE = 30;   // result rows added per lazy-load step

let _spReturnTo = -1;      // the result a phone reader tapped (its card is shown again on return)
function openSearchPanel() {
  const panel = $('search-panel');
  if (!panel) return;
  if (_backPillContext === 'search') hideChatBackPill();
  panel.dataset.open = 'true';
  document.body.classList.add('search-open');
  state.searchPanelOpen = true;
  state.searchPanelUserClosed = false;
  // Lazy-attach the drag handle the first time the panel opens
  if (!panel.querySelector('.sp-resize-handle')) _installSearchPanelResizer(panel);
}
function closeSearchPanel() {
  const panel = $('search-panel');
  if (!panel) return;
  panel.dataset.open = 'false';
  document.body.classList.remove('search-open');
  state.searchPanelOpen = false;
  state.searchPanelUserClosed = true;
}

/* Resize the search panel by dragging its right edge.
   - Saves the chosen width to localStorage so it persists across reloads.
   - Min width keeps the panel useful; max width keeps the chat readable
     by leaving at least 600px for the chat-area on viewports wide enough. */
function _installSearchPanelResizer(panel) {
  const handle = document.createElement('div');
  handle.className = 'sp-resize-handle';
  panel.appendChild(handle);

  // Restore previously saved width
  const saved = parseInt(localStorage.getItem('wcv_sp_width') || '', 10);
  if (saved >= 280) {
    const cap = Math.max(280, window.innerWidth - 600);
    panel.style.width = Math.min(saved, cap) + 'px';
  }

  let dragging = false;
  let startX = 0;
  let startWidth = 0;
  const MIN = 280;
  function maxWidth() {
    // Keep at least 600px for the chat when viewport allows, otherwise
    // give the panel up to 70vw and let the chat shrink to its min.
    return Math.max(MIN, window.innerWidth - 600);
  }
  handle.addEventListener('pointerdown', (e) => {
    dragging = true;
    startX = e.clientX;
    startWidth = panel.offsetWidth;
    handle.classList.add('dragging');
    document.body.classList.add('resizing-panel');
    handle.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  handle.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const w = Math.max(MIN, Math.min(maxWidth(), startWidth + (e.clientX - startX)));
    panel.style.width = w + 'px';
  });
  function finish(e) {
    if (!dragging) return;
    dragging = false;
    handle.classList.remove('dragging');
    document.body.classList.remove('resizing-panel');
    try { handle.releasePointerCapture(e.pointerId); } catch {}
    localStorage.setItem('wcv_sp_width', String(panel.offsetWidth));
  }
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('pointercancel', finish);
  // Double-click resets to the default width.
  handle.addEventListener('dblclick', () => {
    panel.style.width = '';
    localStorage.removeItem('wcv_sp_width');
  });
}

/* Apply the active sort to a fresh copy of state.matches. Match indices
   for system messages are filtered (those don't render in the panel). */
function buildSearchPanelView() {
  let arr = state.matches.slice();
  
  if (state.searchPanelFilterSender !== 'all') {
    arr = arr.filter(idx => {
      const msg = state.messages[idx];
      return msg && msg.sender === state.searchPanelFilterSender;
    });
  }

  if (state.searchPanelFilterType !== 'all') {
    arr = arr.filter(idx => {
      const msg = state.messages[idx];
      if (!msg) return false;
      const type = state.searchPanelFilterType;
      if (type === 'text') return !msg.attachment;
      if (type === 'photo') return msg.attachment && !!msg.attachment.match(/\.(jpg|jpeg|png|webp|gif|heic)$/i);
      if (type === 'video') return msg.attachment && !!msg.attachment.match(/\.(mp4|mov|avi|mkv|webm)$/i);
      if (type === 'audio') return msg.attachment && !!msg.attachment.match(/\.(mp3|ogg|wav|m4a|aac|opus)$/i);
      if (type === 'link') return msg.text && msg.text.match(/https?:\/\//i);
      return true;
    });
  }

  // Date range filter in the search panel (From / To).
  const fromMs = state.searchPanelFilterFrom ? _searchDateBound(state.searchPanelFilterFrom, false) : null;
  const toMs = state.searchPanelFilterTo ? _searchDateBound(state.searchPanelFilterTo, true) : null;
  if (fromMs != null || toMs != null) {
    arr = arr.filter(idx => {
      const msg = state.messages[idx];
      const ts = msg ? parseDateMs(msg.date) : 0;
      if (!ts) return false;
      if (fromMs != null && ts < fromMs) return false;
      if (toMs != null && ts >= toMs) return false;
      return true;
    });
  }

  const sort = state.searchPanelSort || 'oldest';
  if (sort === 'newest') arr.reverse();
  else if (sort === 'relevant') {
    // BM25-inspired relevance ranking O(|matches| * |terms|): term frequency
    // saturation + inverse document frequency + exact phrase bonus.
    const parsed = state.searchParsed;
    const terms = parsed && parsed.terms.length ? parsed.terms : [];
    const phrase = parsed && parsed.phrase ? parsed.phrase : '';
    if (terms.length) {
      const N = Math.max(1, state.saidCount || state.messages.length);
      const idf = terms.map(tm => {
        const df = (state.wordFreq && state.wordFreq.get(tm)) || 1;
        return Math.log(1 + (N - df + 0.5) / (df + 0.5));
      });
      const scores = new Map();
      const avgdl = 48, k1 = 1.2, b = 0.75;
      for (const idx of arr) {
        const txt = searchFold((state.messages[idx] && state.messages[idx].text) || '');
        const dl = Math.max(1, txt.length);
        let sc = 0;
        for (let t = 0; t < terms.length; t++) {
          const tm = terms[t];
          let tf = 0, p = 0;
          while ((p = txt.indexOf(tm, p)) !== -1) { tf++; p += tm.length; if (tf >= 8) break; }
          if (tf) sc += idf[t] * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * dl / avgdl));
        }
        if (phrase && terms.length > 1 && txt.includes(phrase)) sc += 3;
        scores.set(idx, sc);
      }
      arr.sort((a, b) => (scores.get(b) - scores.get(a)) || (b - a));
    }
  } else if (sort === 'longest') {
    arr.sort((a, b) => {
      const lenA = (state.messages[a] && state.messages[a].text) ? state.messages[a].text.length : 0;
      const lenB = (state.messages[b] && state.messages[b].text) ? state.messages[b].text.length : 0;
      return lenB - lenA || a - b;
    });
  } else if (sort === 'shortest') {
    arr.sort((a, b) => {
      const lenA = (state.messages[a] && state.messages[a].text) ? state.messages[a].text.length : 0;
      const lenB = (state.messages[b] && state.messages[b].text) ? state.messages[b].text.length : 0;
      return lenA - lenB || a - b;
    });
  }
  // 'oldest' is the natural ascending order — no sort needed.
  state.searchPanelMatchesView = arr;
  state.searchPanelRendered = 0;
}

/* Build the HTML for one result card, including 1 line of context from the
   immediately preceding message (so the user can recognize the thread). */
function buildResultCard(matchIdx, query) {
  const msg = state.messages[matchIdx];
  if (!msg) return '';
  const senderName = getResolvedDisplayName(msg.sender) || msg.sender || '?';
  const avatarSrc = getResolvedAvatar(msg.sender);
  const initial = initialOf(senderName);
  const avatarHTML = avatarSrc
    ? `<img src="${safeImageSrc(avatarSrc)}" alt="" />`
    : escapeHtml(initial);

  // Optional context: the previous non-system message from any sender,
  // truncated. Helps users orient ("who was this said to?").
  let contextHTML = '';
  for (let k = matchIdx - 1; k >= 0 && k >= matchIdx - 3; k--) {
    const pm = state.messages[k];
    // Something someone said: not a call or notice (event kinds are not
    // speech), a reaction record or a hidden photo copy (test:review V2).
    if (!pm || pm.isSystem || isEventKind(pm) || pm._isReactionRecord || pm.hiddenCopy) continue;
    const pText = pm.text || (pm.attachment ? t('analytics.rewindMediaOnly') : '');
    if (!pText) continue;
    const pSender = getResolvedDisplayName(pm.sender) || pm.sender || '';
    const trimmed = truncateText(pText, 70);
    contextHTML = `<div class="sp-result-context">${escapeHtml(pSender)}: ${escapeHtml(trimmed)}</div>`;
    break;
  }

  // The matched text itself, with a centered window around the first hit
  // and the query highlighted via <mark>. Built with escaping + manual
  // substitution to avoid HTML injection.
  let textHTML = '';
  if (msg.isDeleted) {
    textHTML = `<em>${icon('block')} ${escapeHtml(t(msg.deletedBy && msg.deletedBy === state.myName ? 'msg.deletedYou' : 'msg.deletedSomeone'))}</em>`;
  } else if (msg.text) {
    textHTML = buildResultSnippetHTML(msg.text, query);
  } else if (msg.attachment) {
    textHTML = `<span class="sp-result-attach">${icon('attach')} ${escapeHtml(displayFileName(msg.attachment))}</span>`;
  }

  const isCurrent = (state.matches[state.currentMatch] === matchIdx);

  return `<div class="sp-result" data-current="${isCurrent}" data-match-idx="${matchIdx}">
    <div class="sp-result-meta">
      <span class="sp-result-avatar">${avatarHTML}</span>
      <span class="sp-result-sender">${escapeHtml(senderName)}</span>
      <span class="sp-result-date">${escapeHtml(formatDate(msg.date))} · ${escapeHtml(formatTime(msg.time))}</span>
    </div>
    ${contextHTML}
    <div class="sp-result-text">${textHTML}</div>
  </div>`;
}

/* Highlight terms for a query: prefer the whole phrase if contiguous, else each
   positive term from parseSearchQuery(). */
function searchHighlightTerms(query) {
  const p = (state.searchParsed && state.searchParsed.raw === String(query || '').trim())
    ? state.searchParsed : parseSearchQuery(query);
  if (!p.terms.length) return [];
  return p.phrase && p.terms.length > 1 ? [p.phrase, ...p.terms] : p.terms;
}
/* Snippet around the FIRST match position, with matching substrings wrapped in
   <mark>. ~130-char window with a leading "…" if clipped. */
function buildResultSnippetHTML(text, query) {
  if (!query) return escapeHtml(text);
  const terms = searchHighlightTerms(query);
  const ranges = foldedRanges(text, terms.length ? terms : searchFold(query), 8);
  if (!ranges.length) return escapeHtml(text);
  const [hit, hitEnd] = ranges[0];
  const before = 50, after = 80;
  let start = Math.max(0, hit - before);
  let end = Math.min(text.length, hitEnd + after);
  // Round start to word boundary if we trimmed
  if (start > 0) {
    const wb = text.lastIndexOf(' ', start + 12);
    if (wb > start) start = wb + 1;
  }
  // Never start or end the window inside an emoji (L-23).
  start = graphemeFloor(text, start);
  end = graphemeCeil(text, end);
  let html = start > 0 ? '…' : '';
  let cur = start;
  for (const [rs, re] of ranges) {
    if (re <= start) continue;
    if (rs >= end) break;
    const a = Math.max(cur, rs), b = Math.min(end, re);
    if (a > cur) html += escapeHtml(text.slice(cur, a));
    if (b > a) html += '<mark>' + escapeHtml(text.slice(a, b)) + '</mark>';
    cur = Math.max(cur, b);
  }
  if (cur < end) html += escapeHtml(text.slice(cur, end));
  if (end < text.length) html += '…';
  return html;
}

/* Initial render: clear the list, drop in first SP_PAGE results. Called on
   every fresh search or sort change. Subsequent batches come via
   appendSearchPanelResults() driven by scroll. */
function renderSearchPanel(query) {
  const list = $('sp-list');
  const countEl = $('sp-count');
  const empty = $('sp-empty');
  if (!list) return;
  list.innerHTML = '';
  state.searchPanelRendered = 0;

  $('sp-ai').hidden = true;
  if (!query) {
    countEl.textContent = '—';
    empty.hidden = false;
    empty.querySelector('span').textContent = t('search.panelEmpty');
    return;
  }
  buildSearchPanelView();
  const total = state.searchPanelMatchesView.length;

  const oldSuggest = empty.querySelector('.sp-suggest');
  if (oldSuggest) oldSuggest.remove();
  if (total === 0) {
    countEl.textContent = t(total === 1 ? 'search.resultsCount' : 'search.resultsCountMany', { n: 0 });
    empty.hidden = false;
    empty.querySelector('span').textContent = t('search.panelNoResults');
    const sug = searchSuggestions(query);
    if (sug.length) {
      const box = document.createElement('div');
      box.className = 'sp-suggest';
      box.append(t('search.didYouMean') + ' ');
      for (const { w, n } of sug) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sp-suggest-btn';
        b.textContent = `${w} · ${n.toLocaleString()}`;
        b.addEventListener('click', () => { $('search-input').value = w; doSearch(w); });
        box.appendChild(b);
      }
      empty.appendChild(box);
    }
    return;
  }
  empty.hidden = true;
  $('sp-ai').hidden = false;
  countEl.textContent = t(total === 1 ? 'search.resultsCount' : 'search.resultsCountMany', { n: total.toLocaleString() });
  appendSearchPanelResults(query);
}

function appendSearchPanelResults(query) {
  const list = $('sp-list');
  if (!list) return;
  const view = state.searchPanelMatchesView;
  const from = state.searchPanelRendered;
  const to = Math.min(view.length, from + SP_PAGE);
  if (from >= view.length) return;
  let html = '';
  for (let i = from; i < to; i++) html += buildResultCard(view[i], query);
  // Trailing "load more" sentinel — IntersectionObserver hooks here to
  // append the next batch transparently when it scrolls into view.
  const sentinelExisting = list.querySelector('.sp-loadmore');
  if (sentinelExisting) sentinelExisting.remove();
  list.insertAdjacentHTML('beforeend', html);
  state.searchPanelRendered = to;
  if (to < view.length) {
    list.insertAdjacentHTML('beforeend', `<div class="sp-loadmore">${escapeHtml(t('search.loadMore'))}</div>`);
    // Observe the new sentinel for the next batch.
    const sentinel = list.querySelector('.sp-loadmore');
    if (sentinel && state._spObserver) state._spObserver.observe(sentinel);
  }
}

/* Reflect "which match is currently selected" by toggling data-current
   on the DOM rows. Cheap — runs on every prev/next nav. */
function updateSearchPanelCurrent() {
  const list = $('sp-list');
  if (!list) return;
  const curIdx = state.matches[state.currentMatch];
  list.querySelectorAll('.sp-result').forEach(el => {
    el.dataset.current = (parseInt(el.dataset.matchIdx, 10) === curIdx) ? 'true' : 'false';
  });
  // Scroll the current row into view so the panel tracks navigation.
  if (curIdx !== undefined) {
    const cur = list.querySelector(`.sp-result[data-match-idx="${curIdx}"]`);
    if (cur) cur.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

/* Wire scroll-driven lazy loading once. Re-used across searches. */
function ensureSearchPanelObserver() {
  if (state._spObserver) return;
  const list = $('sp-list');
  if (!list) return;
  state._spObserver = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (e.isIntersecting) {
        const q = ($('search-input').value || '').trim();
        if (q) appendSearchPanelResults(q);
      }
    }
  }, { root: list, rootMargin: '200px 0px' });
}

/* ---------- Autocomplete suggestion chips ---------- */
function refreshSuggestions(query) {
  const box = $('sp-suggestions');
  if (!box) return;
  // Hide entirely when the input is empty, too short, or a multi-word /
  // operator query (from:, has:, "phrase", etc.) where single-word
  // autocomplete doesn't apply.
  if (!query || query.length < 2 || /\s|[:"]/.test(query)) {
    box.classList.remove('visible'); box.innerHTML = ''; return;
  }
  const sug = getSuggestions(query, 8);
  if (!sug.length) {
    // If the typed word itself is already in the chat (e.g. "coffee"), there
    // are simply no longer completions — hide cleanly instead of floating a
    // contradictory "No matching words." box over the chat and results.
    if (state.wordFreq && state.wordFreq.has(searchFold(query))) {
      box.classList.remove('visible'); box.innerHTML = ''; return;
    }
    box.innerHTML = `<span class="sp-suggestion-empty">${escapeHtml(t('search.suggestionsEmpty'))}</span>`;
    box.classList.add('visible');
    return;
  }
  box.innerHTML = sug.map(w =>
    `<button type="button" class="sp-suggestion" data-word="${escapeHtml(w)}">${escapeHtml(w)}</button>`
  ).join('');
  box.classList.add('visible');
}
function hideSuggestions() {
  const box = $('sp-suggestions');
  if (!box) return;
  box.classList.remove('visible');
}

/* ---------- Image bundling ---------- */
/* A bundle is 3+ consecutive image-only (no caption, not a sticker) messages
   from the same sender on the same date. Rendered as a single album bubble
   with up to 4 thumbnail tiles and a "+N" overlay if there are more. */

function isBundleable(m) {
  if (!m || !m.attachment) return false;
  if (m.text && m.text.trim()) return false; // has a caption
  if (m.isSystem) return false;
  if (/STICKER/i.test(m.attachment)) return false;
  return isImageExt(m.attachment);
}

function computeBundles() {
  state.bundles = [];
  state.bundleByMsgIdx = new Int32Array(state.messages.length).fill(-1);
  let i = 0;
  while (i < state.messages.length) {
    const m = state.messages[i];
    if (isBundleable(m) && !m.hiddenCopy) {
      // A hidden second copy inside a run neither breaks the album nor
      // counts in it: `members` lists the photos the album shows.
      let end = i;
      const members = [i];
      while (end + 1 < state.messages.length) {
        const next = state.messages[end + 1];
        if (!isBundleable(next)) break;
        if (next.sender !== m.sender) break;
        if (next.date !== m.date) break;
        end++;
        if (!next.hiddenCopy) members.push(end);
      }
      while (end > i && state.messages[end].hiddenCopy) end--;   // the album ends on a photo it shows
      const count = members.length;
      if (count >= 3 && isAlbumSplit(i)) { i = end + 1; continue; }   // the user split it
      if (count >= 3) {
        const bundleIdx = state.bundles.length;
        state.bundles.push({ firstIdx: i, lastIdx: end, count, members });
        for (let j = i; j <= end; j++) {
          state.bundleByMsgIdx[j] = bundleIdx;
        }
        i = end + 1;
        continue;
      }
    }
    i++;
  }
}

/* Given any message index, return the index that will actually be rendered
   visibly. For bundle members (non-first), that's the bundle's first index. */
function getDisplayableIdx(idx) {
  // A hidden second copy shows nothing: the nearest shown message before it.
  const hiddenAt = i => state.messages[i] && state.messages[i].hiddenCopy && !(state.bundleByMsgIdx && state.bundleByMsgIdx[i] >= 0);
  const from = idx;
  while (idx > 0 && hiddenAt(idx)) idx--;
  if (hiddenAt(idx)) { idx = from; while (idx < state.messages.length - 1 && hiddenAt(idx)) idx++; }   // hidden from the very first message: the next one shown
  if (state.bundleByMsgIdx && state.bundleByMsgIdx[idx] !== undefined && state.bundleByMsgIdx[idx] !== -1) {
    return state.bundles[state.bundleByMsgIdx[idx]].firstIdx;
  }
  return idx;
}

/* parseDateMs is called during indexing AND every time the timeline slider
   tooltip refreshes. Like formatDate, it operates on a tiny set of unique
   inputs (one per chat date), so memoizing eliminates redundant Date
   construction + integer parsing on hot paths. */
const _parseDateMsCache = new Map();
function parseDateMs(d) {
  const cached = _parseDateMsCache.get(d);
  if (cached !== undefined) return cached;
  // "14/02/25", "02/14/2025" (order inferred per file), "2026/1/29".
  const p = dateParts(d);
  if (!p) { _parseDateMsCache.set(d, 0); return 0; }
  const ms = new Date(p[0], p[1], p[2]).getTime();
  _parseDateMsCache.set(d, ms);
  return ms;
}

