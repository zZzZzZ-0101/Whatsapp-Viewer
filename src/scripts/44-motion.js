/* ============================================================
   MOTION (2026-12-04). Lai: "include more transition features across the
   whole HTML". One switch, html[data-motion="on"], decides whether anything
   new moves: on unless the reader's device asks for reduced motion, and
   off in an automated browser (navigator.webdriver), so the thirty
   browser suites measure the page at rest — test:memedges X23 turns it on
   and checks the motion itself.

   Rules kept:
   - The DOM changes at once, every time. Motion is drawn on top of a
     change that has already happened (an entrance, a ghost of what left),
     so nothing waits on an animation and nothing reads a half state.
   - Nothing moves under the reader: the chat's own rows never animate.
   - The one View Transition is the theme: a circle of the new look grows
     from where the reader tapped (it needs the old picture first, so the
     change happens a frame later — only when motion is on).
   ============================================================ */
const _motionMQ = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
function motionOn() { return document.documentElement.dataset.motion === 'on'; }
function _motionSync() {
  const calm = (_motionMQ && _motionMQ.matches) || navigator.webdriver === true;
  document.documentElement.dataset.motion = calm ? 'off' : 'on';
}
_motionSync();
if (_motionMQ && _motionMQ.addEventListener) _motionMQ.addEventListener('change', _motionSync);

/* Plays an entrance on an element that has just been shown: dir 1 comes in
   from the right (forward), −1 from the left, 0 rises. Restarts if it was
   already playing. O(1). */
function motionEnter(el, dir) {
  if (!el || !motionOn()) return;
  el.classList.remove('mo-in', 'mo-fwd', 'mo-back');
  void el.offsetWidth;                          // restart the animation
  el.classList.add('mo-in', dir > 0 ? 'mo-fwd' : dir < 0 ? 'mo-back' : 'mo-up');
  el.addEventListener('animationend', function done(e) {
    if (e.target !== el) return;
    el.removeEventListener('animationend', done);
    el.classList.remove('mo-in', 'mo-fwd', 'mo-back', 'mo-up');
  });
}
/* A ghost of what is leaving: a copy of the element, pinned where it was,
   that slides and fades away above the new content, then is removed. The
   real element has already changed. O(size of the element's HTML). */
function motionGhost(el, dir, html) {
  if (!el || !motionOn() || !el.isConnected) return;
  const r = el.getBoundingClientRect(), host = el.offsetParent || document.body, hr = host.getBoundingClientRect();
  const g = document.createElement(el.tagName === 'SECTION' ? 'div' : el.tagName);
  g.className = el.className + ' mo-ghost ' + (dir > 0 ? 'mo-out-fwd' : 'mo-out-back');
  g.setAttribute('aria-hidden', 'true');
  g.inert = true;
  g.innerHTML = html;
  Object.assign(g.style, { position: 'absolute', left: (r.left - hr.left + host.scrollLeft) + 'px', top: (r.top - hr.top + host.scrollTop) + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0, pointerEvents: 'none' });
  host.appendChild(g);
  const end = () => g.remove();
  g.addEventListener('animationend', end, { once: true });
  setTimeout(end, 900);                         // never left behind
}
/* The theme reveal: fn() changes the look; with motion on and the View
   Transitions API there, a circle of the new look grows from (x, y). */
function motionReveal(fn, x, y) {
  if (!motionOn() || typeof document.startViewTransition !== 'function') { fn(); return; }
  const w = innerWidth, h = innerHeight;
  const cx = Number.isFinite(x) ? x : w / 2, cy = Number.isFinite(y) ? y : h / 2;
  const r = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
  let vt;
  const root = document.documentElement;
  root.classList.add('mo-theme');               // only this transition draws a circle (the lightbox has its own)
  try { vt = document.startViewTransition(fn); } catch (e) { root.classList.remove('mo-theme'); fn(); return; }
  vt.finished.finally(() => root.classList.remove('mo-theme'));
  vt.ready.then(() => {
    document.documentElement.animate({ clipPath: [`circle(0px at ${cx}px ${cy}px)`, `circle(${r}px at ${cx}px ${cy}px)`] },
      { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)', pseudoElement: '::view-transition-new(root)' });
  }).catch(() => {});
}
/* Numbers that count up to themselves when they come into view: every
   [data-mo-n] inside root. The final number is in aria-label from the start,
   and in the text at the end (or at once, with motion off). O(numbers). */
function motionCount(root) {
  const els = root ? root.querySelectorAll('[data-mo-n]') : [];
  for (const el of els) {
    const end = Number(el.dataset.moN), fmt = v => Math.round(v).toLocaleString();
    el.setAttribute('aria-label', fmt(end));
    if (!motionOn() || !Number.isFinite(end) || end < 10) { el.textContent = fmt(end); continue; }
    const t0 = performance.now(), dur = Math.min(1400, 600 + Math.log10(end) * 160);
    const step = now => {
      if (!el.isConnected) return;
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 4);
      el.textContent = fmt(end * e);
      if (p < 1) requestAnimationFrame(step);
    };
    el.textContent = '0';
    requestAnimationFrame(step);
  }
}
/* A cascade: the first few children of root rise in one after another
   (a page of Memories, the cards of a page). Each child loses the class
   when its own animation ends, so a later re-render does not replay it. */
function motionCascade(root, max) {
  if (!root || !motionOn()) return;
  let i = 0;
  for (const el of root.children) {
    if (i >= (max || 8)) break;
    el.style.setProperty('--mo-i', String(i++));
    el.classList.add('mo-rise');
    el.addEventListener('animationend', function done(e) { if (e.target === el) { el.classList.remove('mo-rise'); el.removeEventListener('animationend', done); } });
  }
}
/* Inner grid card stagger (Memories KPI tiles, chapters, months, OTD cards). */
function motionStagger(root, selector, max) {
  if (!root || !motionOn()) return;
  const items = root.querySelectorAll(selector);
  const limit = Math.min(items.length, max || 10);
  for (let i = 0; i < limit; i++) {
    const el = items[i];
    el.style.setProperty('--mo-i', String(i));
    el.classList.add('mo-card');
    el.addEventListener('animationend', function done(e) { if (e.target === el) { el.classList.remove('mo-card'); el.removeEventListener('animationend', done); } });
  }
}
