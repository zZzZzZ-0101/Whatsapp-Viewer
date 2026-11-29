/* ============================================================
   FOCUS TRAP

   When a modal/panel opens, Tab and Shift+Tab cycle through ONLY the
   focusable elements inside that overlay — they no longer leak out
   into the chat behind. On close, focus is restored to whatever the
   user had focused before the overlay opened (e.g. the toolbar button
   that opened it), so keyboard users can reach the next thing without
   re-Tabbing from the page top.

   A stack of traps (2026-11-23): overlays open on top of each other (a
   dialog over Bookmarks or Memories), and only the TOP one holds Tab —
   the same "topmost overlay wins" rule as the Esc dispatcher. Closing it
   hands Tab back to the panel underneath; before, the viewer held one
   trap at a time and the panel was left with none (Tab walked out to the
   toolbar). Every overlay releases only its own trap (releaseFocusFrom),
   so closing something twice can never take another overlay's boundary.
   A trapped overlay is open while it has the .open class (all of them
   do); one closed without releasing is dropped the next time it is
   looked at. Depth is at most ~3, so every operation is O(depth).

   Lightbox and media-player are skipped: they're transient and have
   no meaningful internal Tab order. Arrow keys handle their navigation.
   ============================================================ */
const _focusTraps = [];    // [{ containerEl, prevActiveEl }]; the last one is on top

function _focusableIn(el) {
  // Standard "focusable" selector. We then filter out invisible nodes
  // (display:none, zero-size) because overlays often pre-render hidden
  // controls (gallery's select-mode buttons, etc.) and tabbing into
  // them would feel broken.
  const SEL = 'a[href], area[href], input:not([disabled]),' +
              ' select:not([disabled]), textarea:not([disabled]),' +
              ' button:not([disabled]), iframe,' +
              ' [tabindex]:not([tabindex="-1"]),' +
              ' audio[controls], video[controls],' +
              ' [contenteditable]:not([contenteditable="false"])';
  return Array.from(el.querySelectorAll(SEL)).filter(node => {
    if (node.disabled) return false;
    const r = node.getBoundingClientRect();
    return r.width > 0 || r.height > 0;
  });
}

/* The open overlay on top, after dropping any that were closed without
   releasing their trap (a reset that only removed .open). */
function _topFocusTrap() {
  while (_focusTraps.length) {
    const top = _focusTraps[_focusTraps.length - 1];
    if (top.containerEl.isConnected && top.containerEl.classList.contains('open')) return top;
    _focusTraps.pop();
  }
  return null;
}

/* Put focus inside an overlay: its close / primary button if it has one
   (the WAI-ARIA modal pattern: the least destructive next action), else
   its first control, else the overlay itself. */
function _focusInto(containerEl) {
  const focusable = _focusableIn(containerEl);
  if (focusable.length) {
    const preferred = containerEl.querySelector('.pm-btn.primary, [id$="-close"], button.icon-btn');
    (preferred || focusable[0]).focus({ preventScroll: true });
  } else {
    if (containerEl.tabIndex < 0) containerEl.tabIndex = -1;
    containerEl.focus({ preventScroll: true });
  }
}

