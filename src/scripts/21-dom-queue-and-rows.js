/* ============================================================
   UNIFIED DOM-OPERATION QUEUE

   Every viewport-changing op that mutates the chat DOM — timeline-slider
   scrub renders, "jump to message" navigations (search match prev/next,
   search panel click, rewind card, bookmark, date picker, reply-quote
   tap, "locate in chat" from the lightbox) — runs through this single
   serialized queue.

   This used to be two queues: `navQueue` for navigations and `scrubChain`
   for slider scrubs. They were independent, which meant a still-running
   navigation's `renderWindowAround` (DOM wipe + multi-frame chunk render)
   could interleave with a fresh scrub's `renderWindowAround`. Both wiped
   `state.chatArea.innerHTML`, both reassigned `renderStartIdx`/`Idx`, and
   the asynchronous chunk loops raced. The user-visible failure mode was:
   click a search result deep in history, then drag the slider back to
   the right — chat goes blank, slider can't return to the newest message.
   That's the bug this queue fixes at the root.

   Each enqueued op gets a generation token. If a newer op is queued
   before an older one starts executing, the older one bails out before
   any UI side-effects (the newer op will land the correct final state).
   The same `isCurrent` predicate is also re-checked AFTER each await
   inside an op, so even a long-running render can yield to a fresher
   user intent without leaving the DOM half-written.

   After every op finishes (success OR stale-skip OR error), we explicitly
   refresh the position strip and timeline slider thumb. That way the
   "you are here" UI always matches the actual landed scroll position
   without waiting for a `scroll` event to fire — and without depending
   on the scroll handler being functional.

   `isDomBusy()` is what the scroll handler reads to suppress lazy-load
   reactions to scrollIntoView / scrollTop assignments fired by the
   just-completed op. A short settle window after the op finishes
   absorbs those follow-on scroll events. */
let domOpQueue = Promise.resolve();
let domOpGen = 0;
let domOpInflight = false;
let domOpFinishedAt = 0;
const DOM_OP_SETTLE_MS = 180;

// Set true while the user is actively dragging the timeline slider. Hoisted
// to module scope so the scroll handler (in a different function) can read
// it — the previous design declared `scrubbing` inside wireToolbar and the
// scroll handler called it across scopes, which silently ReferenceError'd
// every scroll event and was the underlying cause of the position strip
// not updating in real-time.
let _scrubbingActive = false;

/* After a drag ends, the thumb stays exactly where the user let go until
   they scroll to other messages (or another jump happens). Re-reading it
   from the chat right away moved it — by half a screen, or across a silent
   month when the drag ended in one (Lai, 2026-10-14: "glitches"). Holds the
   top-visible message index at the moment the drag's chat landed. */
let _thumbHold = null;

function isDomBusy() {
  return domOpInflight || (Date.now() - domOpFinishedAt) < DOM_OP_SETTLE_MS;
}

// Force any stuck flags clean. Used by softRefreshChat as the escape hatch
// when a wedged op has somehow survived even the queue's own error paths.
function resetDomQueueState() {
  domOpInflight = false;
  domOpFinishedAt = 0;
  domOpGen++;  // invalidate any pending tasks still waiting on the chain
  _thumbHold = null;
}

// ============================================================
//  TIMELINE SCRUBBER — time-anchored position model
//
//  The scrubber's golden rule: drag-to-jump and scroll-to-sync must live
//  in ONE coordinate space, or the thumb fights the user (the classic
//  "drop the thumb, watch it teleport" glitch). That space is TIME.
//
//    drag  : pct → timestamp → nearest message index  (scrubIdxForTime)
//    scroll: top-visible message index → its timestamp → pct
//
//  Because only a windowed slice of the chat is ever in the DOM, pixel
//  geometry (scrollHeight) describes the window, not the whole chat, and
//  can never be a global coordinate. Message TIME is global and known for
//  every message regardless of what's rendered — so it's the only space
//  in which both directions agree.
// ============================================================

/* Build state.scrub: a strictly-increasing Float64Array of one synthetic
   timestamp per message. The calendar day dominates (so dragging halfway
   lands at the chronological midpoint, and long silent gaps show as the
   dead zones they actually are), with an even intra-day spread so the
   thumb keeps moving while you scroll through a single high-volume day.
   O(N), one pass over the date boundaries we already have in dateOrder. */
function buildScrubModel() {
  const msgs = state.messages;
  const total = msgs ? msgs.length : 0;
  if (!total) { state.scrub = { times: null, tMin: 0, tMax: 0, span: 0 }; return; }
  const times = new Float64Array(total);
  const DAY = 86400000;
  const order = state.dateOrder; // [{date, idx, ts}] in chronological order
  if (order && order.length) {
    let prevBase = -Infinity;
    for (let k = 0; k < order.length; k++) {
      const start = order[k].idx;
      const end = (k + 1 < order.length) ? order[k + 1].idx : total;
      let base = order[k].ts;
      // Bad/unparseable date → carry the previous day forward; never go
      // backwards (keeps the array monotonic even with dirty data).
      if (!(base > 0)) base = (prevBase === -Infinity ? 0 : prevBase);
      if (base < prevBase) base = prevBase;
      prevBase = base;
      const n = end - start;
      for (let i = start; i < end; i++) {
        const frac = n > 1 ? (i - start) / n : 0; // [0,1) within the day
        times[i] = base + frac * (DAY - 1);
      }
    }
  } else {
    // No date index (shouldn't happen) — fall back to linear index time.
    for (let i = 0; i < total; i++) times[i] = i;
  }
  // Strict-monotonic safety net: collapse any residual equal runs so the
  // binary search is always well-defined.
  for (let i = 1; i < total; i++) {
    if (times[i] <= times[i - 1]) times[i] = times[i - 1] + 1;
  }
  state.scrub = { times, tMin: times[0], tMax: times[total - 1], span: times[total - 1] - times[0] };
}

/* Nearest message index for a target timestamp. Binary search over the
   strictly-increasing times array; returns the index whose timestamp is
   closest to target. O(log N). */
function scrubIdxForTime(targetMs) {
  const s = state.scrub;
  if (!s || !s.times) return 0;
  const a = s.times, n = a.length;
  if (n === 0) return 0;
  if (targetMs <= a[0]) return 0;
  if (targetMs >= a[n - 1]) return n - 1;
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] < targetMs) lo = mid + 1; else hi = mid;
  }
  // lo = first index with time >= target; pick the nearer neighbour.
  if (lo > 0 && (targetMs - a[lo - 1]) <= (a[lo] - targetMs)) return lo - 1;
  return lo;
}

/* The GLOBAL message index of the row currently at the top of the
   viewport. Reuses the messageTopCache that updateScrollDateIndicator
   already maintains (offsetTop per rendered row), so this is the same
   "you are here" reading the date strip uses — guaranteeing the slider
   and the date strip never disagree. O(log W) over the rendered window. */
function getTopVisibleMsgIdx() {
  const chatArea = state.chatArea;
  if (!chatArea) return -1;
  checkPositionCaches();
  if (messageTopCache.dirty || !messageTopCache.list) refreshMessageTopCache();
  const list = messageTopCache.list;
  if (!list || !list.length) return -1;
  const scrollTop = chatArea.scrollTop;
  let lo = 0, hi = list.length - 1, firstGE = list.length;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].top >= scrollTop) { firstGE = mid; hi = mid - 1; }
    else lo = mid + 1;
  }
  let pick = firstGE;
  if (firstGE > 0) {
    const prev = list[firstGE - 1];
    if (prev.top + prev.height > scrollTop) pick = firstGE - 1; // straddles top edge
  }
  if (pick >= list.length) pick = list.length - 1;
  return list[pick] ? list[pick].idx : -1;
}


// Push the slider thumb to match the current scroll position, in the SAME
// time space the drag handler uses. Reads the top-visible global message
// index, maps it to its timestamp, and converts to pct. Called after every
// DOM op (out-of-band) and on scroll. Suppressed while the user is actively
// dragging (we'd be fighting their input). True top / true bottom are pinned
// explicitly because the windowed renderer can't express those via time pct.
function syncTimelineSliderToScroll() {
  const slider = $('tl-slider');
  if (!slider || !state.chatArea || !state.messages.length) return;
  if (_scrubbingActive) return;
  if (_thumbHold) {
    // Still on the messages the drag landed on (a lazy load above or below
    // keeps them in place): the thumb stays put.
    const top = getTopVisibleMsgIdx();
    if (top < 0 || top === _thumbHold.idx) return;
    _thumbHold = null;
  }
  const ca = state.chatArea;
  // Pin the ends: at the literal bottom of the whole chat → far right; at the
  // literal top → far left. Avoids edge rounding drifting the thumb off 0/100%.
  const atTrueBottom = state.renderEndIdx >= state.messages.length
      && (ca.scrollTop + ca.clientHeight >= ca.scrollHeight - 4);
  if (atTrueBottom) { slider.value = '10000'; return; }
  const atTrueTop = state.renderStartIdx <= 0 && ca.scrollTop <= 1;
  if (atTrueTop) { slider.value = '0'; return; }
  const s = state.scrub;
  if (!s || !s.span || !s.times) return;
  const idx = getTopVisibleMsgIdx();
  if (idx < 0 || idx >= s.times.length) return;
  const pct = (s.times[idx] - s.tMin) / s.span;
  slider.value = String(Math.round(Math.max(0, Math.min(1, pct)) * 10000));
  paintTimelineFill();
}

