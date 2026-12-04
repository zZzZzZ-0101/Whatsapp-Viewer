/* ============================================================
   PAGES FOR SETTINGS AND THE MANUAL (2026-11-29, Lai: "don't lump the
   settings and the manual together — split them into pages like many
   manuals do; complete, humorous, easy to understand, systematic").

   One small "book" for both dialogs: a list of tabs (beside the pages on a
   computer, a row on top on a phone — CSS only) and one page shown at a
   time. ARIA tabs: the tab list is one Tab stop (roving tabindex); ↑ ↓ (or
   ← →), Home and End move between pages, as the manual's Keyboard chapter
   says. Each dialog opens where it was left in this visit. The manual adds
   ‹ Previous / Next › under every page, named after the chapter they lead to.
   Cost: O(pages) per page change (a dozen elements).
   ============================================================ */
const _books = new Map();          // dialog id → { root, tabs, pages, cur, onShow }
function _book(id) {
  let b = _books.get(id);
  if (b) return b;
  const root = $(id);
  const list = root.querySelector('.book-tabs');
  const tabs = [...list.querySelectorAll('.book-tab')];
  b = { root, list, tabs, pages: tabs.map(t => $(t.getAttribute('aria-controls'))), cur: -1, onShow: null };
  _books.set(id, b);
  list.addEventListener('click', e => {
    const tab = e.target.closest('.book-tab');
    if (tab) bookShow(id, tab.dataset.page);
  });
  list.addEventListener('keydown', e => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    let j = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') j = (i + 1) % tabs.length;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = tabs.length - 1;
    if (j < 0) return;
    e.preventDefault();
    e.stopPropagation();
    bookShow(id, tabs[j].dataset.page);
    tabs[j].focus();
  });
  for (const t of tabs) t.setAttribute('aria-selected', 'false');
  return b;
}
/* Show one page of a book (by its data-page name; an unknown name shows the
   first). The pages scroll back to their top; on a phone the tab row scrolls
   so the chosen tab is in sight. */
function bookShow(id, page) {
  const b = _book(id);
  let i = b.tabs.findIndex(t => t.dataset.page === page);
  if (i < 0) i = 0;
  const was = b.cur;
  b.tabs.forEach((t, k) => {
    const on = k === i;
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.tabIndex = on ? 0 : -1;
    t.classList.toggle('on', on);
    b.pages[k].hidden = !on;
  });
  b.cur = i;
  const scroller = b.root.querySelector('.book-pages');
  if (scroller) scroller.scrollTop = 0;
  const tab = b.tabs[i], l = b.list;
  if (l.scrollWidth > l.clientWidth + 1) {
    const x = tab.offsetLeft - l.offsetLeft;
    if (x < l.scrollLeft) l.scrollLeft = x - 8;
    else if (x + tab.offsetWidth > l.scrollLeft + l.clientWidth) l.scrollLeft = x + tab.offsetWidth - l.clientWidth + 8;
  }
  if (b.onShow) b.onShow(i);
  if (was >= 0 && was !== i) motionEnter(b.pages[i], i > was ? 1 : -1);   // the page slides in from its side
}
/* The page a book is on (its data-page name), or null before it opened. */
function bookPage(id) {
  const b = _books.get(id);
  return b && b.cur >= 0 ? b.tabs[b.cur].dataset.page : null;
}

/* ---- Settings ---- */
function showSettingsPage(page) {
  bookShow('settings-book', typeof page === 'string' ? page : (bookPage('settings-book') || 'reading'));
}
$('set-open-manual').addEventListener('click', () => { closeSettings(); openInfoModal(); });

/* ---- The manual ---- */
function _manualNav(i) {
  const b = _book('info-book'), last = b.tabs.length - 1;
  const name = k => b.tabs[k].querySelector('span').textContent;
  const prev = $('man-prev'), next = $('man-next');
  prev.hidden = i <= 0;
  next.hidden = i >= last;
  if (i > 0) prev.textContent = t('man.prev', { t: name(i - 1) });
  if (i < last) next.textContent = t('man.next', { t: name(i + 1) });
}
_book('info-book').onShow = _manualNav;
function showManualPage(page) {
  bookShow('info-book', typeof page === 'string' ? page : (bookPage('info-book') || 'welcome'));
}
$('man-prev').addEventListener('click', () => {
  const b = _book('info-book');
  if (b.cur > 0) bookShow('info-book', b.tabs[b.cur - 1].dataset.page);
  if ($('man-prev').hidden) b.tabs[b.cur].focus();     // the first chapter: the button just went away
});
$('man-next').addEventListener('click', () => {
  const b = _book('info-book');
  if (b.cur < b.tabs.length - 1) bookShow('info-book', b.tabs[b.cur + 1].dataset.page);
  // The button may have just been hidden (the last chapter): keep focus in the dialog.
  if ($('man-next').hidden) b.tabs[b.cur].focus();
});
/* After a language switch: Previous / Next name the chapters in the new language. */
function refreshBookLabels() {
  const b = _books.get('info-book');
  if (b && b.cur >= 0) _manualNav(b.cur);
}