/* One listener for all traps: Tab cycles inside the top overlay. */
document.addEventListener('keydown', e => {
  if (e.key !== 'Tab') return;
  const top = _topFocusTrap();
  if (!top) return;
  const containerEl = top.containerEl;
  // A photo or video opened on top keeps its own Tab order.
  const viewer = document.querySelector('#lightbox.open, #media-player.open');
  if (viewer && viewer !== containerEl && !containerEl.contains(viewer)) return;
  const focusable = _focusableIn(containerEl);
  if (focusable.length === 0) {
    // No tabbable controls inside — pin focus to the container itself
    // so Tab doesn't escape into the chat behind.
    e.preventDefault();
    if (containerEl.tabIndex < 0) containerEl.tabIndex = -1;
    containerEl.focus({ preventScroll: true });
    return;
  }
  const first  = focusable[0];
  const last   = focusable[focusable.length - 1];
  const active = document.activeElement;
  if (e.shiftKey) {
    // Backwards through the cycle: if at first OR focus has escaped
    // the container, jump to last.
    if (active === first || !containerEl.contains(active)) {
      e.preventDefault();
      last.focus();
    }
  } else {
    // Forwards: if at last OR focus has escaped, wrap to first.
    if (active === last || !containerEl.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }
}, true);

/* An overlay has opened (call after adding .open): it goes on top. Opening
   one that is already in the stack moves it to the top and keeps the place
   focus will go back to. */
function trapFocus(containerEl) {
  if (!containerEl) return;
  const at = _focusTraps.findIndex(tr => tr.containerEl === containerEl);
  const prevActiveEl = at >= 0 ? _focusTraps[at].prevActiveEl : document.activeElement;
  if (at >= 0) _focusTraps.splice(at, 1);
  _focusTraps.push({ containerEl, prevActiveEl });
  _focusInto(containerEl);
}

/* For panels re-rendered while open (Bookmarks, Memories): trap once —
   a re-render under a dialog must not pull the panel over the dialog. */
function holdFocusIn(el) {
  if (!_focusTraps.some(tr => tr.containerEl === el)) trapFocus(el);
}

/* An overlay is closing: release its own trap. If it was on top, focus goes
   back where it was before it opened, or — when that place is gone or
   behind the overlay now on top — into the overlay now on top. */
function releaseFocusFrom(el) {
  const at = _focusTraps.findIndex(tr => tr.containerEl === el);
  if (at < 0) return;
  const wasTop = at === _focusTraps.length - 1;
  const { prevActiveEl } = _focusTraps.splice(at, 1)[0];
  if (!wasTop) return;
  const under = _topFocusTrap();
  try {
    if (prevActiveEl && prevActiveEl.focus && prevActiveEl.isConnected &&
        (!under || under.containerEl.contains(prevActiveEl))) {
      prevActiveEl.focus({ preventScroll: true });
    } else if (under) {
      _focusInto(under.containerEl);
    }
  } catch (_) { /* prevActive removed from DOM — focus falls through to body, which is fine */ }
}

/* The chat is being closed (overlay reset): no overlay is left. */
function releaseAllFocusTraps() {
  const bottom = _focusTraps[0];
  _focusTraps.length = 0;
  try {
    if (bottom && bottom.prevActiveEl && bottom.prevActiveEl.isConnected) bottom.prevActiveEl.focus({ preventScroll: true });
  } catch (_) { /* nothing to give focus back to */ }
}

/* The manual (36): opens on the chapter it was left on in this visit, or
   on `chapter` when one is named. */
function openInfoModal(chapter) {
  showManualPage(chapter);
  $('info-modal').classList.add('open');
  trapFocus($('info-modal'));
}
function closeInfoModal() {
  releaseFocusFrom($('info-modal'));
  $('info-modal').classList.remove('open');
}
const heroInfoBtn = $('hero-info-btn');
if (heroInfoBtn) heroInfoBtn.addEventListener('click', openInfoModal);
const infoCloseBtn = $('info-close');
if (infoCloseBtn) infoCloseBtn.addEventListener('click', closeInfoModal);
const infoModalEl = $('info-modal');
if (infoModalEl) {
  infoModalEl.addEventListener('click', e => {
    if (e.target.id === 'info-modal') closeInfoModal();
  });
}
// Escape key closes whichever modal is uppermost. Existing keydown
// handlers (lightbox, gallery, etc.) already each manage their own
// Escape; we add this one for the info modal specifically.
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && infoModalEl && infoModalEl.classList.contains('open')) {
    closeInfoModal();
  }
});

/* ============================================================
   CENTRAL ESCAPE-KEY DISPATCHER

   Previously each overlay had its own document-level `keydown` handler
   that checked `$('foo').classList.contains('open')` and closed itself.
   When two overlays were open at once — e.g. user has the Gallery open
   and then clicks the Analytics button to open it on top — pressing Esc
   fired EVERY handler, cascading-closing both overlays on one tap. The
   user expected only the topmost to close.

   This handler runs in CAPTURE phase (before any of the per-overlay
   ones) and uses stopImmediatePropagation when it acts, so:

     - Only ONE overlay closes per Esc press.
     - The one that closes is the topmost by z-index (declared order
       below is highest-z first).
     - When no overlay is open, the event is left alone — so the
       chat search input's own Esc-to-clear handler still works.

   New overlays should be added to OVERLAY_PRIORITY in declared z-order.
   Each entry is [selector, closeFn]. Selectors are checked via
   classList.contains('open'); the close fn must be idempotent (called
   even if classList already lacks 'open' is a no-op). */