// Paint the slider's "filled" portion (accent up to the thumb). WebKit reads
// the --tl-fill custom property from its runnable-track gradient; Firefox uses
// the native ::-moz-range-progress and ignores this. Call after any change to
// slider.value so the fill always tracks the thumb.
function paintTimelineFill() {
  const sl = $('tl-slider');
  if (!sl) return;
  const pct = parseFloat(sl.value) / 10000;
  sl.style.setProperty('--tl-fill', (Math.max(0, Math.min(1, pct)) * 100).toFixed(3) + '%');
}


/* Enqueue a DOM-modifying task on the unified queue. The task receives an
   `isCurrent()` callback which it should poll between awaits — if it
   returns false, a newer op was queued and the task should return early
   without performing UI side-effects.
   opts.background (lazy loading while scrolling): takes the CURRENT
     generation instead of a new one, so it never cancels anything queued
     before it — it is itself skipped if a navigation is queued after it.
     (A lazy load queued just after the scrubber's release used to cancel
     the release's render: the chat stayed behind, the thumb snapped back.)
   opts.scrub: the timeline's own renders (they keep the thumb as is). */
function enqueueDomOp(taskFn, opts = {}) {
  const myGen = opts.background ? domOpGen : ++domOpGen;
  const isCurrent = () => myGen === domOpGen;
  domOpQueue = domOpQueue.then(async () => {
    // A newer op queued — skip this stale one. `mustRun` ops (a correction's
    // re-render) are never skipped: the rows on screen would stay stale.
    if (!opts.mustRun && !isCurrent()) return;
    // A jump from anywhere else (search, a bookmark, a day in Memories…)
    // moves the chat on purpose: the thumb follows it again.
    if (!opts.background && !opts.scrub) _thumbHold = null;
    domOpInflight = true;
    try {
      await taskFn(isCurrent);
    } catch (e) {
      console.warn('[domOpQueue] task error', e);
    } finally {
      domOpInflight = false;
      domOpFinishedAt = Date.now();
      // Always refresh "you are here" UI after a DOM op completes, even on
      // a stale-skip or error path. Wrapped in try/catch — a UI-refresh
      // failure must NEVER prevent the inflight flag from clearing.
      try { updateScrollDateIndicator(); } catch (e2) {}
      try { syncTimelineSliderToScroll();  } catch (e3) {}
    }
  }).catch(err => {
    // Last-resort safety net. The inner try/finally already cleans up, so
    // this should rarely fire; if it does, make sure flags don't wedge.
    console.warn('[domOpQueue] chain error', err);
    domOpInflight = false;
    domOpFinishedAt = Date.now();
  });
  return domOpQueue;
}

/* Run a "jump to this message index" with serialization + generational
   cancellation. Options:
     - query: when set, applyInlineHighlight is run on the target text
              and the highlight persists (used by search match nav).
     - persistHighlight: keep .current-match on the element instead of
              auto-fading. Implied true when `query` is set.
     - flashMs: how long to keep the flash before fading (default 900).
     - block: scrollIntoView block alignment ('center' default, 'start'
              for date-picker jumps which should land at the top). */
async function navigateTo(idx, opts = {}) {
  return enqueueDomOp(async (isCurrent) => {
    const targetIdx = getDisplayableIdx(idx);
    if (!opts.fromHistory && typeof navHistoryPush === 'function') {
      const fromIdx = typeof getTopVisibleMsgIdx === 'function' ? getTopVisibleMsgIdx() : -1;
      if (fromIdx >= 0) navHistoryPush(fromIdx, targetIdx);
    }

    // Clear any previous current-match highlight + inline-highlighted text.
    // Safe to do even if we end up bailing — the next nav will re-apply
    // (and clearing twice is a no-op). When CSS Custom Highlight API is used,
    // the DOM was never mutated, so skip re-rendering rich text.
    const useCssHl = typeof _cssHighlightSupported === 'function' && _cssHighlightSupported();
    if (state._inlineHighlightedIdx !== undefined && state._inlineHighlightedIdx !== null) {
      const prevEl = state.messageEls[state._inlineHighlightedIdx];
      if (prevEl) {
        prevEl.classList.remove('current-match');
        if (!useCssHl) {
          const t = prevEl.querySelector('.msg-text');
          if (t) renderRichText(t, state.messages[state._inlineHighlightedIdx].text || '');
        }
      }
      state._inlineHighlightedIdx = null;
    }

    await ensureRendered(targetIdx, isCurrent);
    // After awaiting, re-check our gen. If a newer op was queued during
    // the render, drop UI side-effects — the newer op will produce the
    // correct final state.
    if (!isCurrent()) return;

    let el = state.messageEls[targetIdx];
    // Defensive: if the element vanished (trimmed by a stray lazy-load or
    // not yet self-healed), force a fresh window around the target.
    if (!el || !el.isConnected) {
      await renderWindowAround(targetIdx, isCurrent);
      if (!isCurrent()) return;
      el = state.messageEls[targetIdx];
    }

    if (el && el.isConnected) {
      if (state.chatArea) {
        state.chatArea.querySelectorAll('.msg-row.current-match').forEach(r => { if (r !== el) r.classList.remove('current-match'); });
      }
      el.classList.add('current-match');
      const textEl = el.querySelector('.msg-text');
      const persist = !!(opts.query || opts.persistHighlight);
      if (opts.query && textEl) {
        unfoldMessage(textEl);                 // a hit may be in the folded part of a long message
        applyInlineHighlight(textEl, state.messages[targetIdx].text || '', opts.query);
        state._inlineHighlightedIdx = targetIdx;
      }
      if (!persist) {
        const elRef = el;
        setTimeout(() => { elRef.classList.remove('current-match'); }, opts.flashMs || 900);
      }
      if (state.highlightedMsgs.size && typeof refreshSearchHighlights === 'function') {
        refreshSearchHighlights();
      }
      if (!scrollMsgIntoView(targetIdx, opts.block || 'center')) {
        requestAnimationFrame(() => scrollMsgIntoView(targetIdx, opts.block || 'center'));
      }
      updateScrollDateIndicator();
    }
  });
}

async function goToMatch(pos) {
  if (!state.matches.length) return;
  // Set currentMatch synchronously so prev/next nav (and the side panel's
  // "current" highlight reader) sees the latest pick immediately, even
  // if rendering is still queued.
  state.currentMatch = pos;
  const idx = state.matches[pos];
  await navigateTo(idx, { query: $('search-input').value });
  // The latest goToMatch's job has finished; reflect that in the UI.
  // (Earlier stale jobs already returned without doing UI work.)
  updateSearchUI($('search-input').value);
  updateSearchPanelCurrent();
}

function updateSearchUI(query) {
  const count = $('search-count');
  if (!query) {
    count.textContent = '';
  } else if (state.matches.length === 0) {
    count.textContent = t('search.noMatches');
  } else {
    count.textContent = t('search.ofMatches', { n: (state.currentMatch + 1).toLocaleString(), total: state.matches.length.toLocaleString() });
  }
  $('search-prev').disabled = state.matches.length === 0;
  $('search-next').disabled = state.matches.length === 0;
}

/* ════════════════════════════════════════════════════════════════════════
   RENDER WINDOW MANAGER  (windowed rendering + navigation + timeline scrub)
   ════════════════════════════════════════════════════════════════════════
   For very large chats (100k+ messages) we never hold the whole conversation
   in the DOM. We keep a sliding WINDOW of at most ~MAX_RENDERED message rows
   around the user's viewport. `state.messages` is the full source of truth and
   is never mutated here — only the DOM and the per-index element cache are.

   ── THE INVARIANT (must hold whenever no queued op is mid-flight) ──────────
     • #chat-area's message rows  ===  state.messages[renderStartIdx .. renderEndIdx)
     • state.messageEls[i] is the live (connected) node for message i
         ⟺  renderStartIdx <= i < renderEndIdx        (else it MUST be null)
   Every function that mutates the window keeps this true. Violating it is what
   produced the "chat collapses / won't load" bugs.

   ── SINGLE MUTATOR ────────────────────────────────────────────────────────
   EVERYTHING that changes the window goes through ONE serialized queue,
   `enqueueDomOp` (generational cancellation). Two independent mutators on the
   same DOM region corrupt each other, so the scroll handler does NOT call the
   loaders directly — it ENQUEUES them, exactly like a jump.

   ── TWO CLASSES OF WINDOW CHANGE ──────────────────────────────────────────
   1. JUMPS (timeline scrub, search nav, date picker, bookmark, rewind):
        navigateTo / jumpToTimelinePct → ensureRendered → renderWindowAround
        renderWindowAround = ATOMIC + SYNCHRONOUS: builds the whole new window
        into a detached fragment and swaps it in with ONE replaceChildren, so
        the chat is never blank or half-built and nothing can interleave.
        Landing uses scrollMsgIntoView (deterministic; we own scrollTop — the
        container has overflow-anchor:none so a swap can't trigger an
        anchor-driven scroll jump).
   2. ORGANIC SCROLL (user drags the scrollbar / flicks):
        scroll handler enqueues loadOlderChunk / loadNewerChunk, which
        prepend/append a CHUNK and trim the far side back to MAX_RENDERED.
        trimStart/trimEnd null the refs they drop (keeps the invariant).

   ── FUNCTION MAP ──────────────────────────────────────────────────────────
     renderAllMessages ....... first paint (bottom window) + wires scroll
     renderForward ........... build+append [a,b) (initial, chunked for 60fps)
     renderBackward .......... prepend [a,b) with scroll-position preservation
     renderForwardAppend ..... append [a,b) (organic forward)
     loadOlderChunk/NewerChunk organic edge loads (enqueued)
     trimStart/trimEnd ....... drop rows from one side, null their refs
     renderWindowAround ...... atomic jump window swap          ← the jump core
     ensureRendered .......... in-window? no-op : renderWindowAround
     scrollMsgIntoView ....... deterministic centre/start/nearest scroll
     navigateTo .............. queued jump + highlight (search/bookmark/rewind)
     jumpToTimelinePct ....... queued jump from a timeline fraction (scrubber)
   ════════════════════════════════════════════════════════════════════════ */
