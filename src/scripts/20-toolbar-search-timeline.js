/* ---------- Toolbar / search / date picker / timeline ---------- */
/* Date-picker min/max follow the open chat's date range. */
function setDatePickerBounds() {
  if (!state.dateOrder.length) return;
  const first = state.dateOrder[0];
  const last = state.dateOrder[state.dateOrder.length - 1];
  $('date-picker').min = msToISODate(first.ts);
  $('date-picker').max = msToISODate(last.ts);
}

/* The header's ⚙ menu: close it (and say so to assistive tech). */
function closeHeaderMenu(refocus) {
  $('refresh-dropdown').classList.remove('open');
  $('refresh-menu-btn').setAttribute('aria-expanded', 'false');
  if (refocus) $('refresh-menu-btn').focus();
}
function wireChatChromeOnce() {
  wireChatChromeOnce.done = true;
  // Wire up swap and reset.
  // The swap button does two different things depending on chat type:
  //   1-on-1 chat → instantly flips which side is "me" (original behaviour)
  //   group chat → opens the user-switcher popover so the user can pick
  //                any participant to view the chat as
  $('swap-btn').onclick = (e) => {
    if (state.senders.length < 2) return;
    if (isGroupChat()) {
      // Toggle popover near the swap button
      const popover = $('user-switcher');
      if (popover.classList.contains('open')) {
        closeUserSwitcher();
      } else {
        openUserSwitcher(e.currentTarget);
      }
      return;
    }
    // 1-on-1: instant swap
    switchActiveUser(state.theirName);
  };
  // Contact / group info, also from the ⚙ menu (2026-11-23 walk-through).
  $('contact-info-item').addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    closeHeaderMenu();
    openProfileModal();
  });
  // The ⓘ "How this viewer works" panel, reachable with a chat open (L-43).
  $('about-item').addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    closeHeaderMenu();
    openInfoModal();
  });
  $('reset-btn').addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    location.reload();
  });
  /* Soft refresh — rebuild the chat DOM around the currently-visible
     message WITHOUT reloading the page. Use this as an escape hatch
     when the windowed renderer's state gets out of sync (rare, but it
     happens after long sessions of heavy scrolling + scrubbing).
     Keeps state.messages, indices, bookmarks, etc. intact. */
  const _srb = $('soft-refresh-btn');
  if (_srb) {
    _srb.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      closeHeaderMenu();
      softRefreshChat();
    });
  }
  
  $('refresh-menu-btn').onclick = (e) => {
    e.stopPropagation();
    if ($('refresh-dropdown').classList.contains('open')) { closeHeaderMenu(); return; }
    // The first items mirror whether their real button is available now.
    $('refresh-dropdown').querySelectorAll('[data-proxy]').forEach(it => {
      const src = $(it.dataset.proxy);
      it.hidden = !src || src.style.display === 'none' || (it.dataset.proxy === 'swap-btn' && state.senders.length < 2);
    });
    $('refresh-dropdown').classList.add('open');
    $('refresh-menu-btn').setAttribute('aria-expanded', 'true');
    // From the keyboard, the first item takes focus (Tab moves on, Esc closes).
    const first = [...$('refresh-dropdown').querySelectorAll('.refresh-item')].find(b => b.offsetParent);
    if (first && e.detail === 0) first.focus();
  };
  $('refresh-dropdown').querySelectorAll('[data-proxy]').forEach(it => it.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    closeHeaderMenu();
    const src = $(it.dataset.proxy);
    if (src) src.click();
  }));
  document.addEventListener('click', (e) => {
    const d = $('refresh-dropdown');
    if (d && d.classList.contains('open') && !e.target.closest('.refresh-menu-wrapper')) closeHeaderMenu();
  });

  // Wire toolbar interactions (search, date picker, timeline)
  wireToolbar();
}