const OVERLAY_PRIORITY = [
  // Topmost first. The first entry whose element has `.open` wins.
  ['#cmdk',           () => closeCmdk()],
  ['#refresh-dropdown', () => closeHeaderMenu(true)],
  ['#msg-menu',       () => closeMsgMenu()],
  ['#corr-sheet',     () => closeCorrSheet()],
  ['#ai-modal',       () => closeAiCopy()],
  ['#cp-compare',     () => closeCopyCompare()],
  ['#copies-modal',   () => closeCopiesPanel()],
  ['#pdf-modal',      () => closeChatPdfModal()],
  ['#thread-drawer',  () => closeThreadDrawer()],
  ['#archive-modal',  () => closeArchiveModal()],
  ['#corr-modal',     () => closeCorrModal()],
  ['#media-player',   () => closeMediaPlayer()],
  ['#lightbox',       () => closeLightbox()],
  ['#user-switcher',  () => closeUserSwitcher()],
  ['#settings-modal', () => closeSettings()],
  ['#chat-chooser',   () => { if (state.messages.length) closeChatChooser(); }],
  ['#profile-modal',  () => closeProfileModal()],
  ['#day-panel',      () => closeDayPanel()],
  ['#info-modal',     () => closeInfoModal()],
  ['#bundle-gallery', () => closeBundleGallery()],
  ['#analytics',      () => closeAnalytics()],
  ['#bookmarks',      () => closeBookmarks()],
  ['#gallery',        () => closeGallery()],
];

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  // An inline editor inside an overlay (a bookmark's note) cancels itself on
  // Esc; the overlay stays open (2026-11-23: Esc there closed Bookmarks).
  if (e.target && e.target.closest && e.target.closest('[data-own-esc]')) return;
  for (const [sel, closeFn] of OVERLAY_PRIORITY) {
    const el = document.querySelector(sel);
    if (el && el.classList.contains('open')) {
      // stopImmediatePropagation cancels bubble-phase listeners too — so
      // the legacy per-overlay Esc handlers (still attached for safety)
      // won't fire on this keystroke. preventDefault avoids any browser
      // default behaviour bound to Esc.
      e.stopImmediatePropagation();
      e.preventDefault();
      try { closeFn(); }
      catch (err) { console.warn('[esc-dispatcher] close failed for', sel, err); }
      return;
    }
  }
  if (state.msgSelectMode && typeof exitMsgSelectMode === 'function') {
    e.stopImmediatePropagation();
    e.preventDefault();
    exitMsgSelectMode();
    return;
  }
  // No overlay open → let the event continue (chat search Esc-to-clear etc.).
}, true);  // capture phase — fires before any of the per-overlay handlers

/* ============================================================
   THE BACK BUTTON (2026-11-23, persona walk-through)

   On a phone, Back (Android's key, iPhone's swipe) left the page: the chat
   was gone and its files had to be picked again — a reader tapped a photo,
   went "back", and lost the conversation. Now every open layer (a photo,
   a panel, a dialog, a menu, the search results) is one step in the
   browser's history, and Back closes the top one — the same order as Esc
   (OVERLAY_PRIORITY, then the search panel). With only the chat open, Back
   goes to the chat list on a narrow screen (2026-11-25, option E); on a
   wide one, where the list is beside it, the first Back keeps the chat and
   says that a second one leaves.

   Steps are pushed, never taken back by the page itself: a layer closed
   another way (Esc, ✕) leaves its step, and the next layer to open reuses
   it instead of pushing. A Back that lands on such a spare step with no
   layer open counts as the chat's own Back. So the page never starts a
   history traversal of its own — one in flight cancelled a reload that
   came right after it (story suite). The only traversal is the reader's
   leaving. After a reload the steps already there are counted again.
   O(overlays) per change (17 selectors), batched to one check per task.
   ============================================================ */
let _histDepth = (history.state && typeof history.state.wv === 'number') ? history.state.wv : 0;
let _histQueued = false;
let _histLeaveUntil = 0;     // a second Back before this time leaves the viewer
let _histLayers = 0;         // open layers at the last check