const INITIAL_RENDER  = 800;    // messages rendered on first load (bottom) — one viewport + buffer; loadOlderChunk backfills on scroll-up
const BACKWARD_CHUNK  = 1200;   // messages prepended on each upward load
const FORWARD_CHUNK   = 1200;   // messages appended on each downward load
const MAX_RENDERED    = 4500;   // cap on simultaneously-rendered messages
const TRIM_THRESHOLD  = 5500;   // trim once we exceed this
const NEAR_EDGE_PX    = 1200;   // load more when within this many px of an edge
let isLoadingBackward = false;

/* The full-screen viewer's list of pictures, in chat order. Rebuilt on load
   and after every correction (a hidden copy leaves it, a shown one returns).
   O(N). */
function buildImageList() {
  state.imageList = [];
  for (let i = 0; i < state.messages.length; i++) {
    const m = state.messages[i];
    if (m.attachment && isImageExt(m.attachment) && !m.hiddenCopy) {
      state.imageList.push({ filename: m.attachment, msgIdx: i });
    }
  }
}
/* A neighbour as the reader sees it: hidden second copies are stepped over. */
function shownNeighbour(idx, dir) {
  let j = idx + dir;
  while (j >= 0 && j < state.messages.length && state.messages[j].hiddenCopy) j += dir;
  return j;
}
let _chatWidthObserver = null;
/* The reader's place across a change of width (2026-12-16): This day opening
   beside the chat, immersive (F), the window resized, a phone turned — every
   row re-wraps and, with overflow-anchor off, the message being read moved by
   up to 6,900 px (another part of the chat appeared; test:steady F6).
   markReaderPlace runs with "where am I" (each scroll frame, after each DOM
   op): the row at the middle line, by binary search over the sorted row tops
   it has just refreshed — O(log n). restoreReaderPlace runs in the
   ResizeObserver callback, after layout and before paint: two layout reads,
   one scroll — the change never shows. At the newest message the newest
   message stays at the bottom, also when only the height changes (2026-12-22):
   "Which one are you?" above a chat just opened made it 163–190 px shorter,
   and the newest message was below the edge (test:steady F8). Anywhere else a
   change of height moves nothing. A drag or a jump in flight owns the scroll. */
let _readerMark = null;
let _readerH = 0;      // the chat's height when it was last looked after: at the end of the chat *then* still counts as at the end
function markReaderPlace() {
  const ca = state.chatArea, list = messageTopCache.list;
  _readerMark = null;
  if (!ca || !list || !list.length || messageTopCache.dirty) return;
  const line = ca.scrollTop + ca.clientHeight / 2;
  let lo = 0, hi = list.length - 1, k = 0;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (list[mid].top <= line) { k = mid; lo = mid + 1; } else hi = mid - 1; }
  const end = state.renderEndIdx >= state.messages.length && ca.scrollTop + Math.max(ca.clientHeight, _readerH) >= ca.scrollHeight - 2;
  _readerMark = { idx: list[k].idx, top: list[k].top, end, at: ca.getBoundingClientRect().top };
}
function restoreReaderPlace(ca) {
  const m = _readerMark;
  if (!m) return;
  if (_scrubbingActive || domOpInflight) { _readerMark = null; return; }
  if (m.end) { ca.scrollTop = ca.scrollHeight; return; }
  const el = state.messageEls[m.idx];
  if (!el || !el.isConnected || el.offsetParent !== ca) return;
  // The chat itself may move on screen too (immersive hides the header).
  const top = el.offsetTop, at = ca.getBoundingClientRect().top, d = (top - m.top) + (at - m.at);
  m.top = top; m.at = at;
  if (d) ca.scrollTop += d;
}
async function renderAllMessages() {
  if (state.observer) { state.observer.disconnect(); state.observer = null; }
  state.imageList = [];
  state.matches = [];
  state.currentMatch = -1;
  state.highlightedMsgs = new Set();
  isLoadingBackward = false;

  buildImageList();

  const chatArea = document.createElement('div');
  chatArea.id = 'chat-area';
  mainStage.innerHTML = '';
  mainStage.appendChild(chatArea);
  state.chatArea = chatArea;
  // The chat got wider or narrower (This day, immersive, the window): no
  // scroll event follows, so "where am I", the thumb and This day are
  // brought up to date here (checkPositionCaches refills the offsets).
  if (_chatWidthObserver) _chatWidthObserver.disconnect();
  if (window.ResizeObserver) {
    let lastW = -1, lastH = -1;
    _chatWidthObserver = new ResizeObserver(entries => {
      const w = Math.round(entries[0].contentRect.width), h = Math.round(entries[0].contentRect.height);
      if (w === lastW && h === lastH) return;
      if (state.chatArea === chatArea && _readerMark && ((lastW >= 0 && w !== lastW) || _readerMark.end)) restoreReaderPlace(chatArea);
      lastW = w; lastH = h; _readerH = chatArea.clientHeight;
      requestAnimationFrame(() => {
        if (state.chatArea !== chatArea) return;
        updateScrollDateIndicator();
        if (!_scrubbingActive && !domOpInflight) syncTimelineSliderToScroll();
      });
    });
    _chatWidthObserver.observe(chatArea);
  }

  // Initial range: the LAST INITIAL_RENDER messages (most recent).
  // Snap to bundle start so we never begin mid-album (which would leave a
  // hidden ghost without its bubble).
  state.renderStartIdx = Math.max(0, state.messages.length - INITIAL_RENDER);
  state.renderStartIdx = getDisplayableIdx(state.renderStartIdx);
  // The window grows with the rows (renderForward): it used to claim the
  // whole range first, and a frame in between showed up to 561 rows "in the
  // window" without an element (CI, personas U5, 2026-11-25).
  state.renderEndIdx   = state.renderStartIdx;
  // The first draw is a DOM op like every other (single mutator): a jump
  // asked for while it is drawing (⌘K, the list, a bookmark) queues behind
  // it instead of interleaving — it used to leave the window broken and the
  // reader at the bottom (final review 2026-11-27, test:review V8). It ends
  // at the newest message; mustRun, so a jump queued meanwhile can't skip it.
  await enqueueDomOp(async () => {
    await renderForward(state.renderStartIdx, state.messages.length);
    if (state.chatArea === chatArea) { chatArea.scrollTop = chatArea.scrollHeight; _readerH = chatArea.clientHeight; }
  }, { mustRun: true });

  // IntersectionObserver to lazy-mount media in rendered area
  setupMediaObserver(chatArea);

  // Scroll handler: timeline sync + bidirectional lazy loading + date indicator
  // Defensive wrapper: ANY error in here used to silently break every future
  // scroll event (the rAF callback is async, so throws become unhandled
  // rejections). Wrap everything in try/catch so a single failure can't
  // wedge the whole scroll-driven UI.
  let scrollRaf = null;
  chatArea.addEventListener('scroll', () => {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(async () => {
      scrollRaf = null;
      try {
        // Sticky date indicator: show the date of whatever's at the top.
        // Always update — never gate on lock state. This is the "you are
        // here" strip and it has to track the visible viewport.
        updateScrollDateIndicator();

        // Timeline slider sync. Suppress only when the user is actively
        // dragging the slider (otherwise our update fights their input)
        // OR a DOM op is mid-render (intermediate scroll positions are
        // nonsensical mid-chunk-append; the queue's finally-block does a
        // final sync once the op settles).
        if (!_scrubbingActive && !domOpInflight) {
          syncTimelineSliderToScroll();
        }

        // "At bottom" toggles the jump-to-bottom button visibility.
        const atBottomVisually = chatArea.scrollTop + chatArea.clientHeight >= chatArea.scrollHeight - 100;
        const atBottomOfAll = state.renderEndIdx >= state.messages.length && atBottomVisually;
        jumpBtn.classList.toggle('visible', !atBottomOfAll);

        // Lazy backward / forward. CRITICAL: these mutate the same window
        // that jumps do, so they go through the SAME serialized queue —
        // never call them directly here, or a load and a jump can interleave
        // and desync renderStartIdx/EndIdx from the DOM. Each is self-guarded
        // (re-checks its precondition) and coalesced: while one is in-flight
        // (domOpInflight) isDomBusy() is true, so we don't flood the queue.
        // L-14: the look-ahead grows with scroll speed (prefetchPlan).
        const plan = prefetchPlan(chatArea);
        if (plan.older) {
          enqueueDomOp(async (isCurrent) => { _prefetchGen = -1; if (isCurrent()) await loadOlderChunk(); }, { background: true });
          _prefetchGen = domOpGen;
        }
        if (plan.newer) {
          enqueueDomOp(async (isCurrent) => { _prefetchGen = -1; if (isCurrent()) await loadNewerChunk(); }, { background: true });
          _prefetchGen = domOpGen;
        }
      } catch (e) {
        // Never let the handler wedge: a thrown error leaves scrollRaf cleared
        // above (already null), so the next scroll event will re-arm a fresh
        // rAF. Log so we can spot regressions in devtools.
        console.warn('[scrollHandler] error', e);
      }
    });
  });
  jumpBtn.onclick = () => chatArea.scrollTop = chatArea.scrollHeight;

  // (Scrolled to the newest message inside the first draw's op, above.)
  requestAnimationFrame(() => {
    // Add staggered entrance animations to the initially visible bubbles —
    // not when the device asks for reduced motion.
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const visibleRows = calm ? [] : Array.from(chatArea.querySelectorAll('.msg-row')).slice(-30);
    visibleRows.forEach((row, idx) => {
      row.style.animation = `slideFadeIn 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275) both`;
      row.style.animationDelay = `${idx * 15}ms`;
      // A finished "both" animation keeps holding its transform, which kept
      // these rows (and the bubbles over them) as compositor layers forever.
      row.addEventListener('animationend', () => { row.style.animation = ''; row.style.animationDelay = ''; }, { once: true });
    });

    // The thumb at the end — unless a jump has already moved the reader
    // (its op set the thumb itself).
    if (!domOpInflight && chatArea.scrollTop + chatArea.clientHeight >= chatArea.scrollHeight - 2) $('tl-slider').value = '10000';
    paintTimelineFill();
    updateScrollDateIndicator();
    // Now that the chat is on screen and scrolled into position, kick off
    // the CSR search index and autocomplete word index together off-thread
    // (inline Blob Web Worker with zero-copy Transferables, falling back to
    // main-thread idle slices if Workers are unavailable).
    scheduleSearchIndex({ withWords: true });
  });
}

