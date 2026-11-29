/* ============================================================
   CHAT "BACK TO ..." PILL

   Floats above the chat (and above the jump-to-bottom button) when the
   user has navigated into a message from an overlay we want to give a
   one-click return path to. Currently driven by the Memories pages.

   The pill is intentionally a single shared element rather than one per
   source overlay — only one source is "active" at a time, and the label
   reflects which.

   Lifecycle:
     - Shown by showChatBackPill('memories') (called when a Memories page
       sends the reader into the chat — memGoTo), and by
       showChatBackPill('search') when a phone reader taps a search result.
     - Hidden when the user clicks it (returning to source), dismisses it,
       opens the source overlay manually, or resets the chat. */
let _backPillContext = null;
let _backPillReturnIdx = -1;

/* In-chat navigation history ring buffer (cap 32, O(1) per push/step).
   Records significant jumps (|from - to| >= 15) from search, quotes,
   bookmarks, river, or Memories so Alt+Left / Alt+Right step back and
   forward through reading positions without touching browser history. */
const _NAV_HIST_MAX = 32;
const _navHist = { stack: [], pos: -1 };
function resetNavHistory() {
  _navHist.stack.length = 0;
  _navHist.pos = -1;
}
function navHistoryPush(fromIdx, toIdx) {
  if (typeof fromIdx !== 'number' || typeof toIdx !== 'number') return;
  if (Math.abs(fromIdx - toIdx) < 15) return;
  if (_navHist.pos < _navHist.stack.length - 1) {
    _navHist.stack.length = _navHist.pos + 1;
  }
  if (!_navHist.stack.length || Math.abs(_navHist.stack[_navHist.pos] - fromIdx) >= 15) {
    _navHist.stack.push(fromIdx);
  }
  _navHist.stack.push(toIdx);
  while (_navHist.stack.length > _NAV_HIST_MAX) _navHist.stack.shift();
  _navHist.pos = _navHist.stack.length - 1;
}
function navHistoryBack() {
  if (_navHist.pos <= 0 || !state.messages.length) return false;
  _navHist.pos--;
  const idx = _navHist.stack[_navHist.pos];
  if (idx >= 0 && idx < state.messages.length) {
    navigateTo(idx, { block: 'center', flashMs: 700, fromHistory: true });
    return true;
  }
  return false;
}
function navHistoryForward() {
  if (_navHist.pos < 0 || _navHist.pos >= _navHist.stack.length - 1 || !state.messages.length) return false;
  _navHist.pos++;
  const idx = _navHist.stack[_navHist.pos];
  if (idx >= 0 && idx < state.messages.length) {
    navigateTo(idx, { block: 'center', flashMs: 700, fromHistory: true });
    return true;
  }
  return false;
}

function showChatBackPill(context, opts) {
  const pill = $('chat-back-pill');
  if (!pill) return;
  _backPillContext = context;
  _backPillReturnIdx = (opts && typeof opts.returnIdx === 'number') ? opts.returnIdx : -1;
  const label = pill.querySelector('.cbp-label');
  if (context === 'memories') {
    label.textContent = t('rewindBackPill');
  } else if (context === 'search') {
    label.textContent = t('pill.backToResults');
  } else if (context === 'reply') {
    label.textContent = t('pill.backToReply');
  } else {
    label.textContent = t('pill.back');
  }
  pill.hidden = false;
  // "Undo" floats above it (33-river-day.js: the bottom stack).
  document.documentElement.style.setProperty('--pill-h', (pill.offsetHeight + 8) + 'px');
}

function hideChatBackPill() {
  _backPillContext = null;
  _backPillReturnIdx = -1;
  const pill = $('chat-back-pill');
  if (pill) pill.hidden = true;
  document.documentElement.style.setProperty('--pill-h', '0px');
}

(function wireChatBackPill() {
  const pill = $('chat-back-pill');
  if (!pill || pill._wired) return;
  pill._wired = true;
  pill.addEventListener('click', e => {
    // The ✕ inside the pill is its own dismiss target — don't treat its
    // click as a "go back" click. (It's not a <button> because nesting
    // buttons is invalid; we use role/aria on a span instead.)
    if (e.target.closest('.cbp-dismiss')) {
      e.stopPropagation();
      hideChatBackPill();
      return;
    }
    const ctx = _backPillContext;
    const retIdx = _backPillReturnIdx;
    hideChatBackPill();
    if (ctx === 'memories') {
      openAnalytics();
    } else if (ctx === 'search') {
      openSearchPanel();
      const card = document.querySelector(`#sp-list .sp-result[data-match-idx="${_spReturnTo}"]`);
      if (card) card.scrollIntoView({ block: 'center' });
    } else if (ctx === 'reply' && retIdx >= 0 && retIdx < state.messages.length) {
      navigateTo(retIdx, { block: 'center', flashMs: 700, fromHistory: true });
    }
  });
})();