function wireToolbar() {
  // ---- Search (find-style with prev/next) ----
  let searchTimer = null;
  // The rounded field around the box: a press on its padding or the icon
  // types into the box (the buttons inside keep their own clicks).
  document.querySelector('#toolbar .tb-search').addEventListener('mousedown', e => {
    if (e.target === e.currentTarget) { e.preventDefault(); $('search-input').focus(); }
  });
  $('search-input').addEventListener('input', function() {
    clearTimeout(searchTimer);
    const v = this.value.trim();
    // Suggestions react immediately on every keystroke (no debounce — it's
    // a fast prefix scan); the heavier search itself stays debounced.
    refreshSuggestions(v);
    searchTimer = setTimeout(() => doSearch(v), 180);
  });
  $('search-input').addEventListener('focus', function() {
    refreshSuggestions(this.value.trim());
  });
  $('search-input').addEventListener('blur', () => {
    // Delay so a chip click can register before the box disappears.
    setTimeout(hideSuggestions, 140);
  });
  $('search-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      hideSuggestions();
      if (state.matches.length === 0) return;
      if (e.shiftKey) goToMatch((state.currentMatch - 1 + state.matches.length) % state.matches.length);
      else goToMatch((state.currentMatch + 1) % state.matches.length);
    } else if (e.key === 'Escape') {
      this.value = '';
      doSearch('');
      hideSuggestions();
    }
  });
  $('search-prev').addEventListener('click', () => {
    if (!state.matches.length) return;
    goToMatch((state.currentMatch - 1 + state.matches.length) % state.matches.length);
  });
  $('search-next').addEventListener('click', () => {
    if (!state.matches.length) return;
    goToMatch((state.currentMatch + 1) % state.matches.length);
  });

  // ---- Suggestion chip clicks (event delegation on the chip container) ----
  $('sp-suggestions').addEventListener('mousedown', e => {
    // mousedown rather than click so it fires before the input's blur handler.
    const chip = e.target.closest('.sp-suggestion');
    if (!chip) return;
    e.preventDefault();
    const word = chip.dataset.word;
    if (!word) return;
    const input = $('search-input');
    input.value = word;
    input.focus();
    // Trigger an immediate search (skip debounce).
    clearTimeout(searchTimer);
    doSearch(word);
    hideSuggestions();
  });

  // ---- Search panel handlers (close, sort, toggle, result click) ----
  ensureSearchPanelObserver();
  $('sp-close').addEventListener('click', closeSearchPanel);
  $('search-panel-toggle').addEventListener('click', () => {
    if (state.searchPanelOpen) closeSearchPanel();
    else {
      // Re-render in case the query/sort changed while it was closed.
      const q = ($('search-input').value || '').trim();
      renderSearchPanel(q);
      openSearchPanel();
    }
  });
  $('sp-sort').addEventListener('change', e => {
    state.searchPanelSort = e.target.value;
    const q = ($('search-input').value || '').trim();
    renderSearchPanel(q);
  });
  $('sp-filter-sender').addEventListener('change', e => {
    state.searchPanelFilterSender = e.target.value;
    const q = ($('search-input').value || '').trim();
    renderSearchPanel(q);
  });
  $('sp-filter-type').addEventListener('change', e => {
    state.searchPanelFilterType = e.target.value;
    const q = ($('search-input').value || '').trim();
    renderSearchPanel(q);
  });
  for (const [id, prop] of [['sp-filter-from', 'searchPanelFilterFrom'], ['sp-filter-to', 'searchPanelFilterTo']]) {
    const el = $(id);
    if (el) el.addEventListener('change', e => {
      state[prop] = e.target.value || '';
      const q = ($('search-input').value || '').trim();
      renderSearchPanel(q);
    });
  }
  // Click a result card → jump to that message in the chat. Event-delegated
  // so cards added by lazy-load also work without re-wiring.
  $('sp-list').addEventListener('click', e => {
    const card = e.target.closest('.sp-result');
    if (!card) return;
    const matchIdx = parseInt(card.dataset.matchIdx, 10);
    if (!Number.isFinite(matchIdx)) return;
    // Find this matchIdx's position in state.matches so prev/next stay aligned.
    const pos = state.matches.indexOf(matchIdx);
    // A phone: the results cover the chat — get out of the way, and leave a
    // way back to them (2026-11-23 walk-through).
    if (window.matchMedia('(max-width: 600px)').matches) {
      _spReturnTo = matchIdx;
      closeSearchPanel();
      showChatBackPill('search');
    }
    if (pos >= 0) goToMatch(pos);
    else goToMessageByIdx(matchIdx); // fallback for bundle ghosts etc.
  });

  // ---- Date picker ---- (range: setDatePickerBounds, per chat)
  $('date-picker').addEventListener('change', e => {
    if (!e.target.value) return;
    document.body.classList.remove('date-jump-open');   // a phone: put the box away again
    jumpToISODate(e.target.value);
  });
  // A phone: ⚙ → "Jump to a date…" shows the date box and opens its picker.
  $('date-jump-item').addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    closeHeaderMenu();
    document.body.classList.add('date-jump-open');
    const dp = $('date-picker');
    dp.focus();
    try { if (dp.showPicker) dp.showPicker(); } catch (_) { /* no picker API: the focused box is there to tap */ }
  });

  // ---- Timeline slider ----
  const slider = $('tl-slider');
  const tooltip = $('tl-tooltip');

  // NOTE: the "is scrubbing right now" flag lives at module scope as
  // _scrubbingActive (not a local var inside wireToolbar). The scroll
  // handler in renderAllMessages reads it to suppress slider self-updates
  // during user drags. Previously this was a wireToolbar-local `scrubbing`
  // var that the scroll handler referenced across scopes — silently
  // failing every scroll event, which is what made the position strip
  // stop updating. Keeping it at module scope means the scroll handler
  // can actually see it.

  function showTooltipFor(pct) {
    const total = state.messages.length;
    if (!total) return;
    const s = state.scrub;
    const idx = (s && s.span)
      ? scrubIdxForTime(s.tMin + pct * s.span)
      : Math.min(total - 1, Math.max(0, Math.floor(pct * total)));
    const msg = state.messages[idx];
    if (!msg) return;
    tooltip.textContent = `${formatDate(msg.date)} · ${formatTime(msg.time)}`;
    // Announce the date (not "0–10000") to assistive tech.
    slider.setAttribute('aria-valuetext', tooltip.textContent);
    tooltip.classList.add('visible');
    const wrap = slider.parentElement;
    const wrapRect = wrap.getBoundingClientRect();
    const sliderRect = slider.getBoundingClientRect();
    // The thumb visual position approximately maps to sliderRect.left + thumbWidthHalf .. right - thumbWidthHalf
    const thumbHalf = 7;
    const usable = sliderRect.width - thumbHalf * 2;
    const thumbX = sliderRect.left - wrapRect.left + thumbHalf + pct * usable;
    tooltip.style.left = thumbX + 'px';
  }

  // Snap the chat to a fraction of the timeline. The fraction is interpreted
  // as TIME (tMin..tMax), matching the tooltip and the scroll→thumb sync —
  // same coordinate space in both directions. The target goes to the TOP of
  // the chat: the same reference the thumb and the date strip read, so the
  // first scroll after a drag continues from where the thumb is. Endpoints
  // pin to the newest message at the bottom / the oldest at the top.
  // `size`: rows to build if the target is outside the window (a small
  // preview while dragging).
  async function jumpToTimelinePct(pct, isCurrent, size) {
    const total = state.messages.length;
    if (!total || !state.chatArea) return;
    const opts = size ? { size, before: PREVIEW_BEFORE } : undefined;
    if (pct >= 0.999) {
      await ensureRendered(total - 1, isCurrent, opts);
      if (isCurrent && !isCurrent()) return;
      const toBottom = () => { state.chatArea.scrollTop = state.chatArea.scrollHeight; };
      toBottom();
      if (state.chatArea.clientHeight === 0) requestAnimationFrame(toBottom);
      return;
    }
    if (pct <= 0.001) {
      await ensureRendered(0, isCurrent, opts);
      if (isCurrent && !isCurrent()) return;
      state.chatArea.scrollTop = 0;
      return;
    }
    const s = state.scrub;
    let targetIdx = (s && s.span)
      ? scrubIdxForTime(s.tMin + pct * s.span)
      : Math.min(total - 1, Math.max(0, Math.floor(pct * total)));
    targetIdx = getDisplayableIdx(targetIdx);
    await ensureRendered(targetIdx, isCurrent, opts);
    if (isCurrent && !isCurrent()) return;
    // Self-heal: if the row isn't present for any real-DOM reason, rebuild the
    // window once more before scrolling — never strand the user on a blank chat.
    if (!state.messageEls[targetIdx] || !state.messageEls[targetIdx].isConnected) {
      await renderWindowAround(targetIdx, isCurrent, opts);
      if (isCurrent && !isCurrent()) return;
    }
    if (!scrollMsgIntoView(targetIdx, 'start')) {
      requestAnimationFrame(() => scrollMsgIntoView(targetIdx, 'start'));
    }
  }

  /* One drag (or tap, or arrow-key run) on the timeline = one scrub
     session (rewritten 2026-10-14 — Lai: "glitches when I drag at high
     frequency"; tests/e2e/scrub-glitch.mjs drives the real mouse).
       - The chat follows the thumb continuously: one render at a time,
         always of the NEWEST position. While a render runs, new positions
         only overwrite `scrubWant`; the loop then renders the latest one
         (no 120 ms debounce that kept the chat still during a long drag,
         no backlog of stale positions).
       - Renders build a small preview window (PREVIEW_WINDOW rows, most of
         them below the message: it goes to the top of the chat).
       - The session ends when the release's render has landed — not on
         pointerup, which used to let an older render finish afterwards
         and snap the thumb back for a moment.
       - Then the thumb stays where it was let go (_thumbHold). */
  let scrubWant = null, scrubLoop = null, scrubSession = 0;
  const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
  function requestScrubRender(pct) {
    scrubWant = pct;
    if (scrubLoop) return scrubLoop;
    scrubLoop = enqueueDomOp(async (isCurrent) => {
      while (scrubWant !== null && isCurrent()) {
        const p = scrubWant; scrubWant = null;
        await jumpToTimelinePct(p, isCurrent, PREVIEW_WINDOW);
        // Let the browser paint this position and deliver pending input.
        if (scrubWant !== null) await nextFrame();
      }
    }, { scrub: true }).finally(() => {
      scrubLoop = null;
      // Superseded by another op while positions were still waiting.
      if (scrubWant !== null && _scrubbingActive) requestScrubRender(scrubWant);
    });
    return scrubLoop;
  }
  function beginScrub() {
    _scrubbingActive = true;
    _thumbHold = null;
    scrubSession++;
  }
  async function finishScrub() {
    const mine = ++scrubSession;
    const value = slider.value;
    requestScrubRender(parseFloat(value) / 10000);
    while (scrubLoop) await scrubLoop;
    if (mine !== scrubSession) return;            // a new drag already began
    _scrubbingActive = false;
    slider.value = value;                          // exactly where it was let go
    paintTimelineFill();
    const top = getTopVisibleMsgIdx();
    _thumbHold = top >= 0 ? { idx: top } : null;
    updateScrollDateIndicator();
  }

  slider.addEventListener('pointerdown', beginScrub);
  slider.addEventListener('input', e => {
    if (!_scrubbingActive) beginScrub();           // keyboard / assistive tech
    const pct = parseFloat(e.target.value) / 10000;
    showTooltipFor(pct);
    paintTimelineFill();
    requestScrubRender(pct);
  });
  // `change` fires on release (after pointerup) and after each key press.
  slider.addEventListener('change', () => { finishScrub(); });
  // A press that moved nothing fires no `change`: end the session here (after
  // the browser had its chance to fire `change` for this release).
  const endIfStillActive = () => setTimeout(() => { if (_scrubbingActive && !scrubLoop && scrubWant === null) finishScrub(); }, 0);
  slider.addEventListener('pointerup', endIfStillActive);
  slider.addEventListener('pointercancel', endIfStillActive);
  slider.addEventListener('mouseenter', () => {
    if (!_scrubbingActive) showTooltipFor(parseFloat(slider.value) / 10000);
  });
  slider.addEventListener('mousemove', e => {
    if (_scrubbingActive) return;
    const rect = slider.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    showTooltipFor(pct);
  });
  slider.addEventListener('mouseleave', () => {
    if (!_scrubbingActive) tooltip.classList.remove('visible');
  });
  // Tooltip housekeeping only — flag resets live on pointerup/pointercancel/change.
  const endScrub = () => {
    setTimeout(() => { if (!_scrubbingActive) tooltip.classList.remove('visible'); }, 800);
  };
  slider.addEventListener('mouseup', endScrub);
  slider.addEventListener('touchend', endScrub);
}