/* Build elements for [start, end) and append to bottom of chat area. */
async function renderForward(start, end) {
  // Time-budget chunking. Previously a fixed CHUNK=1500 — but a 1500-msg
  // stretch full of media bubbles could still run 200ms+, dropping multiple
  // frames before the next yield. The budget keeps every "work batch"
  // under ~12ms (target 60fps minus paint/scripting overhead), regardless
  // of how expensive the per-message build happens to be for that stretch.
  //
  // MIN_FLUSH_COUNT guards the OPPOSITE pathology: if the clock ticked
  // mid-message-build right after a yield, we might try to flush+yield
  // again after only 1-2 messages. Tiny flushes have layout overhead that
  // dwarfs the actual work — only flush once we've built at least 50.
  const FRAME_BUDGET_MS = 12;
  const MIN_FLUSH_COUNT = 50;

  let lastDate = null;
  let frag = document.createDocumentFragment();
  let pending = 0;
  let frameStart = performance.now();

  for (let i = start; i < end; i++) {
    const msg = state.messages[i];
    if (msg.date !== lastDate) {
      lastDate = msg.date;
      frag.appendChild(buildDateDivider(msg.date));
    }
    // Self-heal: if the element was cleared (e.g. by a prior
    // renderWindowAround far-jump), rebuild it on demand.
    let el = state.messageEls[i];
    if (!el) {
      el = buildMessageEl(msg, i);
      el.dataset.msgIdx = i;
      state.messageEls[i] = el;
    }
    if (state.renderEndIdx < i + 1) state.renderEndIdx = i + 1;    // render-window invariant at every yield
    if (state.highlightedMsgs.has(i)) el.classList.add('has-match');
    frag.appendChild(el);
    pending++;

    // Over budget? Flush what we have and yield. Don't yield right at the
    // end — the final flush below handles that case more cheaply (no rAF).
    if (pending >= MIN_FLUSH_COUNT
        && i + 1 < end
        && performance.now() - frameStart > FRAME_BUDGET_MS) {
      state.chatArea.appendChild(frag);
      frag = document.createDocumentFragment();
      pending = 0;
      await new Promise(r => requestAnimationFrame(r));
      frameStart = performance.now();
    }
  }
  // Final flush of any remaining elements. Always need this — the loop's
  // own flush only fires on going-over-budget, so the tail will sit in
  // `frag` if no overrun happened.
  if (pending) state.chatArea.appendChild(frag);

  if (state.observer) {
    // Observe newly-added media for lazy mount
    state.chatArea.querySelectorAll('.media-wrap, .album-tile').forEach(el => {
      if (el.dataset.observed !== '1') {
        state.observer.observe(el);
        el.dataset.observed = '1';
      }
    });
  }
  if (state.highlightedMsgs.size && typeof refreshSearchHighlights === 'function') {
    refreshSearchHighlights();
  }
}

/* Build elements for [newStart, oldStart) and prepend to top.
   Preserves visible scroll position so the user's view doesn't jump. */
async function renderBackward(newStart, oldStart) {
  const chatArea = state.chatArea;
  if (!chatArea) return;
  const oldScrollHeight = chatArea.scrollHeight;
  const oldScrollTop = chatArea.scrollTop;

  // We may need to remove the existing first date-divider if the boundary
  // date is the same as the last new message's date.
  let boundarySameDate = false;
  if (oldStart < state.messages.length && newStart < oldStart) {
    boundarySameDate = state.messages[oldStart - 1].date === state.messages[oldStart].date;
  }
  if (boundarySameDate) {
    const firstChild = chatArea.firstElementChild;
    if (firstChild && firstChild.classList.contains('date-divider')) {
      firstChild.remove();
    }
  }

  // Build elements
  const frag = document.createDocumentFragment();
  let lastDate = null;
  for (let i = newStart; i < oldStart; i++) {
    const msg = state.messages[i];
    if (msg.date !== lastDate) {
      lastDate = msg.date;
      frag.appendChild(buildDateDivider(msg.date));
    }
    // Self-heal: rebuild element if it was previously cleared.
    let el = state.messageEls[i];
    if (!el) {
      el = buildMessageEl(msg, i);
      el.dataset.msgIdx = i;
      state.messageEls[i] = el;
    }
    if (state.highlightedMsgs.has(i)) el.classList.add('has-match');
    frag.appendChild(el);
  }

  // Insert at top. Only the rows added here can hold media not yet watched:
  // look in them, not in the whole window (audit ALG-07).
  const newMedia = state.observer ? frag.querySelectorAll('.media-wrap, .album-tile') : null;
  chatArea.insertBefore(frag, chatArea.firstChild);
  state.renderStartIdx = newStart;

  // Boundary fix-up: the formerly-first rendered message (at oldStart) might
  // no longer be first-of-run if its sender matches the message we just put
  // above it. Toggle its class so the bubble tail / avatar are correct.
  if (oldStart < state.messages.length && newStart < oldStart) {
    const boundaryEl = state.messageEls[oldStart];
    const prev = state.messages[oldStart - 1];
    const cur = state.messages[oldStart];
    if (boundaryEl && prev && cur) {
      const sameRun = prev.sender === cur.sender && prev.date === cur.date && !!prev.isSystem === !!cur.isSystem;
      boundaryEl.classList.toggle('first-of-run', !sameRun);
      // Also hide the sender label on the boundary if it's no longer first
      if (sameRun) {
        const lab = boundaryEl.querySelector('.sender-name');
        if (lab) lab.remove();
      }
    }
  }

  // Preserve scroll position
  const newScrollHeight = chatArea.scrollHeight;
  chatArea.scrollTop = oldScrollTop + (newScrollHeight - oldScrollHeight);

  // Date dividers were prepended; the cache (with stored offsetTop values)
  // is now stale for both the new ones AND every existing one (they all
  // shifted down). Rebuild on next read.
  invalidateDividerCache();

  // Observe new media
  if (newMedia) {
    newMedia.forEach(el => {
      if (el.dataset.observed !== '1') {
        state.observer.observe(el);
        el.dataset.observed = '1';
      }
    });
  }
  if (state.highlightedMsgs.size && typeof refreshSearchHighlights === 'function') {
    refreshSearchHighlights();
  }
}