/* ---------- Utilities ---------- */
function extOf(filename) { return (filename.split('.').pop() || '').toLowerCase(); }
function isImageExt(f) { return ['jpg','jpeg','png','gif','webp','heic','bmp'].includes(extOf(f)); }
function isVideoExt(f) { return ['mp4','mov','3gp','webm','m4v','avi','mkv'].includes(extOf(f)); }
function isAudioExt(f) { return ['opus','mp3','m4a','aac','amr','wav','ogg','flac'].includes(extOf(f)); }

function escapeHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

/* URL detector for linkifying message text. Matches http://, https://, and
   bare www. URLs. Trailing punctuation (. , ; : ! ? ) ] }) is excluded from
   the match so things like "see https://x.com." link only the URL itself. */
const URL_DETECT_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/g;

/* Populate `el` with `text`, turning any URLs into clickable <a> tags.
   Safe: uses createTextNode for non-URL slices and explicit href construction
   for URL slices, so user text can never inject HTML. Use this anywhere we
   would otherwise do `el.textContent = text` for a message body. */
/* ---- Cutting text without breaking characters (L-23) ----
   JS strings count UTF-16 units: 🐷 is 2, 👨‍👩‍👧 is 8, 🇸🇬 is 4. A plain
   .slice(0, n) can stop inside one and leave half of it, which browsers
   draw as an empty box. graphemeCut walks user-perceived characters
   (Intl.Segmenter) and stops at the last whole one that fits: O(n) for a
   cut at n, independent of the text length. Without Segmenter it at least
   never splits a surrogate pair or ends on a joiner. */
const _graphemeSeg = (typeof Intl !== 'undefined' && Intl.Segmenter) ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/* Let the browser breathe during long work (parsing, indexes, Our words).
   A nested setTimeout(0) waits at least 4 ms each time (the HTML spec clamps
   nested timers), and those waits were ~200 ms of a 123k-message load and of
   "Our words" (CPU profile, 2026-11-27). scheduler.yield() — or, where the
   browser lacks it, a MessageChannel message — gives input and painting
   their turn without the 4 ms. O(1) per call. */
const _yieldQueue = [];
let _yieldPort = null;
function yieldToUI() {
  if (window.scheduler && typeof scheduler.yield === 'function') return scheduler.yield();
  if (!_yieldPort) {
    if (typeof MessageChannel !== 'function') return new Promise(r => setTimeout(r, 0));
    const ch = new MessageChannel();
    ch.port1.onmessage = () => { const r = _yieldQueue.shift(); if (r) r(); };
    _yieldPort = ch.port2;
  }
  return new Promise(r => { _yieldQueue.push(r); _yieldPort.postMessage(0); });
}

function graphemeCut(s, max) {
  s = String(s || '');
  if (s.length <= max) return s;
  if (max <= 0) return '';
  if (_graphemeSeg) {
    let end = 0;
    for (const { index, segment } of _graphemeSeg.segment(s)) {
      if (index + segment.length > max) break;
      end = index + segment.length;
    }
    return s.slice(0, end);
  }
  let end = max;
  const c = s.charCodeAt(end - 1);
  if (c >= 0xD800 && c <= 0xDBFF) end--;
  while (end > 0 && /[\u200D\uFE0F]/.test(s[end - 1])) end--;
  return s.slice(0, end);
}
/* Shorten for display: whole characters + "…" when anything was cut. */
/* The first whole character of a name, for an avatar letter: never half of
   an emoji or of a rare Han character like 𠮷 (charAt(0) cut them — the
   torture test found a lone surrogate in avatars); WhatsApp's direction marks
   around phone numbers are skipped. O(1) graphemes. */
/* Every row's avatar asks for its sender's letter, and a chat has a handful
   of names: remembered per name (two regexes and a grapheme segmenter were
   ~4 % of a far jump at 123k — profile 2026-11-27). The Map holds one entry
   per distinct name. */