function msToISODate(ms) {
  const d = new Date(ms);
  const yy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/* findClosestByTs(arr, targetMs)
 * ----------------------------------------------------------------
 * Returns the entry in `arr` whose `.ts` is closest to `targetMs`.
 * Requires `arr` to be sorted ascending by `.ts` (state.dateOrder
 * is built that way during indexing). O(log n) — replaces what was
 * a linear O(n) scan.
 *
 * Standard "lower_bound + neighbour check" pattern: find the first
 * entry with ts >= target, then pick whichever of (it, the one
 * before it) is closer.
 */
function findClosestByTs(arr, targetMs) {
  if (!arr.length) return null;
  let lo = 0, hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1; // unsigned shift = safe Math.floor for non-negative
    if (arr[mid].ts < targetMs) lo = mid + 1;
    else hi = mid;
  }
  // lo is the first index with ts >= target. The closest is either
  // arr[lo] or arr[lo-1] (whichever is in range and closer).
  if (lo === 0) return arr[0];
  if (lo === arr.length) return arr[arr.length - 1];
  const before = arr[lo - 1];
  const after = arr[lo];
  return (targetMs - before.ts) <= (after.ts - targetMs) ? before : after;
}

async function jumpToISODate(isoStr) {
  // isoStr is YYYY-MM-DD; find nearest date in dateOrder via binary search.
  const [y, m, d] = isoStr.split('-').map(Number);
  const targetMs = new Date(y, m - 1, d).getTime();
  const best = findClosestByTs(state.dateOrder, targetMs);
  if (!best) return;
  // Date jumps land at the top of the picked date (block: 'start') and the
  // flash is short — that pattern was already in place; navigateTo just
  // adds the serialization + lazy-load suppression so a rapid date-pick
  // can't race a still-rendering search jump.
  await navigateTo(best.idx, { block: 'start', flashMs: 700 });
}