/* ---- L-14: velocity-aware prefetch ----
   Scroll velocity (px/ms) is an exponential moving average sampled once per
   animation frame. The look-ahead distance is velocity × LOOKAHEAD_MS (never
   less than NEAR_EDGE_PX), so a fast flick asks for the next chunk while
   ~0.7 s of content is still ahead — instead of 1,200 px before the edge.
   When the edge is nearer than the post-op settle window could wait, the
   request skips the settle (never an op in flight: still ONE queue).
   Samples spanning a DOM op are thrown away: a prepend moves scrollTop
   programmatically, not the user. O(1) per frame.
   Retracted (measured 2026-10-11, tests/e2e/scrubber.mjs S8): growing the
   chunk with speed (up to 1.5×) read no further back in a 4 s flick and
   lengthened the worst frame from ~230 ms to ~320 ms — chunks stay fixed. */
const LOOKAHEAD_MS = 700, MAX_LOOKAHEAD_PX = 9000;
const scrollVelocity = { v: 0, lastTop: 0, lastT: 0, lastOpAt: -1 };
// Generation of the queued prefetch op; it is pending only while no newer
// op was queued (a newer op makes the queue skip it without running it).
let _prefetchGen = -1;
function sampleScrollVelocity(top) {
  const sv = scrollVelocity, now = performance.now();
  if (sv.lastOpAt !== domOpFinishedAt || domOpInflight || now - sv.lastT > 200) sv.v = 0;
  else if (now > sv.lastT) sv.v = sv.v * 0.65 + ((top - sv.lastTop) / (now - sv.lastT)) * 0.35;
  sv.lastTop = top; sv.lastT = now; sv.lastOpAt = domOpFinishedAt;
  return sv.v;
}
function prefetchPlan(area) {
  const v = sampleScrollVelocity(area.scrollTop);
  const plan = { older: false, newer: false, v };
  if (_scrubbingActive || domOpInflight || _prefetchGen === domOpGen) return plan;
  const reach = dir => Math.min(MAX_LOOKAHEAD_PX, Math.max(NEAR_EDGE_PX, (dir * v > 0 ? Math.abs(v) : 0) * LOOKAHEAD_MS));
  const urgent = dist => dist < Math.abs(v) * (DOM_OP_SETTLE_MS + 120);
  const top = area.scrollTop;
  const bottom = area.scrollHeight - (top + area.clientHeight);
  if (state.renderStartIdx > 0 && top < reach(-1) && (!isDomBusy() || (v < 0 && urgent(top)))) plan.older = true;
  else if (state.renderEndIdx < state.messages.length && bottom < reach(1) && (!isDomBusy() || (v > 0 && urgent(bottom)))) plan.newer = true;
  return plan;
}

async function loadOlderChunk() {
  if (isLoadingBackward || state.renderStartIdx === 0) return;
  isLoadingBackward = true;
  try {
    let newStart = Math.max(0, state.renderStartIdx - BACKWARD_CHUNK);
    // Snap to bundle start so we never render a ghost without its album bubble
    newStart = getDisplayableIdx(newStart);
    await renderBackward(newStart, state.renderStartIdx);
    // After prepending, if we exceed the cap, trim from the bottom of the
    // window (the newest of our currently-rendered range). The user is
    // scrolling up so they don't see what's at the bottom anyway, and if
    // they scroll back down loadNewerChunk will refill it.
    if (state.renderEndIdx - state.renderStartIdx > TRIM_THRESHOLD) {
      trimEnd(MAX_RENDERED);
    }
  } finally {
    isLoadingBackward = false;
  }
}

/* Append [oldEnd, newEnd) at the bottom — symmetric counterpart to
   renderBackward. Used by loadNewerChunk when the user scrolls down past
   our currently-rendered window but more recent messages exist further
   down in `state.messages`. */
async function renderForwardAppend(oldEnd, newEnd) {
  const chatArea = state.chatArea;
  if (!chatArea || oldEnd >= newEnd) return;
  // If the new range starts on the same date as our last rendered message,
  // we should NOT emit a date divider for the first of the new range
  // (the existing one above is still correct). Track lastDate from the
  // boundary message.
  let lastDate = oldEnd > 0 && state.messages[oldEnd - 1] ? state.messages[oldEnd - 1].date : null;
  const frag = document.createDocumentFragment();
  for (let i = oldEnd; i < newEnd; i++) {
    const msg = state.messages[i];
    if (msg.date !== lastDate) {
      lastDate = msg.date;
      frag.appendChild(buildDateDivider(msg.date));
    }
    let el = state.messageEls[i];
    if (!el) {
      el = buildMessageEl(msg, i);
      el.dataset.msgIdx = i;
      state.messageEls[i] = el;
    }
    if (state.highlightedMsgs.has(i)) el.classList.add('has-match');
    frag.appendChild(el);
  }
  const newMedia = state.observer ? frag.querySelectorAll('.media-wrap, .album-tile') : null;
  chatArea.appendChild(frag);
  state.renderEndIdx = newEnd;
  invalidateDividerCache();
  // Observe new media
  if (newMedia) {
    newMedia.forEach(el => {
      if (el.dataset.observed !== '1') {
        state.observer.observe(el);
        el.dataset.observed = '1';
      }
    });
  }
  if (state.highlightedMsgs.size && typeof refreshSearchHighlights === 'function') {
    refreshSearchHighlights();
  }
}

let isLoadingForward = false;
async function loadNewerChunk() {
  if (isLoadingForward || state.renderEndIdx >= state.messages.length) return;
  isLoadingForward = true;
  try {
    let newEnd = Math.min(state.messages.length, state.renderEndIdx + FORWARD_CHUNK);
    await renderForwardAppend(state.renderEndIdx, newEnd);
    // After appending, if we exceed the cap, trim from the top of the
    // window. User is scrolling down — they don't see the top of rendered
    // content. If they scroll back up, loadOlderChunk refills.
    if (state.renderEndIdx - state.renderStartIdx > TRIM_THRESHOLD) {
      trimStart(MAX_RENDERED);
    }
  } finally {
    isLoadingForward = false;
  }
}

/* Trim from the bottom of the window: remove DOM elements for the newest
   messages in our rendered range, dropping the count down to `target`.
   Doesn't affect `state.messages` — only the DOM and `state.messageEls`. */
function trimEnd(target) {
  const chatArea = state.chatArea;
  if (!chatArea) return;
  while ((state.renderEndIdx - state.renderStartIdx) > target && state.renderEndIdx > state.renderStartIdx) {
    const idx = state.renderEndIdx - 1;
    const el = state.messageEls[idx];
    if (el && el.parentNode) {
      // If this was the only message under its date divider, drop the divider too.
      const prevMsg = (idx - 1 >= state.renderStartIdx) ? state.messages[idx - 1] : null;
      if (!prevMsg || prevMsg.date !== state.messages[idx].date) {
        const prev = el.previousElementSibling;
        if (prev && prev.classList && prev.classList.contains('date-divider')) {
          prev.remove();
        }
      }
      el.remove();
    }
    state.messageEls[idx] = null;   // invariant: ref non-null ⟺ in window
    state.renderEndIdx--;
  }
  invalidateDividerCache();
}

/* Trim from the top of the window: remove DOM elements for the oldest
   messages in our rendered range. Symmetric to trimEnd. Adjusts scrollTop
   so the visible content doesn't jump. */
function trimStart(target) {
  const chatArea = state.chatArea;
  if (!chatArea) return;
  const oldHeight = chatArea.scrollHeight;
  const oldScrollTop = chatArea.scrollTop;
  while ((state.renderEndIdx - state.renderStartIdx) > target && state.renderStartIdx < state.renderEndIdx) {
    const idx = state.renderStartIdx;
    const el = state.messageEls[idx];
    if (el && el.parentNode) {
      // If the date divider immediately preceding this message is now
      // orphaned (the next rendered message is the same date, OR this is
      // the last of its date), remove it.
      const prev = el.previousElementSibling;
      const nextMsg = (idx + 1 < state.renderEndIdx) ? state.messages[idx + 1] : null;
      const shouldRemoveDivider = prev && prev.classList && prev.classList.contains('date-divider') &&
        (!nextMsg || nextMsg.date !== state.messages[idx].date);
      el.remove();
      if (shouldRemoveDivider) prev.remove();
    }
    state.messageEls[idx] = null;   // invariant: ref non-null ⟺ in window
    state.renderStartIdx++;
  }
  // Preserve visual scroll position: content above shrank by (oldHeight - newHeight)
  const newHeight = chatArea.scrollHeight;
  chatArea.scrollTop = Math.max(0, oldScrollTop - (oldHeight - newHeight));
  invalidateDividerCache();
}

/* When the user wants to jump to a message far outside our current window
   (e.g. via the timeline slider, date picker, or a bookmark on a 100k chat
   that we trimmed away), the cheapest thing is to wipe the DOM and render
   a fresh window centred on the target. This is constant-cost regardless
   of how far the jump is. */