const _initialCache = new Map();
function initialOf(name) {
  const key = String(name || '');
  let v = _initialCache.get(key);
  if (v !== undefined) return v;
  // "~ Name" (not in the exporter's contacts) and "@username" show the name's letter.
  const s = key.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').replace(/^[~@\s\u202f]+/, '').trim();
  if (!s) v = '?';
  else v = (_graphemeSeg ? _graphemeSeg.segment(s)[Symbol.iterator]().next().value.segment : String.fromCodePoint(s.codePointAt(0))).toUpperCase();
  if (_initialCache.size > 5000) _initialCache.clear();     // a bound, never reached by a real chat
  _initialCache.set(key, v);
  return v;
}
function truncateText(s, max) {
  s = String(s || '');
  return s.length > max ? graphemeCut(s, max) + '…' : s;
}
/* Snap a UTF-16 index to the start of the character that contains it. */
function graphemeFloor(s, i) {
  if (i <= 0 || i >= s.length) return Math.max(0, Math.min(i, s.length));
  if (_graphemeSeg) return _graphemeSeg.segment(s).containing(i).index;
  const c = s.charCodeAt(i);
  return (c >= 0xDC00 && c <= 0xDFFF) ? i - 1 : i;
}
/* Snap a UTF-16 index to the end of the character that contains i - 1. */
function graphemeCeil(s, i) {
  if (i <= 0 || i >= s.length) return Math.max(0, Math.min(i, s.length));
  const f = graphemeFloor(s, i);
  if (f === i) return i;
  if (_graphemeSeg) { const g = _graphemeSeg.segment(s).containing(i); return g.index + g.segment.length; }
  return i + 1;
}

/* WhatsApp text formatting: *bold*, _italic_, ~strikethrough~, ```mono```,
   and (2024) `inline code`. A marker opens after a start / space /
   punctuation and before a non-space, and closes after a non-space before
   an end / space / punctuation, on the same line (```mono``` may span
   lines) — so snake_case, 2*3*4 and lone stars stay as typed. Nesting
   (*bold _it_*) is recursive. Built from text nodes only: user text never
   becomes HTML. O(length) per segment. */