function _openLayerCount() {
  let n = 0;
  for (const [sel] of OVERLAY_PRIORITY) { const el = document.querySelector(sel); if (el && el.classList.contains('open')) n++; }
  if (document.body.classList.contains('search-open')) n++;
  return n;
}
function _historyWanted() {
  return (document.body.classList.contains('chat-open') ? 1 : 0) + _openLayerCount();
}
function syncHistory() {
  _histQueued = false;
  const want = _historyWanted(), layers = _openLayerCount();
  if (layers > _histLayers) _histLeaveUntil = 0;   // something opened: "press again" starts over
  _histLayers = layers;
  try {
    while (_histDepth < want) history.pushState({ wv: ++_histDepth }, '');
  } catch (_) { /* a browser that refuses history changes: Back behaves as before */ }
}
function _queueHistorySync() {
  if (_histQueued) return;
  _histQueued = true;
  setTimeout(syncHistory, 0);
}
/* Back pressed (or Forward): close the top layer, or guard the chat. */
window.addEventListener('popstate', e => {
  const depth = (e.state && typeof e.state.wv === 'number') ? e.state.wv : 0;
  const forward = depth > _histDepth;
  _histDepth = depth;
  if (forward) { _queueHistorySync(); return; }   // Forward onto a spare step: nothing to reopen
  for (const [sel, closeFn] of OVERLAY_PRIORITY) {
    const el = document.querySelector(sel);
    if (el && el.classList.contains('open')) {
      try { closeFn(); } catch (err) { console.warn('[back] close failed for', sel, err); }
      _histLeaveUntil = 0;
      _queueHistorySync();
      return;
    }
  }
  if (document.body.classList.contains('search-open')) { closeSearchPanel(); _histLeaveUntil = 0; _queueHistorySync(); return; }
  // A narrow screen shows the chat instead of the list: Back goes to the
  // list, as in WhatsApp (option E step 1; the chat is one tap away again).
  if (document.body.classList.contains('chat-open') && innerWidth < 1000) { location.reload(); return; }
  if (document.body.classList.contains('chat-open') && Date.now() >= _histLeaveUntil) {
    _histLeaveUntil = Date.now() + 4000;
    showCorrToast(t('back.again'));
    _queueHistorySync();                    // keep a step for the chat
    return;
  }
  // Leaving: a second Back from the chat, or Back on the start page with
  // spare steps behind it. Go past every step this page pushed.
  _histLeaveUntil = 0;
  if (depth > 0) history.go(-depth - 1);
  else history.back();
});
/* Every layer opens and closes by its class; watch those, not each caller. */
(function watchLayers() {
  const mo = new MutationObserver(_queueHistorySync);
  for (const [sel] of OVERLAY_PRIORITY) { const el = document.querySelector(sel); if (el) mo.observe(el, { attributes: true, attributeFilter: ['class'] }); }
  mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
})();

/* ---------- Ctrl/Cmd+F → focus chat search ----------
   Hijacks the browser's built-in Find dialog. Justified because:
     1. Browser Find only sees the DOM that's rendered NOW. Our chat is
        windowed (~4500 of N messages at a time) — so browser Find would
        silently miss matches outside the current scroll window. Users
        would think their chat doesn't contain "X" when it does.
     2. The in-chat search has a trigram index, sender filters, type
        filters, jump-to-match navigation, and a side panel. It's the
        feature users actually want when they press Ctrl+F here.
   Only active once a chat is loaded (toolbar visible). On the landing
   page we let the browser handle Find normally. */
document.addEventListener('keydown', e => {
  // Only the F key with the platform modifier (Ctrl on Win/Linux, Cmd on Mac).
  // Bail on Ctrl+Shift+F so the browser's "Find in all tabs" / dev shortcuts
  // keep working.
  if (e.key !== 'f' && e.key !== 'F') return;
  if (e.shiftKey || e.altKey) return;
  const isMac = navigator.platform.toUpperCase().includes('MAC');
  if (!(isMac ? e.metaKey : e.ctrlKey)) return;
  // No chat loaded → let the browser handle it as usual.
  const toolbar = $('toolbar');
  if (!toolbar || toolbar.style.display === 'none') return;
  const input = $('search-input');
  if (!input) return;
  e.preventDefault();
  input.focus();
  input.select();  // pre-select existing query so user can overwrite quickly
});

/* ---------- Alt+Left / Alt+Right → step through jump history ---------- */
document.addEventListener('keydown', e => {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  if (!state.messages || !state.messages.length) return;
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) return;
  for (const [sel] of OVERLAY_PRIORITY) {
    const el = document.querySelector(sel);
    if (el && el.classList.contains('open')) return;
  }
  const acted = e.key === 'ArrowLeft'
    ? (typeof navHistoryBack === 'function' && navHistoryBack())
    : (typeof navHistoryForward === 'function' && navHistoryForward());
  if (acted) e.preventDefault();
});