/* Soft refresh — the 🔃 button in the topbar. Re-renders the chat DOM
   around whatever message is currently visible at the top of the
   viewport, WITHOUT reloading the page (so state.messages, the trigram
   index, bookmarks, settings, etc. all survive).

   This is the user's "the renderer wedged itself" escape hatch. Since
   the unified domOpQueue was introduced (nav + scrub share one chain
   with generation tokens), the wedge scenarios that used to require
   this button — search-then-scrub blanking the chat, stuck inflight
   flags trapping the lazy loader, etc. — should no longer happen.
   The button is kept as a safety net: if a brand-new code path ever
   leaks a flag or interleaves a render, one tap resets all of:
   isLoadingBackward/Forward, domOpInflight, _scrubbingActive, and
   the queue generation counter.

   How it works:
     1. Read the top-visible message index from the position cache
        (already maintained by updateScrollDateIndicator).
     2. resetDomQueueState() — bumps the gen so any pending queued op
        becomes stale, clears domOpInflight + the settle timestamp.
     3. Call renderWindowAround on that index, which wipes the chat
        DOM and rebuilds a fresh ~4500-message window around it.
     4. Scroll the just-rebuilt target back to roughly where it was
        (block: 'start' so the user's reading position is preserved). */
/* Index of the message at the top of the viewport, from the cached row
   positions (binary search, O(log window)); the window's middle if the cache
   is empty (e.g. nothing scrolled yet). */
function topVisibleIdx() {
  let centreIdx = -1;
  if (state.chatArea && (messageTopCache.dirty || !messageTopCache.list)) refreshMessageTopCache();
  if (state.chatArea && messageTopCache.list && messageTopCache.list.length) {
    const scrollTop = state.chatArea.scrollTop;
    let lo = 0, hi = messageTopCache.list.length - 1;
    let firstGE = messageTopCache.list.length;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (messageTopCache.list[mid].top >= scrollTop) { firstGE = mid; hi = mid - 1; }
      else lo = mid + 1;
    }
    const pick = firstGE < messageTopCache.list.length ? firstGE : Math.max(0, firstGE - 1);
    if (messageTopCache.list[pick]) centreIdx = messageTopCache.list[pick].idx;
  }
  if (centreIdx < 0) {
    centreIdx = Math.floor((state.renderStartIdx + state.renderEndIdx) / 2);
  }
  return centreIdx;
}

async function softRefreshChat() {
  if (!state.chatArea || !state.messages.length) return;
  const centreIdx = topVisibleIdx();
  // Reset any stuck inflight flags so the refresh isn't blocked by a
  // race-condition leftover (the whole point of this button is to recover
  // from such states).
  isLoadingBackward = false;
  isLoadingForward = false;
  resetDomQueueState();    // unified queue: clears domOpInflight + bumps gen
  _scrubbingActive = false;
  await renderWindowAround(centreIdx);
  // Scroll the refreshed centre back to the top of the viewport so the user's
  // reading position is preserved (deterministic — same path as jumps).
  if (!scrollMsgIntoView(centreIdx, 'start')) {
    requestAnimationFrame(() => scrollMsgIntoView(centreIdx, 'start'));
  }
  updateScrollDateIndicator();
  syncTimelineSliderToScroll();
}

/* Render a fresh window centred on `centreIdx`. This is the JUMP path
   (timeline scrub, search nav, date picker, rewind/bookmark). It is the
   single most important function for not glitching, so it follows two hard
   rules:

   1. ATOMIC. The entire new window is built into a DETACHED DocumentFragment
      and swapped into the live chat with ONE replaceChildren call. The chat
      goes straight from the old window to the new one — it is NEVER blank or
      half-built. (The previous version did `innerHTML=''` then appended over
      several animation frames, which is exactly why a far jump "collapsed".)

   2. SYNCHRONOUS. The build loop has no `await`, so no scroll event, no other
      queued op, and no trim can interleave partway through. There is simply
      no intermediate state for anything to corrupt. The window is kept small
      (JUMP_WINDOW) so the synchronous build stays well under a frame even for
      media-heavy stretches; organic scrolling afterwards extends it via the
      normal loadOlderChunk / loadNewerChunk path.

   `isCurrent` (optional) is checked once right before the swap: if a newer op
   was queued, we throw the freshly-built fragment away without touching the
   live DOM. */
const JUMP_WINDOW = 1000;          // rows materialised on a jump (≈500 each side)
// While the timeline is being dragged: a small window, ~15× cheaper to build
// and lay out (a 1,000-row jump took 165–300 ms to paint on 123k, so a live
// drag froze the page in steps). Lazy loading grows it after the release.
// 2026-11-29: lopsided — the dragged-to message goes to the TOP of the chat,
// so rows above it are never seen while dragging: 8 above, 40 below (the
// same 40 below as the old centred 80, so the screen is just as full) —
// 48 rows to lay out instead of 80. Measured on 123k at 4× CPU slowdown:
// layout and paint during a drag ≈ 0.6×. At the chat's end the window
// slides back so it still holds 48 rows.
const PREVIEW_WINDOW = 48, PREVIEW_BEFORE = 8;
async function renderWindowAround(centreIdx, isCurrent, opts = {}) {
  const chatArea = state.chatArea;
  if (!chatArea || !state.messages.length) return;
  centreIdx = Math.max(0, Math.min(state.messages.length - 1, centreIdx));
  centreIdx = getDisplayableIdx(centreIdx);
  const half = Math.floor((opts.size || JUMP_WINDOW) / 2);
  let start = Math.max(0, centreIdx - half);
  let end   = Math.min(state.messages.length, centreIdx + half);
  if (opts.before != null && opts.size) {
    // A lopsided window (the timeline's preview): `before` rows above the
    // message, the rest below; at either end of the chat it slides to keep
    // its size.
    start = centreIdx - opts.before;
    end = start + opts.size;
    if (end > state.messages.length) { end = state.messages.length; start = end - opts.size; }
    if (start < 0) { start = 0; end = Math.min(state.messages.length, opts.size); }
  }
  start = getDisplayableIdx(start);

  // Build the whole window into a detached fragment. Reuses cached element
  // refs where present (cheap node move) and builds the rest. Because nothing
  // here yields, moving a still-attached node into the fragment causes no
  // visible flash — the browser doesn't paint until we return to the event loop.
  const frag = document.createDocumentFragment();
  // `fresh` (after a correction): build every row anew and keep the refs
  // aside until the swap, so a builder that throws leaves the old window
  // and its refs untouched (the render-window invariant holds either way).
  const fresh = opts.fresh ? new Map() : null;
  let lastDate = null;
  for (let i = start; i < end; i++) {
    const msg = state.messages[i];
    if (!msg) continue;
    if (msg.date !== lastDate) { lastDate = msg.date; frag.appendChild(buildDateDivider(msg.date)); }
    let el = fresh ? null : state.messageEls[i];
    if (!el) {
      el = buildMessageEl(msg, i); el.dataset.msgIdx = i;
      if (fresh) fresh.set(i, el); else state.messageEls[i] = el;
    }
    if (state.highlightedMsgs.has(i)) el.classList.add('has-match');
    frag.appendChild(el);
  }

  // Stale-op guard (belt-and-suspenders — the build is synchronous): if a
  // newer op superseded us, discard the fragment, leave the live DOM intact.
  if (isCurrent && !isCurrent()) return;

  // Drop refs for the OLD window that fall outside the new one; their nodes
  // are about to be detached by the swap.
  const oldStart = state.renderStartIdx, oldEnd = state.renderEndIdx;
  for (let i = oldStart; i < oldEnd; i++) {
    if (i >= start && i < end) continue;
    state.messageEls[i] = null;
  }

  if (fresh) {
    for (let i = oldStart; i < oldEnd; i++) state.messageEls[i] = null;
    for (const [i, el] of fresh) state.messageEls[i] = el;
  }
  // The atomic swap.
  chatArea.replaceChildren(frag);
  state.renderStartIdx = start;
  state.renderEndIdx = end;
  invalidateDividerCache();

  if (state.observer) {
    chatArea.querySelectorAll('.media-wrap, .album-tile').forEach(el => {
      if (el.dataset.observed !== '1') { state.observer.observe(el); el.dataset.observed = '1'; }
    });
  }
  if (state.highlightedMsgs.size && typeof refreshSearchHighlights === 'function') {
    refreshSearchHighlights();
  }
}

/* Ensure the message at targetIdx is rendered, for the JUMP path only
   (search / date jump / slider / bookmarks / rewind). If it's already in the
   window, no-op. Otherwise render a fresh atomic window around it — constant
   cost regardless of jump distance, and with no interleave surface.

   Note: organic scrolling does NOT come through here — it uses
   loadOlderChunk / loadNewerChunk, which grow the window incrementally. Jumps
   deliberately avoid that incremental path: the old "extend the edge in a
   per-frame loop with trims" logic is what wedged when a drag landed near an
   edge, so jumps now always take the clean atomic rebuild. */
async function ensureRendered(targetIdx, isCurrent, opts) {
  targetIdx = getDisplayableIdx(targetIdx);
  const inside = targetIdx >= state.renderStartIdx && targetIdx < state.renderEndIdx;
  // The timeline's preview puts the message at the top: it needs rows under
  // it too, or a slow drag reached the window's last row with nothing below.
  const short = inside && opts && opts.before != null && state.renderEndIdx < state.messages.length && state.renderEndIdx - targetIdx < 24;
  if (inside && !short) return;
  await renderWindowAround(targetIdx, isCurrent, opts);
}