const _WA_FMT_RE = /```([\s\S]+?)```|(^|[^\p{L}\p{N}`])`([^`\n]+)`(?=$|[^\p{L}\p{N}`])|(^|[^\p{L}\p{N}*_~`])([*_~])(?!\s)(?!\5)([^\n]*?[^\s])\5(?=$|[^\p{L}\p{N}*_~`])/gu;
const _WA_FMT_MAX = 4000;   // an unclosed marker scans to the end of its line (O(n²) worst case): very long texts stay plain
const _WA_FMT_TAG = { '*': 'strong', _: 'em', '~': 's' };
function appendWaFormatted(parent, text, depth = 0) {
  if (!text) return;
  if (text.length > _WA_FMT_MAX || !/[*_~`]/.test(text)) { appendWithMentions(parent, text); return; }
  const re = new RegExp(_WA_FMT_RE.source, 'gu');
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m[1] !== undefined) {
      if (m.index > last) appendWithMentions(parent, text.slice(last, m.index));
      const code = document.createElement('code');
      code.className = 'wa-mono';
      code.textContent = m[1];
      parent.appendChild(code);
    } else if (m[3] !== undefined) {
      const open = m.index + m[2].length;
      if (open > last) appendWithMentions(parent, text.slice(last, open));
      const code = document.createElement('code');
      code.className = 'wa-code';
      code.textContent = m[3];
      parent.appendChild(code);
    } else {
      const open = m.index + m[4].length;
      if (open > last) appendWithMentions(parent, text.slice(last, open));
      const el = document.createElement(_WA_FMT_TAG[m[5]]);
      if (depth < 3) appendWaFormatted(el, m[6], depth + 1); else el.textContent = m[6];
      parent.appendChild(el);
    }
    last = re.lastIndex;
  }
  if (last < text.length) appendWithMentions(parent, text.slice(last));
}

/* ---- @mentions (2026-11-24) ----
   In WhatsApp "@Name" is a link to that person, not text. Exports write it
   three ways: iPhone wraps the name in invisible direction isolates
   (@⁨Name⁩, U+2068 … U+2069), Android may write the number's digits
   (@6591234567), and a plain "@Name". An isolated name is always a
   mention; digits match a participant whose name is that number; a plain
   name must be a participant's name (the longest wins, and it must end at a
   word boundary: "@Bob" is not "@Bo"). The mention shows the reader's own
   name for that person (WhatsApp shows the contact's name) and opens them.
   The participants' names are indexed once per chat (sorted longest
   first): O(P) per "@", and nothing at all for text without one. */
let _mentionIdx = null;
function _mentionIndex() {
  if (_mentionIdx && _mentionIdx.gen === state.loadGen && _mentionIdx.n === (state.senders || []).length) return _mentionIdx;
  const names = [], digits = new Map(), bare = s => String(s).replace(/^[~\s ]+/, '');
  for (const s of state.senders || []) {
    for (const v of new Set([s, bare(s), getResolvedDisplayName(s)])) if (v && v.length >= 2) names.push([v.toLowerCase(), s]);
    if (/^[+\d\s()\-.‎‪-‮]+$/.test(s)) { const d = s.replace(/\D/g, ''); if (d.length >= 6) digits.set(d, s); }
  }
  names.sort((a, b) => b[0].length - a[0].length);
  return (_mentionIdx = { gen: state.loadGen, n: (state.senders || []).length, names, digits });
}
const _MENTION_BOUNDARY = /[\p{L}\p{N}_]/u;
function _findMention(text, at) {
  const ix = _mentionIndex(), rest = text.slice(at + 1, at + 1 + 120);
  if (rest[0] === '⁨') {                                 // @⁨Name⁩ (iPhone)
    const end = rest.indexOf('⁩');
    if (end > 1 && end <= 100 && !rest.slice(1, end).includes('\n')) {
      const name = rest.slice(1, end), key = name.replace(/^[~\s ]+/, '').toLowerCase();
      const hit = ix.names.find(([n]) => n === name.toLowerCase() || n === key);
      const d = name.replace(/\D/g, '');
      const sender = hit ? hit[1] : (d.length >= 6 && /^[+\d\s()\-.]+$/.test(name) ? _senderByDigits(ix, d) : null);
      return { len: end + 2, sender, shown: name.replace(/^[~\s ]+/, '') };
    }
  }
  const num = /^\+?\d[\d \-]{4,}\d/.exec(rest);                 // @6591234567 (Android)
  if (num) {
    const sender = _senderByDigits(ix, num[0].replace(/\D/g, ''));
    if (sender) return { len: num[0].length + 1, sender, shown: num[0] };
  }
  const low = rest.toLowerCase();
  for (const [n, sender] of ix.names) {
    if (low.startsWith(n) && !_MENTION_BOUNDARY.test(rest.charAt(n.length))) return { len: n.length + 1, sender, shown: rest.slice(0, n.length) };
  }
  return null;
}
function _senderByDigits(ix, d) {
  if (ix.digits.has(d)) return ix.digits.get(d);
  for (const [k, s] of ix.digits) if (k.length >= 8 && d.length >= 8 && (k.endsWith(d.slice(-8)) && d.endsWith(k.slice(-8)))) return s;
  return null;
}
function appendWithMentions(parent, text) {
  if (!text) return;
  if (!text.includes('@') || !state.messages || !state.messages.length) { parent.appendChild(document.createTextNode(text)); return; }
  let last = 0;
  for (let at = text.indexOf('@'); at >= 0; at = text.indexOf('@', at + 1)) {
    if (at > 0 && /[\p{L}\p{N}_.@]/u.test(text[at - 1])) continue;    // part of an e-mail address, not a mention
    const m = _findMention(text, at);
    if (!m) continue;
    if (at > last) parent.appendChild(document.createTextNode(text.slice(last, at)));
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'wa-mention';
    if (m.sender) b.dataset.sender = m.sender;
    b.textContent = '@' + (m.sender ? (getResolvedDisplayName(m.sender) || m.sender).replace(/^[~\s ]+/, '') : m.shown);
    b.title = text.slice(at, at + m.len).replace(/[⁨⁩]/g, '');
    parent.appendChild(b);
    last = at + m.len;
    at = last - 1;
  }
  if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
}
/* A mention opens its person: Contact info, filtered to them in a group. */
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('.wa-mention');
  if (!b || !state.messages.length) return;
  e.stopPropagation();
  openProfileModal();
  const who = b.dataset.sender, box = $('pm-participants-search');
  if (who && box && isGroupChat()) {
    box.value = getResolvedDisplayName(who) || who;
    box.dispatchEvent(new Event('input'));
  }
}, true);