/* ---------- Find-style search ---------- */

/* searchCandidates(ql)
 * Candidate messages containing every trigram of the query (a superset of
 * the true matches; doSearch confirms with includes()), or, for a
 * two-character CJK word, every message with that pair. Returns null when
 * the index isn't built yet or the query is too short for either — the
 * caller then scans every message. */
function searchCandidates(ql) {
  const idx = state.trigramIndex;
  if (!idx) return null;
  if (ql.length === 2) {                  // a two-character CJK word: its own key
    const k = _bgKey(ql, 0);
    return k ? (_postings(idx, k) || []) : null;
  }
  if (ql.length < 3) return null;
  const keys = new Set();
  for (let p = 0; p + 3 <= ql.length; p++) keys.add(_tgKey(ql, p));
  const lists = [];
  for (const key of keys) {
    const list = _postings(idx, key);
    if (!list) return [];                 // unseen trigram → no match possible
    lists.push(list);
  }
  lists.sort((a, b) => a.length - b.length);
  let candidates = lists[0];
  for (let i = 1; i < lists.length && candidates.length; i++) candidates = gallopIntersect(candidates, lists[i]);
  return candidates;
}

function _matchHasFilter(m, h) {
  if (h === 'media') return !!m.attachment;
  if (h === 'photo' || h === 'image') return !!m.attachment && getMediaType(m.attachment) === 'photo';
  if (h === 'video') return !!m.attachment && getMediaType(m.attachment) === 'video';
  if (h === 'voice' || h === 'audio') return !!m.attachment && getMediaType(m.attachment) === 'audio';
  if (h === 'sticker') return !!m.attachment && getMediaType(m.attachment) === 'sticker';
  if (h === 'doc' || h === 'file' || h === 'document') return !!m.attachment && getMediaType(m.attachment) === 'document';
  if (h === 'link') return !!m.text && /https?:\/\/|www\./i.test(m.text);
  if (h === 'poll') return m.kind === 'poll';
  if (h === 'location') return m.kind === 'location';
  if (h === 'contact') return m.kind === 'contact';
  return true;
}
function _candidatesForParsed(parsed) {
  if (!parsed.clauses.length) return null;
  let union = null;
  for (const clause of parsed.clauses) {
    let cl = null;
    for (const term of clause) {
      const c = searchCandidates(term);
      if (c === null) continue;
      if (c.length === 0) { cl = []; break; }
      cl = cl === null ? c : (cl.length <= c.length ? gallopIntersect(cl, c) : gallopIntersect(c, cl));
      if (!cl.length) break;
    }
    if (cl === null) return null;     // an unindexable clause requires a full scan
    if (!union) union = cl;
    else if (cl.length) {
      // Sorted merge deduplicating ascending indices: O(|union| + |cl|).
      const merged = [];
      let i = 0, j = 0;
      while (i < union.length && j < cl.length) {
        if (union[i] < cl[j]) merged.push(union[i++]);
        else if (cl[j] < union[i]) merged.push(cl[j++]);
        else { merged.push(union[i++]); j++; }
      }
      while (i < union.length) merged.push(union[i++]);
      while (j < cl.length) merged.push(cl[j++]);
      union = merged;
    }
  }
  return union;
}
function _cssHighlightSupported() {
  return typeof Highlight === 'function' && typeof CSS !== 'undefined' && !!CSS.highlights;
}
function clearSearchHighlights() {
  if (_cssHighlightSupported()) {
    CSS.highlights.delete('wa-search-all');
    CSS.highlights.delete('wa-search-current');
  }
}
/* Map foldedRanges() over the live formatted DOM of `textEl` into Range objects
   without mutating a single node — preserving *bold*, links, @mentions and chips. */
