/* ============================================================
   FOCUS TRAP

   When a modal/panel opens, Tab and Shift+Tab cycle through ONLY the
   focusable elements inside that overlay — they no longer leak out
   into the chat behind. On close, focus is restored to whatever the
   user had focused before the overlay opened (e.g. the toolbar button
   that opened it), so keyboard users can reach the next thing without
   re-Tabbing from the page top.

   Single-trap design: only ONE trap is active at a time. Matches the
   Esc dispatcher's "topmost overlay wins" semantics — opening a new
   overlay implicitly releases the prior trap before installing its own.

   Wired into open / close pairs of:
     - settings modal     - info modal       - profile modal
     - chat chooser       - gallery panel
   Lightbox and media-player are skipped: they're transient and have
   no meaningful internal Tab order. Arrow keys handle their navigation.
   ============================================================ */
let _focusTrap = null;     // { containerEl, prevActiveEl, listener }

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

function trapFocus(containerEl) {
  if (!containerEl) return;
  // Release any prior trap first — keeps the single-trap invariant even
  // if a caller forgot to release before opening another overlay.
  releaseFocusTrap();
  const prev = document.activeElement;
  const listener = e => {
    if (e.key !== 'Tab') return;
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
  };
  document.addEventListener('keydown', listener, true);
  _focusTrap = { containerEl, prevActiveEl: prev, listener };
  // Anchor focus inside the container. Prefer the close button (least
  // destructive default — matches WAI-ARIA modal pattern: Esc/close
  // is the "expected next action" if the user does nothing).
  const focusable = _focusableIn(containerEl);
  if (focusable.length) {
    const preferred = containerEl.querySelector('.pm-btn.primary, [id$="-close"], button.icon-btn');
    (preferred || focusable[0]).focus({ preventScroll: true });
  } else {
    if (containerEl.tabIndex < 0) containerEl.tabIndex = -1;
    containerEl.focus({ preventScroll: true });
  }
}

/* For panels re-rendered while open (Bookmarks, Memories): trap once, and
   release only the trap that is theirs. */
function holdFocusIn(el) {
  if (!(_focusTrap && _focusTrap.containerEl === el)) trapFocus(el);
}
function releaseFocusFrom(el) {
  if (_focusTrap && _focusTrap.containerEl === el) releaseFocusTrap();
}

function releaseFocusTrap() {
  if (!_focusTrap) return;
  document.removeEventListener('keydown', _focusTrap.listener, true);
  const { prevActiveEl } = _focusTrap;
  _focusTrap = null;
  // Restore focus to whatever held it pre-open. The element may have
  // been removed (modal opened from a re-rendered list, etc.) — guard
  // both .isConnected and the focus() call itself.
  try {
    if (prevActiveEl && prevActiveEl.focus && prevActiveEl.isConnected) {
      prevActiveEl.focus({ preventScroll: true });
    }
  } catch (_) { /* prevActive removed from DOM — focus falls through to body, which is fine */ }
}

function openInfoModal() {
  $('info-modal').classList.add('open');
  trapFocus($('info-modal'));
}
function closeInfoModal() {
  releaseFocusTrap();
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
  ['#refresh-dropdown', () => closeHeaderMenu(true)],
  ['#msg-menu',       () => closeMsgMenu()],
  ['#corr-sheet',     () => closeCorrSheet()],
  ['#ai-modal',       () => closeAiCopy()],
  ['#pdf-modal',      () => closeChatPdfModal()],
  ['#corr-modal',     () => closeCorrModal()],
  ['#media-player',   () => closeMediaPlayer()],
  ['#lightbox',       () => closeLightbox()],
  ['#user-switcher',  () => closeUserSwitcher()],
  ['#settings-modal', () => closeSettings()],
  ['#chat-chooser',   () => { if (state.messages.length) closeChatChooser(); }],
  ['#profile-modal',  () => closeProfileModal()],
  ['#info-modal',     () => closeInfoModal()],
  ['#bundle-gallery', () => closeBundleGallery()],
  ['#analytics',      () => closeAnalytics()],
  ['#bookmarks',      () => closeBookmarks()],
  ['#gallery',        () => closeGallery()],
];

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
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
  // No overlay open → let the event continue (chat search Esc-to-clear etc.).
}, true);  // capture phase — fires before any of the per-overlay handlers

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