function _renderInline(el, text) {
  URL_DETECT_RE.lastIndex = 0;
  let last = 0;
  let m;
  while ((m = URL_DETECT_RE.exec(text)) !== null) {
    let url = m[0];
    let start = m.index;
    // Strip trailing punctuation that's almost certainly NOT part of the URL.
    // We move those chars back into the surrounding text node.
    const trailMatch = url.match(/[.,;:!?)\]}>'"`]+$/);
    if (trailMatch) {
      url = url.slice(0, url.length - trailMatch[0].length);
      URL_DETECT_RE.lastIndex -= trailMatch[0].length;
    }
    if (!url) continue;
    if (start > last) {
      appendWaFormatted(el, text.slice(last, start));
    }
    const a = document.createElement('a');
    a.href = /^https?:\/\//i.test(url) ? url : 'https://' + url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = url;
    el.appendChild(a);
    last = start + url.length;
  }
  if (last < text.length) {
    appendWaFormatted(el, text.slice(last));
  }
}

/* A message's text, as WhatsApp draws it: links, formatting, mentions, and
   (2024) whole lines that start with "* " or "- " (a bullet list), "1. "
   (a numbered list) or "> " (a quote). Consecutive lines of one kind make
   one block; other lines stay text with their line breaks. O(length). */
const _WA_BLOCK_LINE = /^(?:([*-]) (?=\S)|(\d{1,3})\. (?=\S)|> ?)/;
function renderRichText(el, text) {
  el.textContent = '';
  if (!text) return;
  if (!/(^|\n)(?:[*-] \S|\d{1,3}\. \S|>)/.test(text)) { _renderInline(el, text); markMissingGlyphs(el); return; }
  const lines = text.split('\n');
  let i = 0, para = [];
  const flush = () => {
    if (!para.length) return;
    const span = document.createElement('span');
    _renderInline(span, para.join('\n'));
    while (span.firstChild) el.appendChild(span.firstChild);
    para = [];
  };
  while (i < lines.length) {
    const m = _WA_BLOCK_LINE.exec(lines[i]);
    if (!m) { para.push(lines[i]); i++; continue; }
    flush();
    const kind = m[1] ? 'ul' : m[2] ? 'ol' : 'q';
    const box = document.createElement(kind === 'q' ? 'blockquote' : kind);
    box.className = kind === 'q' ? 'wa-quote' : 'wa-list';
    if (kind === 'ol' && +m[2] > 1) box.start = +m[2];
    const quoted = [];
    while (i < lines.length) {
      const k = _WA_BLOCK_LINE.exec(lines[i]);
      if (!k || (k[1] ? 'ul' : k[2] ? 'ol' : 'q') !== kind) break;
      const body = lines[i].slice(k[0].length);
      if (kind === 'q') quoted.push(body);
      else { const li = document.createElement('li'); _renderInline(li, body); box.appendChild(li); }
      i++;
    }
    if (kind === 'q') _renderInline(box, quoted.join('\n'));
    el.appendChild(box);
  }
  flush();
  markMissingGlyphs(el);
}

/* ---- Characters this device has no font for (ROADMAP Phase 6 step 3) ----
   A rare Chinese character (CJK Extension A–I) or another uncommon letter
   can be in the chat while no font on this device can draw it: the browser
   then shows an empty box, which reads as if the message were broken. Such
   a character is drawn instead as a small dashed chip with its code
   ("U+2A6D6"); the character itself stays in the text, so copying the
   message keeps it, and a tap says what happened.

   How "no font" is known: the device's box (.notdef) is drawn once on a
   canvas for two codes no font has (U+2FFFD, U+3FFFD). If both draw the
   same pixels, every missing character looks like that; a character that
   draws exactly those pixels at the same width has no font. If the two
   differ (Firefox's hex boxes, Apple's Last Resort), the device already
   shows something telling, and nothing is marked.
   Cost: one regex test per message (O(length)); each distinct character is
   drawn once per font (Map cache), ≈ 0.1 ms. Emoji are left alone — the
   built-in Noto draws them (Safari: Apple's). */