/* Deterministically bring message `idx` into view inside #chat-area WITHOUT
   relying on Element.scrollIntoView, whose behaviour right after a
   replaceChildren swap is browser-timing-dependent (and, with scroll
   anchoring, was part of the "chat collapses on jump" bug). We measure the
   row relative to the scroll container and set scrollTop ourselves.
   `block`: 'center' (default), 'start', or 'nearest'.
   Returns false if the element/container isn't ready (e.g. zero-height /
   hidden) so the caller can retry on the next frame. */
function scrollMsgIntoView(idx, block = 'center') {
  const chatArea = state.chatArea;
  const el = state.messageEls[idx];
  if (!chatArea || !el || !el.isConnected) return false;
  const ch = chatArea.clientHeight;
  if (ch === 0) return false;                 // not laid out yet — retry later
  const cRect = chatArea.getBoundingClientRect();
  const eRect = el.getBoundingClientRect();
  const elTopWithin = (eRect.top - cRect.top) + chatArea.scrollTop;  // from content top
  let target;
  if (block === 'start') {
    target = elTopWithin - 8;
  } else if (block === 'nearest') {
    const elBottomWithin = elTopWithin + eRect.height;
    if (elTopWithin < chatArea.scrollTop) target = elTopWithin - 8;
    else if (elBottomWithin > chatArea.scrollTop + ch) target = elBottomWithin - ch + 8;
    else return true;                         // already fully visible
  } else { // center
    target = elTopWithin - (ch - eRect.height) / 2;
  }
  const maxScroll = chatArea.scrollHeight - ch;
  chatArea.scrollTop = Math.max(0, Math.min(target, maxScroll));
  return true;
}

function buildDateDivider(dateStr) {
  const div = document.createElement('div');
  div.className = 'date-divider';
  div.dataset.date = dateStr;
  const span = document.createElement('span');
  span.textContent = formatDate(dateStr);
  div.appendChild(span);
  return div;
}

/* Build a WhatsApp-style reactions pill. Groups reactions by emoji,
   shows count when > 1, and on click shows a tooltip with reactor names. */
function buildReactionsCluster(reactions) {
  // Group by emoji, preserving the order of first appearance.
  const groups = new Map();   // emoji → { count, reactors: [name…] }
  for (const r of reactions) {
    if (!r || !r.emoji) continue;
    let g = groups.get(r.emoji);
    if (!g) { g = { count: 0, reactors: [] }; groups.set(r.emoji, g); }
    g.count++;
    if (r.by) g.reactors.push(r.by);
  }
  const wrap = document.createElement('div');
  wrap.className = 'reactions-cluster';
  for (const [emoji, g] of groups) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'reaction-chip';
    chip.title = g.reactors.join(', ') || emoji;
    chip.innerHTML = `<span class="rx-emoji">${escapeHtml(emoji)}</span>` +
                     (g.count > 1 ? `<span class="rx-count">${g.count}</span>` : '');
    // Click could open a richer popover later — for now, the title attribute
    // gives the reactor list on hover.
    chip.addEventListener('click', (e) => e.stopPropagation());
    wrap.appendChild(chip);
  }
  return wrap;
}