function _collectTextRanges(textEl, terms) {
  if (!textEl || !terms || !terms.length) return [];
  const walker = document.createTreeWalker(textEl, NodeFilter.SHOW_TEXT);
  const nodes = [], starts = [];
  let joined = '', n;
  while ((n = walker.nextNode())) {
    const v = n.nodeValue || '';
    if (!v.length) continue;
    starts.push(joined.length);
    nodes.push(n);
    joined += v;
  }
  if (!joined) return [];
  const hits = foldedRanges(joined, terms, 32);
  if (!hits.length) return [];
  const locate = pos => {
    let lo = 0, hi = starts.length - 1, at = 0;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (starts[mid] <= pos) { at = mid; lo = mid + 1; } else hi = mid - 1; }
    return [nodes[at], Math.min(nodes[at].nodeValue.length, pos - starts[at])];
  };
  const out = [];
  for (const [a, b] of hits) {
    if (b <= a) continue;
    const [sn, so] = locate(a);
    const [en, eo] = locate(b);
    try {
      const r = new Range();
      r.setStart(sn, so);
      r.setEnd(en, eo);
      out.push(r);
    } catch (_) { /* ignore out-of-bounds range */ }
  }
  return out;
}
/* Refresh CSS Custom Highlights across every currently-rendered matching row.
   O(rendered matching rows); zero DOM mutation. */