const _GLYPH_CAND_RE = /[\u2E80-\u2FDF\u31C0-\u31EF\u3400-\u4DBF\u{10000}-\u{DFFFF}][\uFE00-\uFE0F\u{E0100}-\u{E01EF}]?/gu;
const _GLYPH_SKIP_RE = /\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}/u;
const _glyphCache = new Map();
let _glyphProbe = null;
function _glyphSig(ch) {
  const x = _glyphProbe.ctx;
  x.clearRect(0, 0, 48, 48);
  x.fillText(ch, 4, 4);
  const d = x.getImageData(0, 0, 48, 48).data;
  let h = 0, n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i]) { n++; h = (Math.imul(h, 31) + i * d[i]) | 0; }
  return Math.round(x.measureText(ch).width * 8) + ':' + n + ':' + h;
}
function _glyphFont() { return (document.body && getComputedStyle(document.body).fontFamily) || 'sans-serif'; }
function glyphMissing(ch, font = _glyphFont()) {
  if (!_glyphProbe || _glyphProbe.font !== font) {
    let ctx = null;
    try { ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); } catch (_) { /* no canvas */ }
    _glyphProbe = { font, ctx, box: null };
    _glyphCache.clear();
    if (ctx) {
      ctx.canvas.width = ctx.canvas.height = 48;
      ctx.font = '32px ' + font; ctx.textBaseline = 'top'; ctx.fillStyle = '#000';
      const a = _glyphSig('\u{2FFFD}'), b = _glyphSig('\u{3FFFD}');
      _glyphProbe.box = a === b ? a : null;              // null: boxes differ, they already say something
    }
  }
  if (!_glyphProbe.box) return false;
  let r = _glyphCache.get(ch);
  if (r === undefined) { r = _glyphSig(ch) === _glyphProbe.box; _glyphCache.set(ch, r); }
  return r;
}
function markMissingGlyphs(el) {
  if (!el || !_GLYPH_CAND_RE.test(el.textContent)) { _GLYPH_CAND_RE.lastIndex = 0; return 0; }
  _GLYPH_CAND_RE.lastIndex = 0;
  const font = _glyphFont();                         // once per message, not per character
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  let marked = 0;
  for (const node of nodes) {
    const text = node.nodeValue;
    let last = 0, frag = null, m;
    _GLYPH_CAND_RE.lastIndex = 0;
    while ((m = _GLYPH_CAND_RE.exec(text))) {
      const base = String.fromCodePoint(m[0].codePointAt(0));
      if (_GLYPH_SKIP_RE.test(base) || !glyphMissing(base, font)) continue;
      frag = frag || document.createDocumentFragment();
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      const code = 'U+' + base.codePointAt(0).toString(16).toUpperCase();
      const chip = document.createElement('span');
      chip.className = 'glyph-missing';
      chip.dataset.cp = code;
      chip.title = t('glyph.missingTitle', { code });
      const inner = document.createElement('span');
      inner.className = 'gm-ch';
      inner.textContent = m[0];
      chip.appendChild(inner);
      frag.appendChild(chip);
      last = m.index + m[0].length;
      marked++;
    }
    if (!frag) continue;
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.replaceWith(frag);
  }
  return marked;
}
document.addEventListener('click', e => {
  const chip = e.target.closest && e.target.closest('.glyph-missing');
  if (!chip) return;
  if (window.getSelection && String(window.getSelection()).length) return;   // selecting text, not asking
  showCorrToast(t('glyph.missingNote', { code: chip.dataset.cp }));
});

/* formatDate is called once per rendered message (and per date divider).
   A 100k-message chat with ~365 unique dates would otherwise re-parse the
   same string up to 274× each. A Map cache makes subsequent calls O(1)
   and the working set stays bounded by the chat's date span (years).
   Cache is per-tab; cleared whenever a new chat resets state. */
const _formatDateCache = new Map();
function formatDate(d) {
  if (!d) return '';
  const key = CURRENT_LANG + '|' + d;   // in the reader's language (L-43: always English months)
  const cached = _formatDateCache.get(key);
  if (cached !== undefined) return cached;
  const p = dateParts(d);
  if (!p || p[1] < 0 || p[1] > 11) {
    _formatDateCache.set(key, d);
    return d;
  }
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const out = CURRENT_LANG === 'zh' ? `${p[0]}年${p[1] + 1}月${p[2]}日` : `${months[p[1]]} ${p[2]}, ${p[0]}`;
  _formatDateCache.set(key, out);
  return out;
}

/* Time as WhatsApp shows it: hours and minutes, no seconds ("19:02",
   "6:16 pm", "下午3:23") — iOS exports carry seconds (L-24). */
function formatTime(t) {
  if (!t) return '';
  return t.trim().toLowerCase().replace(/\s+/g, ' ').replace(/^(\D*\d{1,2}:\d{2}):\d{2}/, '$1');
}