function buildMessageEl(msg, idx) {
  // Bundle handling: if this message is part of a 3+ image bundle,
  // either render the whole album bubble (first member) or return
  // an invisible ghost element (non-first members).
  if (typeof idx === 'number' && state.bundleByMsgIdx && state.bundleByMsgIdx[idx] !== undefined && state.bundleByMsgIdx[idx] !== -1) {
    const bundle = state.bundles[state.bundleByMsgIdx[idx]];
    if (idx === bundle.firstIdx) {
      return buildAlbumEl(msg, idx, bundle);
    }
    // Ghost: in the DOM (so state.messageEls[idx] indexing stays valid)
    // but takes no visual space.
    const ghost = document.createElement('div');
    ghost.className = 'msg-row bundle-ghost';
    ghost.style.display = 'none';
    return ghost;
  }

  // A second copy the reader chose not to see: kept in the DOM (the render
  // window's indexing stays valid) but takes no space, like an album ghost.
  if (msg.hiddenCopy) {
    const ghost = document.createElement('div');
    ghost.className = 'msg-row bundle-ghost copy-ghost';
    ghost.style.display = 'none';
    return ghost;
  }

  const isMe = msg.sender === state.myName;
  // First/last message of a consecutive run from the same sender on the same
  // date? Tail (pointed corner) uses first-of-run, avatar uses last-of-run
  // (this matches how real WhatsApp positions them).
  let isFirstOfRun = true;
  const prevIdx = typeof idx === 'number' ? shownNeighbour(idx, -1) : -1;
  if (prevIdx >= 0) {
    const prev = state.messages[prevIdx];
    if (prev && prev.sender === msg.sender && prev.date === msg.date &&
        !!prev.isSystem === !!msg.isSystem) {
      // Bundle boundary: if the previous message was part of a different bundle
      // (or no bundle vs bundle), treat current as first-of-run.
      const prevBundle = (state.bundleByMsgIdx && state.bundleByMsgIdx[prevIdx] !== undefined && state.bundleByMsgIdx[prevIdx] !== -1) ? state.bundleByMsgIdx[prevIdx] : undefined;
      const curBundle = (state.bundleByMsgIdx && state.bundleByMsgIdx[idx] !== undefined && state.bundleByMsgIdx[idx] !== -1) ? state.bundleByMsgIdx[idx] : undefined;
      if (prevBundle === curBundle) {
        isFirstOfRun = false;
      }
    }
  }
  let isLastOfRun = true;
  const nextIdx = typeof idx === 'number' ? shownNeighbour(idx, 1) : state.messages.length;
  if (nextIdx < state.messages.length) {
    const next = state.messages[nextIdx];
    if (next && next.sender === msg.sender && next.date === msg.date &&
        !!next.isSystem === !!msg.isSystem) {
      const curBundle = (state.bundleByMsgIdx && state.bundleByMsgIdx[idx] !== undefined && state.bundleByMsgIdx[idx] !== -1) ? state.bundleByMsgIdx[idx] : undefined;
      const nextBundle = (state.bundleByMsgIdx && state.bundleByMsgIdx[nextIdx] !== undefined && state.bundleByMsgIdx[nextIdx] !== -1) ? state.bundleByMsgIdx[nextIdx] : undefined;
      if (curBundle === nextBundle) {
        isLastOfRun = false;
      }
    }
  }

  const row = document.createElement('div');
  row.className = `msg-row ${msg.isSystem ? 'system' : isMe ? 'me' : 'them'}` +
    (isFirstOfRun ? ' first-of-run' : '') +
    (isLastOfRun ? ' last-of-run' : '');
  // Sticker-only: message is a sticker attachment with no caption text.
  // The CSS for .msg-row.sticker-only strips the bubble background.
  const _isStickerOnly = !msg.isDeleted && msg.attachment &&
                         /STICKER/i.test(msg.attachment) &&
                         !(msg.text && msg.text.trim());
  if (_isStickerOnly) row.classList.add('sticker-only');
  // Group chat decoration: tag with .group-row so CSS picks up per-sender
  // colouring rules, and stamp the sender's hue on the row as a CSS custom
  // property `--sh` (Sender Hue, 0..359). The bubble accent, sender-name
  // label, and default avatar gradient all read this variable. Applied to
  // every non-system row in groups — even "me" — so swap-to-another-user
  // works without needing a full DOM rebuild (the CSS rules only target
  // .them so "me" is unaffected visually, but the variable stays valid).
  if (!msg.isSystem && isGroupChat() && msg.sender) {
    row.classList.add('group-row');
    applySenderColorVars(row, msg.sender);
  }

  // Bookmarked?
  if (state.chatMeta && state.chatMeta.bookmarks && state.chatMeta.bookmarks[idx]) {
    row.classList.add('bookmarked');
  }
  if (state.selectedMsgs && state.selectedMsgs.has(idx)) {
    row.classList.add('msg-selected');
  }

  // Avatar slot — present on every non-system message. For "them" it's
  // appended before the bubble (left side); for "me" it's appended AFTER
  // the bubble (right side). The CSS hides the avatar's pixels on
  // non-first-of-run rows so each consecutive run only shows it once.
  let avatarEl = null;
  if (!msg.isSystem) {
    avatarEl = document.createElement('div');
    avatarEl.className = 'msg-avatar';
    const avSrc = getResolvedAvatar(msg.sender);
    if (avSrc) {
      avatarEl.innerHTML = `<img src="${safeImageSrc(avSrc)}" alt="">`;
    } else {
      // Use the resolved display name's initial so renamed participants
      // show their custom letter, not the raw export name.
      const dispForLetter = getResolvedDisplayName(msg.sender) || msg.sender || '?';
      avatarEl.textContent = initialOf(dispForLetter);
      if (!isMe) {
        const c = getSenderColors(msg.sender);
        avatarEl.style.background = `linear-gradient(135deg, ${c.bg}, ${c.bg2})`;
      }
    }
    if (!isMe) row.appendChild(avatarEl);
    // For "me", we append it after the bubble below.
  }

  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  if (msg.isDeleted) bubble.classList.add('deleted');
  // Non-text kinds (call chip, poll/location/contact card, placeholders).
  const kindEl = msg.isDeleted ? null : buildKindContent(msg);
  if (msg.kind && msg.kind !== 'text') row.dataset.kind = msg.kind;
  if (kindEl) bubble.classList.add('kind-bubble', 'kind-' + msg.kind);
  if (!msg.isSystem && msg.meta && msg.meta.jumbo) row.classList.add('jumbo-emoji', 'jumbo-' + msg.meta.jumbo);
  if (msg.isSystem && noticeIcon(msg.kind)) row.classList.add('notice-row', 'notice-' + msg.kind);

  // Sender label only for "them" in GROUP chats (>=3 senders), and only on
  // the first of a run. Uses the resolved display name so custom names show.
  if (!msg.isSystem && !isMe && state.senders.length >= 3 && isFirstOfRun) {
    const sn = document.createElement('div');
    sn.className = 'sender-name';
    const shownName = getResolvedDisplayName(msg.sender) || msg.sender || '';
    // "~ Name": someone not in the exporter's contacts — WhatsApp greys the ~.
    const tilde = /^~[\s\u202f]*/.exec(shownName);
    if (tilde) { sn.appendChild(_el('span', 'name-tilde', '~ ')); sn.appendChild(document.createTextNode(shownName.slice(tilde[0].length))); }
    else sn.textContent = shownName;
    markMissingGlyphs(sn);
    bubble.appendChild(sn);
  }

  // Attachment (skipped for deleted messages — original media is gone)
  if (kindEl) {
    bubble.appendChild(kindEl);
  } else if (!msg.isDeleted && msg.attachment) {
    bubble.appendChild(buildMediaPlaceholder(msg.attachment));
  } else if (!msg.isDeleted && msg.attachmentMissing) {
    const miss = document.createElement('div');
    miss.className = 'media-missing';
    miss.textContent = t('msg.mediaMissing');
    bubble.appendChild(miss);
  }

  // Quoted / reply preview — appears at the top of the bubble, click jumps
  // to the original message when one was matched. Styled to match real
  // WhatsApp: a coloured left bar in the ORIGINAL sender's colour, the
  // sender's name in that same colour on top, the quoted text below in
  // muted single-line ellipsis form.
  if (!msg.isSystem && msg.quotedText) {
    const qDiv = document.createElement('div');
    qDiv.className = 'quoted' + (msg.quotedIdx != null ? ' clickable' : '');
    // Use the original sender's palette colour for the left bar + name.
    // Fall back to the accent if the sender couldn't be matched.
    if (msg.quotedSender) {
      const c = getSenderColors(msg.quotedSender);
      // For light theme we want the darker variant (labelLight); the CSS
      // already has a separate rule for body.theme-light if needed. Setting
      // both keeps things simple.
      qDiv.style.setProperty('--quoted-bar', c.label);
    }
    if (msg.quotedSender) {
      const qs = document.createElement('div');
      qs.className = 'quoted-sender';
      qs.textContent = getResolvedDisplayName(msg.quotedSender) || msg.quotedSender;
      qDiv.appendChild(qs);
    }
    const qt = document.createElement('div');
    qt.className = 'quoted-text';
    qt.dir = 'auto';
    // Truncate visually but keep the full text in title for hover.
    const fullQ = msg.quotedText;
    // Strip any attachment placeholder out of the visible preview — show a
    // small 📎 indicator instead. This mirrors WhatsApp's behaviour where
    // a quoted media message shows just "Photo" / "Video" / etc.
    const mediaMatch = fullQ.match(/<(?:attached|附件|檔案|adjunto)[:：][^<>]+>/i);
    let preview = fullQ;
    let mediaIcon = '';
    if (mediaMatch) {
      preview = fullQ.replace(mediaMatch[0], '').trim();
      mediaIcon = '📎 ';
    }
    const shortQ = truncateText(preview, 120);
    qt.textContent = mediaIcon + (shortQ || (mediaIcon ? '' : '…'));
    qt.title = fullQ;
    qDiv.appendChild(qt);
    if (msg.quotedIdx != null) {
      qDiv.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof idx === 'number') showChatBackPill('reply', { returnIdx: idx });
        goToMessageByIdx(msg.quotedIdx);
      });
    }
    bubble.appendChild(qDiv);
  }

  // Text / caption — plain at build time; search applies inline highlights dynamically
  // A combined chat's seam divider is written in the current language.
  const text = (msg.meta && msg.meta.seam) ? t(msg.meta.seam === 'start' ? 'combine.seamStart' : 'combine.seamEnd', { name: msg.meta.label })
    : (msg.text || '');
  if (msg.isDeleted) {
    const delDiv = document.createElement('div');
    delDiv.className = 'msg-text deleted-text';
    // Build a clearer notice: "[Name] / You / Someone deleted this message".
    let noticeText;
    if (!msg.deletedBy) {
      noticeText = t('msg.deletedSomeone');
    } else if (msg.deletedBy === state.myName) {
      noticeText = t('msg.deletedYou');
    } else {
      noticeText = t('msg.deletedBy', { name: getResolvedDisplayName(msg.deletedBy) || msg.deletedBy });
    }
    delDiv.innerHTML = `<span class="deleted-icon">${icon('block')}</span>${escapeHtml(noticeText)}`;
    bubble.appendChild(delDiv);
  } else if (text && (!kindEl || msg.kind === 'contact')) {
    const textDiv = document.createElement('div');
    textDiv.className = msg.attachment ? 'media-caption msg-text' : 'msg-text';
    textDiv.dir = 'auto';
    // Linkify URLs so http(s) links and www. links are clickable, matching
    // WhatsApp's behaviour. Plain text portions are added as text nodes so
    // user content cannot inject HTML.
    renderRichText(textDiv, text);
    if (msg.isSystem && _NOTICE_SVG[msg.kind]) { const ni = _el('span', 'notice-icon'); ni.appendChild(iconEl(_NOTICE_SVG[msg.kind])); textDiv.prepend(ni); }
    bubble.appendChild(textDiv);
    // A very long message folds after ~18 lines with "Read more", as in
    // WhatsApp (2026-11-24: one message filled several screens).
    if (!msg.isSystem && (text.length > 1500 || text.split('\n', 32).length > 30)) {
      textDiv.classList.add('is-long');
      const more = _el('button', 'read-more', t('msg.readMore'));
      more.type = 'button';
      more.addEventListener('click', e => { e.stopPropagation(); unfoldMessage(textDiv); });
      bubble.appendChild(more);
    }
  }

  // Time + (optional) edited label
  if (!msg.isSystem) {
    const timeDiv = document.createElement('div');
    timeDiv.className = 'msg-time';
    if (msg.edited) {
      const editedSpan = document.createElement('span');
      editedSpan.className = 'edited-label';
      editedSpan.textContent = t('msg.edited');
      timeDiv.appendChild(editedSpan);
    }
    const timeText = document.createElement('span');
    timeText.textContent = formatTime(msg.time);
    timeDiv.appendChild(timeText);
    bubble.appendChild(timeDiv);
    const replies = typeof idx === 'number' && state.repliesByIdx ? state.repliesByIdx.get(idx) : null;
    if (replies && replies.length >= 2) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'reply-thread-chip';
      chip.textContent = '↳ ' + t('thread.replies', { n: replies.length.toLocaleString() });
      chip.addEventListener('click', e => {
        e.stopPropagation();
        if (typeof openThreadDrawer === 'function') openThreadDrawer(idx);
      });
      bubble.appendChild(chip);
    }
  }

  // Bookmark button (hidden until hover or when bookmarked)
  if (!msg.isSystem) {
    const bm = document.createElement('button');
    bm.className = 'msg-bookmark';
    bm.title = t('bookmarks.toggle');   // the star is drawn by CSS (no nodes per row)
    bm.addEventListener('click', e => {
      e.stopPropagation();
      toggleBookmark(parseInt(row.dataset.msgIdx, 10));
    });
    bubble.appendChild(bm);
  }

  // Reactions cluster — small pill on the bubble's outer edge, WhatsApp style.
  // Clicking reveals a tooltip listing the reactors.
  if (!msg.isSystem && Array.isArray(msg.reactions) && msg.reactions.length) {
    bubble.appendChild(buildReactionsCluster(msg.reactions));
  }

  row.appendChild(bubble);
  // For "me", the avatar comes AFTER the bubble (sits on the right edge).
  if (avatarEl && isMe) row.appendChild(avatarEl);
  return row;
}


/* "Read more": the whole message. The reader asked for it, so the text grows
   downward from where they are reading; row positions are measured again. */
function unfoldMessage(textDiv) {
  if (!textDiv || !textDiv.classList.contains('is-long')) return;
  textDiv.classList.remove('is-long');
  const more = textDiv.parentNode && textDiv.parentNode.querySelector(':scope > .read-more');
  if (more) more.remove();
  if (typeof refreshMessageTopCache === 'function') refreshMessageTopCache();
}