function refreshSearchHighlights() {
  if (!_cssHighlightSupported()) return;
  const q = state.searchParsed;
  const terms = q && q.terms.length ? searchHighlightTerms(q.raw) : [];
  if (!terms.length || !state.highlightedMsgs.size) { clearSearchHighlights(); return; }
  const curIdx = state.currentMatch >= 0 ? state.matches[state.currentMatch] : -1;
  const allRanges = [], curRanges = [];
  forEachRenderedRow((el, _m, idx) => {
    if (!state.highlightedMsgs.has(idx)) return;
    const textEl = el.querySelector('.msg-text');
    if (!textEl) return;
    const ranges = _collectTextRanges(textEl, terms);
    if (!ranges.length) return;
    if (idx === curIdx) curRanges.push(...ranges);
    else allRanges.push(...ranges);
  });
  if (allRanges.length) CSS.highlights.set('wa-search-all', new Highlight(...allRanges));
  else CSS.highlights.delete('wa-search-all');
  if (curRanges.length) CSS.highlights.set('wa-search-current', new Highlight(...curRanges));
  else CSS.highlights.delete('wa-search-current');
}

function doSearch(query, opts = {}) {
  // Clear previous row-level highlights
  for (const idx of state.highlightedMsgs) {
    const el = state.messageEls[idx];
    if (el) el.classList.remove('has-match', 'current-match');
  }
  state.highlightedMsgs.clear();
  clearSearchHighlights();
  // Restore plain text on the previously-highlighted current bubble (fallback path).
  if (state._inlineHighlightedIdx !== undefined && state._inlineHighlightedIdx !== null) {
    if (!_cssHighlightSupported()) {
      const prevEl = state.messageEls[state._inlineHighlightedIdx];
      if (prevEl) {
        const t = prevEl.querySelector('.msg-text');
        if (t) renderRichText(t, state.messages[state._inlineHighlightedIdx].text || '');
      }
    }
    state._inlineHighlightedIdx = null;
  }
  state.matches = [];
  state.currentMatch = -1;
  state.searchParsed = null;

  if (!query || !String(query).trim()) {
    updateSearchUI('');
    if (typeof riverSearchHits === 'function') riverSearchHits([]);
    state.searchPanelUserClosed = false;
    renderSearchPanel('');
    closeSearchPanel();
    hideSuggestions();
    return;
  }

  const parsed = parseSearchQuery(query);
  state.searchParsed = parsed;
  const seenBundle = new Set();
  const hasFilters = !!(parsed.from || parsed.has.length || parsed.beforeMs != null || parsed.afterMs != null || parsed.bookmarked || parsed.neg.length);

  if (parsed.clauses.length || hasFilters) {
    let candidates = _candidatesForParsed(parsed);
    if (!candidates) {
      candidates = new Array(state.messages.length);
      for (let i = 0; i < candidates.length; i++) candidates[i] = i;
    }
    const bm = (state.chatMeta && state.chatMeta.bookmarks) || {};
    for (let k = 0; k < candidates.length; k++) {
      const i = candidates[k];
      const m = state.messages[i];
      if (!isSearchable(m)) continue;

      if (parsed.bookmarked && !bm[i]) continue;
      if (parsed.from) {
        const rawSender = searchFold(m.sender || '');
        const dispSender = searchFold(getResolvedDisplayName(m.sender) || '');
        if (!rawSender.includes(parsed.from) && !dispSender.includes(parsed.from)) continue;
      }
      if (parsed.has.length && !parsed.has.every(h => _matchHasFilter(m, h))) continue;
      if (parsed.beforeMs != null || parsed.afterMs != null) {
        const ts = parseDateMs(m.date);
        if (!ts) continue;
        if (parsed.beforeMs != null && ts >= parsed.beforeMs) continue;
        if (parsed.afterMs != null && ts < parsed.afterMs) continue;
      }

      if (parsed.clauses.length || parsed.neg.length) {
        const hay = searchFold((m.text || '') + ' ' + (m.sender || ''));
        if (parsed.neg.length && parsed.neg.some(nt => hay.includes(nt))) continue;
        if (parsed.clauses.length && !parsed.clauses.some(cl => cl.every(tm => hay.includes(tm)))) continue;
      }

      if (state.bundleByMsgIdx && state.bundleByMsgIdx[i] !== undefined && state.bundleByMsgIdx[i] !== -1) {
        const bIdx = state.bundleByMsgIdx[i];
        if (seenBundle.has(bIdx)) continue;
        seenBundle.add(bIdx);
        state.matches.push(state.bundles[bIdx].firstIdx);
      } else {
        state.matches.push(i);
      }
    }
  }

  for (const idx of state.matches) {
    state.highlightedMsgs.add(idx);
    const el = state.messageEls[idx];
    if (el) el.classList.add('has-match');
  }
  if (typeof riverSearchHits === 'function') riverSearchHits(state.matches);
  refreshSearchHighlights();

  if (state.matches.length && !opts.keepPosition) {
    goToMatch(0);
  }
  updateSearchUI(query);

  if (query) {
    const senderSelect = $('sp-filter-sender');
    if (senderSelect) {
      const uniqueSenders = new Set();
      for (const idx of state.matches) {
        const msg = state.messages[idx];
        if (msg && msg.sender) uniqueSenders.add(msg.sender);
      }
      const currentSender = state.searchPanelFilterSender;
      let optionsHtml = `<option value="all" data-i18n="search.filterAllSenders">${escapeHtml(t('search.filterAllSenders'))}</option>`;
      const sortedSenders = Array.from(uniqueSenders).sort();
      for (const s of sortedSenders) {
        const displayName = getResolvedDisplayName(s) || s;
        optionsHtml += `<option value="${escapeHtml(s)}">${escapeHtml(displayName)}</option>`;
      }
      senderSelect.innerHTML = optionsHtml;
      if (uniqueSenders.has(currentSender)) {
        senderSelect.value = currentSender;
      } else {
        state.searchPanelFilterSender = 'all';
        senderSelect.value = 'all';
      }
    }
  }

  renderSearchPanel(query);
  if (state.matches.length && settings.showSearchPanel !== false) {
    openSearchPanel();
  }
}

function applyInlineHighlight(textEl, text, query) {
  if (_cssHighlightSupported()) {
    if (state.highlightedMsgs.size) {
      refreshSearchHighlights();
    } else if (query) {
      const terms = searchHighlightTerms(query);
      const ranges = _collectTextRanges(textEl, terms.length ? terms : [searchFold(query)]);
      if (ranges.length) CSS.highlights.set('wa-search-current', new Highlight(...ranges));
    }
    return;
  }
  const terms = searchHighlightTerms(query);
  const ranges = foldedRanges(text, terms.length ? terms : searchFold(query));
  textEl.innerHTML = '';
  let last = 0;
  for (const [i, end] of ranges) {   // exact letters, whole characters
    if (i > last) textEl.appendChild(document.createTextNode(text.slice(last, i)));
    const span = document.createElement('span');
    span.className = 'highlight';
    span.textContent = text.slice(i, end);
    textEl.appendChild(span);
    last = end;
  }
  if (last < text.length) textEl.appendChild(document.createTextNode(text.slice(last)));
  markMissingGlyphs(textEl);
}

