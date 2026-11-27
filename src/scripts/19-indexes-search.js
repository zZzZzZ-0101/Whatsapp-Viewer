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
  // keepRows: corrections rebuild the indices while the window is on screen;
  // the rows are replaced afterwards by one atomic re-render (single mutator).
  if (!opts.keepRows) state.messageEls = new Array(total).fill(null);
  galleryState.items = [];
  const CHUNK = 20000;
  for (let i = 0; i < total; i++) {
    const m = state.messages[i];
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
  return low.normalize('NFD').replace(_SEARCH_ACCENTS, '').normalize('NFC').replace(_SEARCH_LETTER_RE, c => _SEARCH_LETTERS[c]);
}
function searchFold(s) {
  const low = String(s || '').toLowerCase().replace(_SEARCH_MARKS, '').replace(/ς/g, 'σ');
  return /[^\x00-\x7f]/.test(low) ? _foldAccents(low) : low;
}
/* → [[start, end), …] in the ORIGINAL text, whole characters, at most `max`. */
function foldedRanges(text, q, max = Infinity) {
  text = String(text || '');
  if (!q) return [];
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
  const out = [];
  let from = 0, at;
  while (out.length < max && (at = fs.indexOf(q, from)) !== -1) {
    out.push([graphemeFloor(text, starts[at]), graphemeCeil(text, ends[at + q.length - 1])]);
    from = at + q.length;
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
function scheduleSearchIndex() {
  const gen = dataGen();
  const run = () => buildSearchIndex(gen).then(idx => {
    if (idx && gen === dataGen()) state.trigramIndex = idx;
  }).catch(e => console.warn('[search index] failed:', e));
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
      const lower = text.toLowerCase();
      LATIN_RE.lastIndex = 0;
      let lm;
      while ((lm = LATIN_RE.exec(lower)) !== null) {
        const w = lm[0];
        freq.set(w, (freq.get(w) || 0) + 1);
      }
      CJK_RE.lastIndex = 0;
      let cm;
      while ((cm = CJK_RE.exec(text)) !== null) {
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
  // Already built? Skip.
  if (state.wordList) return;
  const start = () => { buildWordIndex().catch(e => console.warn('wordIndex failed:', e)); };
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
  const p = prefix.toLowerCase();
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

  const sort = state.searchPanelSort || 'oldest';
  if (sort === 'newest') arr.reverse();
  else if (sort === 'longest') {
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

/* Snippet around the FIRST match position, with the matched substring
   wrapped in <mark>. ~80-char window with a leading "…" if we clipped. */
function buildResultSnippetHTML(text, query) {
  if (!query) return escapeHtml(text);
  const r = foldedRanges(text, searchFold(query), 1)[0];
  if (!r) return escapeHtml(text);
  const [hit, hitEnd] = r;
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
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  const head = text.slice(start, hit);
  const match = text.slice(hit, hitEnd);
  const tail = text.slice(hitEnd, end);
  return prefix + escapeHtml(head) + '<mark>' + escapeHtml(match) + '</mark>' + escapeHtml(tail) + suffix;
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
  // Hide entirely when the input is empty or too short for useful suggestions.
  if (!query || query.length < 2) { box.classList.remove('visible'); box.innerHTML = ''; return; }
  const sug = getSuggestions(query, 8);
  if (!sug.length) {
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

