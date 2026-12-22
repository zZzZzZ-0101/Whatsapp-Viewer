#!/usr/bin/env node
/* ============================================================
   The chaos user (real Chromium) — 2026-12-16.

   Lai: "stress testing要想出各种千奇百怪的agents来stress test". An impatient,
   careless, odd reader, driven only through real input (Playwright mouse,
   keyboard, wheel, touch; the only shortcut is a file drop, which no browser
   lets a script fake from the OS), on synthetic chats (Chinese + English, one
   message … 123k, a group, photos):

     click anything visible (single / double / triple / right), click blind
     coordinates, mash keys (every shortcut in the manual + letters + emoji),
     Esc spam, Ctrl+K with garbage, drag the timeline (also while Memories is
     built), absurd wheel flicks, open Memories and switch its pages faster than
     they render, ✕-hide words and undo, 📌 pin, hide everything, drop another
     chat while the Worker runs, drop the same chat twice, resize desktop ↔
     phone mid-render, rotate, switch language and theme mid-render, Back spam,
     long-press, paste 100k characters into search, run the lightbox off its
     end, print (stubbed), go offline and online.

   After every burst:
     I1 no page error, unhandled rejection or console error
     I2 no network request (every page of the context is routed)
     I3 the main thread was never blocked > 2 s (heartbeat + long tasks)
     I4 the page answers and the DOM queue drains
     I5 render window: messageEls[i] non-null ⟺ renderStartIdx ≤ i < renderEndIdx
     I6 nothing straddles the left / right edge of the screen (after clipping)
     I7 after Esc, focus is on something visible and not inside a closed layer
     I8 an open chat with nothing over it is not blank
   At the end of each scenario:
     I9 Memories shows the same Our words, and the engine the same most-said
        list, as a fresh read of the same chat with the same hides.

   When an invariant breaks, the actions since the scenario began are cut down
   by delta debugging (ddmin, fresh page per try) and printed; a minimal
   sequence is then kept in REGRESSIONS below and replayed on every run.

   Usage: node tests/e2e/chaos.mjs [--seed N] [--long] [--only name] [--no-min]
   Default ≤ 5 min; --long ≈ 30 min (more bursts, the 123k chat).
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { activeBrowser, VIEWER, makeChecker, windowState } from './harness.mjs';
import { generatePrimaryGold, generateWordTruth, generatePlantedGroupChat } from '../gen-memory-gold.mjs';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const LONG = argv.includes('--long'), NO_MIN = argv.includes('--no-min'), ONLY = arg('only', '');
const SEED = +arg('seed', '20261216');
console.log(`chaos: seed ${SEED}${LONG ? ' (long)' : ''}`);

const mulberry32 = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hash = (...xs) => { let h = 2166136261; for (const c of xs.join('|')) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

/* ---------------------------------------------------------------- chats */
const DESKTOP = { width: 1280, height: 860 }, PHONE = { width: 390, height: 844 };
const SIZES = [DESKTOP, PHONE, { width: 844, height: 390 }, { width: 820, height: 1180 }, { width: 360, height: 640 }, { width: 1920, height: 1080 }];
const gold = generatePrimaryGold().text, truth = generateWordTruth().text, group = generatePlantedGroupChat().text;
const oneMsg = '[1/2/2025, 9:15:00 AM] Mei Ling: 你好 hello 😊\n';
const fx = (n, media) => {
  const dir = path.resolve(`tests/out/fx-chaos-${n}`);
  if (!fs.existsSync(dir + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', dir, '--messages', String(n), '--media', String(media)], { stdio: 'ignore' });
  return dir;
};
const textFile = t => [{ name: '_chat.txt', data: Buffer.from(t, 'utf8') }];
const dirFiles = dir => fs.readdirSync(dir).filter(n => fs.statSync(path.join(dir, n)).isFile()).map(n => ({ name: n, data: fs.readFileSync(path.join(dir, n)) }));

/* ------------------------------------------------------------ the page */
const browser = await activeBrowser.launch({ args: ['--js-flags=--expose-gc'] });
const INIT = () => {
  const m = window.__chaos = { maxGap: 0, last: performance.now(), longMax: 0, printed: 0 };
  setInterval(() => { const n = performance.now(); m.maxGap = Math.max(m.maxGap, n - m.last); m.last = n; }, 50);
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) m.longMax = Math.max(m.longMax, e.duration); }).observe({ type: 'longtask' }); } catch (_) { /* no API */ }
  window.print = () => { m.printed++; };
  window.addEventListener('unhandledrejection', e => console.error('unhandledrejection: ' + (e.reason && e.reason.stack || e.reason)));
};

async function openPage(sc) {
  const context = await browser.newContext({ viewport: sc.viewport, hasTouch: !!sc.touch, isMobile: false });
  const net = [], errors = [], opened = [];
  let main = null;
  // A link in the chat opens in a new tab when the reader clicks it (target=_blank, "opens outside"):
  // the reader's own choice, counted apart. Anything else that reaches the network breaks I2.
  context.on('page', p => { if (main && p !== main) p.close().catch(() => {}); });
  await context.route('**/*', route => {
    const req = route.request(), u = req.url();
    if (u.startsWith('file:') || u.startsWith('blob:') || u.startsWith('data:')) return route.continue();
    let fromTab = null; try { fromTab = req.frame().page(); } catch (_) { /* no frame */ }
    if (req.isNavigationRequest() && main && fromTab !== main) opened.push(u);           // a new tab (its frame may be gone already)
    else net.push(u + (process.env.CHAOS_DEBUG ? ` [${req.resourceType()} nav=${req.isNavigationRequest()} main=${fromTab === main} url=${main && main.url().slice(0, 30)}]` : ''));
    return route.abort();
  });
  await context.addInitScript(INIT);
  const page = main = await context.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + String(e && e.message || e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
  page.on('dialog', d => d.dismiss().catch(() => {}));
  await page.goto(pathToFileURL(VIEWER).href);
  const cx = { sc, context, page, net, errors, opened, cdp: null };
  await openChat(cx);
  return cx;
}
async function openChat(cx) {
  const { sc, page } = cx;
  if (sc.early && !cx.opened0) {                                    // no waiting: the chaos starts while the chat is still read
    cx.opened0 = true;
    if (sc.chat) await drop(page, textFile(sc.chat)); else await page.setInputFiles('#in-folder', sc.dir);
    return;
  }
  if (sc.chat) { await dropAndWait(cx, textFile(sc.chat)); }
  else if (sc.dir) { await page.setInputFiles('#in-folder', sc.dir); await waitChat(page); }
  await page.evaluate(() => { const b = document.querySelector('.who-note .who-btn'); if (b) b.click(); });
}
async function dropAndWait(cx, files) { await drop(cx.page, files); await waitChat(cx.page); }
async function drop(page, files) {
  const payload = files.map(f => ({ name: f.name, b64: f.data.toString('base64') }));
  await page.evaluate(payload => {
    const dt = new DataTransfer();
    for (const f of payload) { const bin = atob(f.b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); dt.items.add(new File([u], f.name)); }
    document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, payload);
}
async function waitChat(page) {
  await page.waitForFunction(() => state.messages.length > 0 && !document.getElementById('loading'), null, { timeout: 240000 });
  await settle(page);
}
const settle = async (page, ms = 300) => {
  await page.waitForFunction(() => { try { return !isDomBusy(); } catch (_) { return true; } }, null, { timeout: 20000 }).catch(() => {});
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
  await page.waitForTimeout(ms);
};

/* -------------------------------------------------------------- input */
const KEYS = ['Escape', 'Enter', 'Shift+Enter', 'Tab', 'Shift+Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageDown', 'PageUp', 'Space',
  'f', 'F', 'b', 'B', 'Alt+ArrowLeft', 'Alt+ArrowRight', 'Control+f', 'Control+k', '+', '-', '0', 'r', 'i', 'Delete', 'Backspace', 'x', 'q', '1', '/', '?'];
const GARBAGE = ['2024-02-29', '去年今天', 'hello', 'ok', '谢谢', '😂😂😂', '👩‍👩‍👧‍👦', '🇸🇬', 'a'.repeat(300), '<img src=x onerror=alert(1)>', '%%%', '   ', '‮evil', '红糖姜茶', 'settings', '设置', 'night', '13/13/2013', '∞', 'zzzz'];
async function targets(page, scope) {
  return page.evaluate(scope => {
    const root = scope ? document.querySelector(scope) : document;
    if (!root) return [];
    const out = [], vw = innerWidth, vh = innerHeight;
    for (const el of root.querySelectorAll('button, [role=button], [role=tab], a[href], input:not([type=file]):not([type=hidden]), select, summary, label, .msg-row, rect[data-mem-day], .gal-clickable, [data-mem-go], [data-mem-day]')) {
      const b = el.getBoundingClientRect();
      if (b.width < 2 || b.height < 2) continue;
      const x = b.left + b.width / 2, y = b.top + b.height / 2;
      if (x < 1 || y < 1 || x > vw - 1 || y > vh - 1) continue;
      const hit = document.elementFromPoint(x, y);
      if (!hit || !(el === hit || el.contains(hit))) continue;     // what a click there would really hit
      const cls = el.getAttribute('class') || '';
      out.push([Math.round(x), Math.round(y), (el.id ? '#' + el.id : el.tagName.toLowerCase() + (cls ? '.' + cls.split(/\s+/)[0] : '')).slice(0, 40)]);
    }
    return out;
  }, scope || null).catch(() => []);
}
const pick = (r, a) => a[Math.floor(r() * a.length)];
async function clickAt(cx, x, y, kind = 'click') {
  const p = cx.page;
  if (kind === 'tap' && cx.sc.touch) return p.touchscreen.tap(x, y);
  if (kind === 'double') return p.mouse.dblclick(x, y);
  if (kind === 'triple') return p.mouse.click(x, y, { clickCount: 3 });
  if (kind === 'right') return p.mouse.click(x, y, { button: 'right' });
  return p.mouse.click(x, y);
}
async function clickSel(cx, sel) {
  const b = await cx.page.locator(sel).first().boundingBox().catch(() => null);
  if (!b || b.width < 1) return false;
  await clickAt(cx, b.x + b.width / 2, b.y + b.height / 2, cx.sc.touch ? 'tap' : 'click');
  return true;
}
async function cdp(cx) { if (!cx.cdp) cx.cdp = await cx.context.newCDPSession(cx.page); return cx.cdp; }
async function longPress(cx, x, y, ms) {
  if (cx.sc.touch) {
    const s = await cdp(cx);
    await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await cx.page.waitForTimeout(ms);
    await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await cx.page.mouse.move(x, y); await cx.page.mouse.down(); await cx.page.waitForTimeout(ms); await cx.page.mouse.up();
  }
}

/* -------------------------------------------------------------- actions */
const A = {
  async clickAny(cx, r) {
    for (let k = 1 + Math.floor(r() * 4); k > 0; k--) {
      const t = await targets(cx.page);
      if (!t.length) return;
      const [x, y] = pick(r, t);
      await clickAt(cx, x, y, pick(r, cx.sc.touch ? ['tap', 'tap', 'click', 'double'] : ['click', 'click', 'click', 'double', 'triple', 'right']));
      if (r() < 0.5) await cx.page.waitForTimeout(Math.floor(r() * 200));
    }
  },
  async clickBlind(cx, r) {
    const v = cx.page.viewportSize();
    for (let k = 1 + Math.floor(r() * 5); k > 0; k--) await clickAt(cx, Math.floor(r() * v.width), Math.floor(r() * v.height), cx.sc.touch ? 'tap' : 'click');
  },
  async keys(cx, r) {
    for (let k = 3 + Math.floor(r() * 12); k > 0; k--) { await cx.page.keyboard.press(pick(r, KEYS)); if (r() < 0.4) await cx.page.waitForTimeout(Math.floor(r() * 60)); }
  },
  async escSpam(cx, r) { for (let k = 3 + Math.floor(r() * 8); k > 0; k--) { await cx.page.keyboard.press('Escape'); await cx.page.waitForTimeout(Math.floor(r() * 30)); } },
  async cmdk(cx, r) {
    await cx.page.keyboard.press('Control+k');
    await cx.page.keyboard.insertText(pick(r, GARBAGE));
    for (let k = Math.floor(r() * 4); k > 0; k--) await cx.page.keyboard.press(pick(r, ['ArrowDown', 'ArrowUp', 'Enter', 'Backspace']));
    if (r() < 0.5) await cx.page.keyboard.press('Enter');
  },
  async drag(cx, r) {
    const b = await cx.page.locator('#tl-slider').boundingBox().catch(() => null);
    if (!b || b.width < 10) return;
    const y = b.y + b.height / 2, x = f => b.x + 4 + f * (b.width - 8);
    await cx.page.mouse.move(x(r()), y); await cx.page.mouse.down();
    for (let k = 10 + Math.floor(r() * 50); k > 0; k--) { await cx.page.mouse.move(x(r() * 1.1 - 0.05), y); if (r() < 0.3) await cx.page.waitForTimeout(Math.floor(r() * 8)); }
    await cx.page.mouse.up();
  },
  async wheel(cx, r) {
    const b = await cx.page.locator('#chat-area').boundingBox().catch(() => null);
    const v = cx.page.viewportSize();
    await cx.page.mouse.move(b ? b.x + b.width / 2 : v.width / 2, b ? b.y + b.height / 2 : v.height / 2);
    const d = r() < 0.5 ? -1 : 1;
    for (let k = 10 + Math.floor(r() * 40); k > 0; k--) { await cx.page.mouse.wheel(0, d * (2000 + Math.floor(r() * 48000))); if (r() < 0.5) await cx.page.waitForTimeout(Math.floor(r() * 6)); }
  },
  async memories(cx, r) {
    if (!(await cx.page.evaluate(() => !!document.getElementById('analytics')?.classList.contains('open')))) await clickSel(cx, '#analytics-btn');
    for (let k = 2 + Math.floor(r() * 7); k > 0; k--) {
      const t = await targets(cx.page, '#mem-nav');
      if (!t.length) { await cx.page.waitForTimeout(40); continue; }
      const [x, y] = pick(r, t); await clickAt(cx, x, y, cx.sc.touch ? 'tap' : 'click');
      await cx.page.waitForTimeout(Math.floor(r() * 40));
    }
  },
  async memClicks(cx, r) {
    if (!(await cx.page.evaluate(() => !!document.getElementById('analytics')?.classList.contains('open')))) return A.memories(cx, r);
    for (let k = 1 + Math.floor(r() * 5); k > 0; k--) {
      const t = await targets(cx.page, '#analytics');
      if (!t.length) return;
      const [x, y] = pick(r, t); await clickAt(cx, x, y, cx.sc.touch ? 'tap' : 'click');
      await cx.page.waitForTimeout(Math.floor(r() * 120));
    }
  },
  async hide(cx, r) {
    for (let k = 1 + Math.floor(r() * 5); k > 0; k--) {
      const xs = await cx.page.$$('[data-mem-hide-word], [data-mem-hide-idx], [data-mem-hide-day]');
      if (!xs.length) { await A.memories(cx, r); continue; }
      const el = xs[Math.floor(r() * xs.length)];
      const b = await el.boundingBox().catch(() => null);
      if (b) await clickAt(cx, b.x + b.width / 2, b.y + b.height / 2, cx.sc.touch ? 'tap' : 'click');
      if (r() < 0.5) await clickSel(cx, '.corr-toast-undo');
    }
  },
  async hideAll(cx, r) {
    await A.memories(cx, r);
    for (let k = 0; k < 40; k++) {
      const b = await cx.page.locator('[data-mem-hide-word]').first().boundingBox().catch(() => null);
      if (!b) break;
      await clickAt(cx, b.x + b.width / 2, b.y + b.height / 2, cx.sc.touch ? 'tap' : 'click');
      if (r() < 0.2) await cx.page.waitForTimeout(20);
    }
  },
  async pin(cx, r) {
    const xs = await cx.page.$$('[data-mem-pin]');
    if (!xs.length) return A.memories(cx, r);
    for (let k = 1 + Math.floor(r() * 3); k > 0; k--) {
      const b = await xs[Math.floor(r() * xs.length)].boundingBox().catch(() => null);
      if (b) await clickAt(cx, b.x + b.width / 2, b.y + b.height / 2);
    }
  },
  async resize(cx, r) {
    const v = cx.page.viewportSize();
    const to = r() < 0.3 ? { width: v.height, height: v.width } : pick(r, SIZES);   // rotate, or another screen
    await cx.page.setViewportSize(to);
    if (r() < 0.5) { await cx.page.waitForTimeout(Math.floor(r() * 50)); await cx.page.setViewportSize(pick(r, SIZES)); }
  },
  async lang(cx, r) { for (let k = 1 + Math.floor(r() * 3); k > 0; k--) { if (!(await clickSel(cx, '#lang-btn'))) return; await cx.page.waitForTimeout(Math.floor(r() * 50)); } },
  async theme(cx, r) {
    if (!(await clickSel(cx, '#refresh-menu-btn'))) return;
    await cx.page.waitForTimeout(80);
    if (!(await clickSel(cx, '#refresh-dropdown [data-proxy="settings-btn"]'))) return;
    await cx.page.waitForTimeout(120);
    for (let k = 2 + Math.floor(r() * 5); k > 0; k--) {
      const t = await targets(cx.page, '#settings-modal');
      if (!t.length) break;
      const [x, y] = pick(r, t); await clickAt(cx, x, y);
    }
  },
  async back(cx, r) {
    for (let k = 1 + Math.floor(r() * 6); k > 0; k--) {
      await cx.page.goBack({ timeout: 2000, waitUntil: 'commit' }).catch(() => null);
      if (!cx.page.url().startsWith('file:')) {                       // Back past the first page leaves the app, as it should:
        cx.leftApp = (cx.leftApp || 0) + 1;                            // come back the way a reader does, and open the chat again
        await cx.page.goto(pathToFileURL(VIEWER).href);
        await openChat(cx);
        return;
      }
      await cx.page.waitForTimeout(Math.floor(r() * 40));
    }
  },
  async longPress(cx, r) {
    const t = await targets(cx.page);
    if (!t.length) return;
    const [x, y] = pick(r, t.filter(([, , n]) => /msg-row/.test(n)).concat(t).slice(0, 40));
    await longPress(cx, x, y, 500 + Math.floor(r() * 500));
  },
  async pasteHuge(cx, r) {
    if (!(await clickSel(cx, '#search-input'))) await cx.page.keyboard.press('Control+f');
    const unit = pick(r, ['红糖姜茶 ', 'ok ', '😂', 'needle ', 'a']);
    await cx.page.keyboard.insertText(unit.repeat(Math.ceil(100000 / unit.length)).slice(0, 100000));
    for (let k = Math.floor(r() * 3); k > 0; k--) await cx.page.keyboard.press('Enter');
    await cx.page.waitForTimeout(100);
    if (r() < 0.6) { await cx.page.keyboard.press('Control+a'); await cx.page.keyboard.press('Delete'); }
  },
  async lightbox(cx, r) {
    if (!(await clickSel(cx, '#gallery-btn'))) return;
    await cx.page.waitForTimeout(200);
    const tiles = await cx.page.$$('#gal-body .gal-clickable');
    if (tiles.length) { const b = await tiles[Math.floor(r() * Math.min(30, tiles.length))].boundingBox().catch(() => null); if (b) await clickAt(cx, b.x + b.width / 2, b.y + b.height / 2); }
    await cx.page.waitForTimeout(150);
    const dirn = r() < 0.5 ? 'ArrowRight' : 'ArrowLeft';
    for (let k = 5 + Math.floor(r() * 60); k > 0; k--) await cx.page.keyboard.press(r() < 0.85 ? dirn : pick(r, ['+', '-', '0', 'r', 'i']));
    const v = cx.page.viewportSize();
    for (let k = Math.floor(r() * 4); k > 0; k--) {               // swipe off the end
      const s = r() < 0.5 ? 1 : -1;
      await cx.page.mouse.move(v.width / 2 + s * 150, v.height / 2); await cx.page.mouse.down();
      await cx.page.mouse.move(v.width / 2 - s * 250, v.height / 2, { steps: 6 }); await cx.page.mouse.up();
    }
  },
  async print(cx, r) {
    await A.memories(cx, r);
    const t = await targets(cx.page, '#mem-nav');
    const keep = t.filter(([, , n]) => n.includes('mem-nav-btn'));
    if (keep.length) await clickAt(cx, ...keep[keep.length - 1].slice(0, 2));
    await cx.page.waitForTimeout(150);
    await clickSel(cx, '#mem-keep-print');
  },
  async offline(cx, r) { cx.off = !cx.off; await cx.context.setOffline(cx.off); if (r() < 0.5) { await cx.page.waitForTimeout(50); cx.off = false; await cx.context.setOffline(false); } },
  async readerKeys(cx, r) { for (let k = 2 + Math.floor(r() * 6); k > 0; k--) await cx.page.keyboard.press(pick(r, ['b', 'B', 'f', 'Alt+ArrowLeft', 'Alt+ArrowRight', 'Home', 'End'])); },
  async secondChat(cx, r) { await drop(cx.page, textFile(pick(r, [truth, group, oneMsg, gold]))); if (r() < 0.5) await cx.page.waitForTimeout(Math.floor(r() * 400)); },
  async sameChat(cx, r) {
    const f = cx.sc.chat ? textFile(cx.sc.chat) : dirFiles(cx.sc.dir);
    await drop(cx.page, f); if (r() < 0.5) await drop(cx.page, f);
  },
  async memThenDrop(cx, r) {                                         // the Worker is reading this chat; another one arrives
    await A.memories(cx, r);
    await drop(cx.page, textFile(pick(r, [truth, group, gold])));
    if (r() < 0.5) await A.memories(cx, r);
  },
  async dragWhileMemories(cx, r) { await A.memories(cx, r); await cx.page.keyboard.press('Escape'); await A.drag(cx, r); },
};
const W = { clickAny: 14, clickBlind: 5, keys: 9, escSpam: 4, cmdk: 5, drag: 8, wheel: 6, memories: 9, memClicks: 9, hide: 6, hideAll: 1, pin: 2, resize: 4, lang: 3, theme: 2, back: 3,
  longPress: 2, pasteHuge: 1, lightbox: 3, print: 1, offline: 1, readerKeys: 3, secondChat: 1, sameChat: 1, memThenDrop: 1, dragWhileMemories: 3 };

/* ---------------------------------------------------------- invariants */
async function snapshotChecks(cx) {
  const bad = [];
  const page = cx.page;
  await page.waitForLoadState('load').catch(() => {});
  if (!page.url().startsWith('file:') || !(await page.evaluate(() => typeof state !== 'undefined').catch(() => false))) {
    cx.leftApp = (cx.leftApp || 0) + 1;                               // a late Back left the app: return and reopen
    await page.goto(pathToFileURL(VIEWER).href);
    await openChat(cx);
  }
  const answered = await Promise.race([page.evaluate(() => 1).then(() => true), new Promise(r => setTimeout(() => r(false), 5000))]);
  if (!answered) return ['I4 the page did not answer within 5 s'];
  const drained = await page.waitForFunction(() => { try { return !isDomBusy(); } catch (_) { return true; } }, null, { timeout: 20000 }).then(() => true).catch(() => false);
  if (!drained) bad.push('I4 the DOM queue was still busy after 20 s');
  await settle(page, 450);
  if (cx.errors.length > cx.errSeen) { bad.push('I1 ' + cx.errors.slice(cx.errSeen, cx.errSeen + 3).join(' | ')); cx.errSeen = cx.errors.length; }
  if (cx.net.length) bad.push('I2 network: ' + cx.net.slice(0, 3).join(', '));
  const mon = await page.evaluate(() => { const m = window.__chaos, o = { gap: Math.round(m.maxGap), long: Math.round(m.longMax) }; m.maxGap = 0; m.longMax = 0; return o; });
  if (mon.gap > 2000 || mon.long > 2000) bad.push(`I3 main thread blocked: heartbeat gap ${mon.gap} ms, long task ${mon.long} ms`);
  const w = await windowState(page).catch(() => null);
  if (w && (w.refOutside || w.refMissingInside || w.detachedInside)) bad.push(`I5 render window [${w.start},${w.end}) outside=${w.refOutside} missing=${w.refMissingInside} detached=${w.detachedInside}`);
  const edge = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth, out = [];
    if (document.documentElement.scrollWidth > vw + 1) out.push(`page ${document.documentElement.scrollWidth}px wide in ${vw}px`);
    for (const el of document.querySelectorAll('button, [role=button], [role=tab], input:not([type=hidden]), select, .icon-btn')) {
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const b = el.getBoundingClientRect();
      if (b.width < 1 || b.height < 1) continue;
      let L = b.left, R = b.right, T = b.top, B = b.bottom;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible' || cs.clipPath !== 'none') {
          const pb = p.getBoundingClientRect(); L = Math.max(L, pb.left); R = Math.min(R, pb.right); T = Math.max(T, pb.top); B = Math.min(B, pb.bottom);
        }
      }
      if (R - L < 1 || B - T < 1) continue;                                // clipped away
      if ((L < -1 && R > 0) || (R > vw + 1 && L < vw)) out.push(`${el.id ? '#' + el.id : el.tagName + '.' + (el.getAttribute('class') || '').split(' ')[0]} [${Math.round(L)}, ${Math.round(R)}] in ${vw}px`);
      if (out.length > 3) break;
    }
    return out;
  });
  if (edge.length) bad.push('I6 over the screen edge: ' + edge.join('; '));
  return bad;
}
async function escapeChecks(cx) {
  const bad = [];
  const page = cx.page;
  for (let k = 0; k < 10; k++) {
    const n = await page.evaluate(() => { try { return _openLayerCount() + (document.body.classList.contains('immersive') ? 1 : 0); } catch (_) { return 0; } });
    if (!n) break;
    await page.keyboard.press('Escape'); await page.waitForTimeout(90);
  }
  await settle(page, 300);
  const f = await page.evaluate(() => {
    const a = document.activeElement;
    if (!a || a === document.body || a === document.documentElement) return null;
    const d = (a.id ? '#' + a.id : a.tagName + '.' + (a.getAttribute('class') || '').split(' ')[0]);
    if (a.closest('[inert], [aria-hidden="true"]')) return 'focus inside a hidden layer: ' + d;
    if (!a.checkVisibility({ visibilityProperty: true })) return 'focus on something invisible: ' + d;
    for (const [sel] of OVERLAY_PRIORITY) { const o = document.querySelector(sel); if (o && o.contains(a) && !o.classList.contains('open')) return `focus inside closed ${sel}: ${d}`; }
    return null;
  });
  if (f) bad.push('I7 ' + f);
  const blank = await page.evaluate(() => {
    if (!state.messages.length || !document.body.classList.contains('chat-open') || _openLayerCount()) return null;
    const ca = state.chatArea; if (!ca || ca.clientHeight < 40) return null;
    const r = ca.getBoundingClientRect();
    for (const row of ca.querySelectorAll('.msg-row[data-msg-idx]')) { const b = row.getBoundingClientRect(); if (b.bottom > r.top && b.top < r.bottom && b.height > 0) return null; }
    return `blank chat: window [${state.renderStartIdx},${state.renderEndIdx}) scroll ${Math.round(ca.scrollTop)}/${ca.scrollHeight}`;
  });
  if (blank) bad.push('I8 ' + blank);
  return bad;
}
/* I9: what Memories shows now = a fresh read of the same chat with the same hides. */
async function memoriesConsistent(cx) {
  const page = cx.page;
  if (!(await page.evaluate(() => state.messages.length > 0 && document.body.classList.contains('chat-open')))) return [];
  const read = async () => {
    await page.evaluate(() => { if (!document.getElementById('analytics').classList.contains('open')) openAnalytics('words'); else { _mem.page = 'words'; refreshAnalyticsBody(); } });
    await page.evaluate(() => { _mem.wordsTab = 'all'; _mem.wordsLang = 'all'; });
    await page.waitForFunction(() => typeof memCoreReady === 'function' && memCoreReady() && !document.getElementById('mem-progress'), null, { timeout: 120000 }).catch(() => {});
    await page.evaluate(() => refreshAnalyticsBody());
    await settle(page, 200);
    return page.evaluate(() => {
      const v = memCoreReady();
      return {
        shown: [...document.querySelectorAll('#an-body .mem-phrase')].map(b => b.textContent).slice(0, 40),
        said: v ? v.words({ k: 40 }).map(w => `${w.head}:${w.count}`) : null,
        hides: [...(hiddenWords() || [])].sort(),
        debug: `gen=${dataGen()} waiting=${_mem.waiting} job=${!!_mem.job}/${_mem.jobGen} words=${!!_mem.words}/${_mem.wordsGen} err=${_mem.wordsError} mcReady=${!!memCoreReady()} mcJob=${!!_mc.job}/${_mc.jobGen} page=${_mem.page} tab=${_mem.wordsTab} lang=${_mem.wordsLang} body=${document.getElementById('an-body').innerText.slice(0, 300).replace(/\s+/g, ' ')}`,
      };
    });
  };
  const a = await read();
  await page.evaluate(() => { closeAnalytics(); resetMemories(); });
  const b = await read();
  await page.evaluate(() => closeAnalytics());
  if (process.env.CHAOS_DEBUG) console.log('  I9 first read:', a.debug, '\n  I9 fresh read:', b.debug);
  const bad = [];
  if (JSON.stringify(a.hides) !== JSON.stringify(b.hides)) bad.push('I9 hides changed between reads');
  if (JSON.stringify(a.shown) !== JSON.stringify(b.shown)) bad.push(`I9 Our words differ from a fresh read: ${JSON.stringify(a.shown.slice(0, 8))} vs ${JSON.stringify(b.shown.slice(0, 8))}`);
  if (JSON.stringify(a.said) !== JSON.stringify(b.said)) bad.push(`I9 most-said list differs from a fresh read: ${JSON.stringify((a.said || []).slice(0, 6))} vs ${JSON.stringify((b.said || []).slice(0, 6))}`);
  return bad;
}

/* ------------------------------------------------------------ scenarios */
const SCENARIOS = [
  { name: 'zh-en couple', chat: gold, viewport: DESKTOP, bursts: 5 },
  { name: 'one message', chat: oneMsg, viewport: PHONE, touch: true, bursts: 3 },
  { name: 'group of five', chat: group, viewport: PHONE, touch: true, bursts: 4 },
  { name: 'photos 8k', dir: fx(8000, 300), viewport: DESKTOP, bursts: 4 },
  { name: 'known words, tablet', chat: truth, viewport: { width: 820, height: 1180 }, touch: true, bursts: 3 },
  { name: 'too early', dir: fx(30000, 200), early: true, viewport: DESKTOP, bursts: 3 },
];
if (LONG) {
  for (const s of SCENARIOS) s.bursts *= 4;
  SCENARIOS.push({ name: 'photos 123k', dir: fx(123000, 4000), viewport: DESKTOP, bursts: 12 });
}
const weights = Object.entries(W);
const totalW = weights.reduce((s, [, w]) => s + w, 0);
const chooseAction = r => { let x = r() * totalW; for (const [n, w] of weights) { if ((x -= w) < 0) return n; } return weights[0][0]; };

async function runActions(cx, actions) {
  for (const act of actions) {
    try { await A[act.a](cx, mulberry32(act.s)); }
    catch (e) { const m = String(e && e.message || e); if (!/Target (page|closed)|has been closed/.test(m)) cx.actionErrors.push(`${act.a}: ${m.split('\n')[0].slice(0, 160)}`); }
  }
}
const fmt = acts => acts.map((a, i) => (i && a.b !== acts[i - 1].b ? '| ' : '') + `${a.a}#${a.s}`).join(' ');

/* Replay `actions` on a fresh page: which invariant classes break? */
async function replay(sc, actions) {
  const cx = await openPage(sc); cx.errSeen = 0; cx.actionErrors = [];
  // Bursts as they ran, with the same checks (and their Esc presses) between them.
  const bad = [];
  for (let i = 0; i < actions.length;) {
    let j = i; while (j < actions.length && actions[j].b === actions[i].b) j++;
    await runActions(cx, actions.slice(i, j));
    bad.push(...await snapshotChecks(cx), ...await escapeChecks(cx));
    i = j;
  }
  bad.push(...await memoriesConsistent(cx).catch(e => [`I9 could not compare: ${String(e.message || e).slice(0, 120)}`]));
  await cx.context.close();
  return bad;
}
async function ddmin(sc, actions, cls) {
  let tries = 0;
  const fails = async sub => { tries++; const bad = await replay(sc, sub).catch(() => []); return bad.some(b => b.startsWith(cls)); };
  if (!(await fails(actions))) return { actions: null, tries };
  let n = 2;
  while (actions.length >= 2 && tries < 40) {
    const size = Math.ceil(actions.length / n);
    let reduced = false;
    for (let i = 0; i < n && tries < 40; i++) {
      const comp = actions.slice(0, i * size).concat(actions.slice((i + 1) * size));
      if (comp.length && await fails(comp)) { actions = comp; n = Math.max(n - 1, 2); reduced = true; break; }
    }
    if (!reduced) { if (n >= actions.length) break; n = Math.min(actions.length, n * 2); }
  }
  return { actions, tries };
}

/* Minimal sequences found by this suite, replayed on every run (fixed seeds). */
const REGRESSIONS = [
  // seed 1, "known words, tablet": opening Memories and switching pages fast left Our
  // words at "Reading your words… 0%" for good (ddmin: 19 actions → this one).
  { name: 'C1 Our words is read after fast page switches (seed 1)', scenario: 'known words, tablet', actions: [{ a: 'memClicks', s: 812682982, b: 0 }] },
  // seed 5, "group of five" at 390 px: one tap opened Bookmarks, whose sort list, Export
  // and Import ran past the right edge (ddmin: 8 actions → this one; test:phone H8).
  { name: 'C2 the Bookmarks header fits a phone (seed 5)', scenario: 'group of five', actions: [{ a: 'clickAny', s: 291061012, b: 0 }] },
];
/* C1 without the luck of a click path: a second ask for the engine while the first one
   is in its Worker must share that run, not stop it (the first caller waited for ever). */
async function c1Direct() {
  const cx = await openPage(SCENARIOS.find(s => s.name === 'known words, tablet')); cx.errSeen = 0;
  const r = await cx.page.evaluate(async () => {
    resetMemories();
    const first = memWords();                                       // Our words asks the engine …
    for (let k = 0; k < 2000 && !_mc.worker; k++) await new Promise(f => setTimeout(f, 5));
    const atWorker = !!_mc.worker;
    const second = memCore();                                       // … and another page asks while the Worker runs
    const timeout = new Promise(f => setTimeout(() => f('timeout'), 60000));
    const [a, b] = await Promise.all([Promise.race([first.then(w => w ? 'words' : 'null'), timeout]), Promise.race([second.then(v => v ? 'view' : 'null'), timeout])]);
    return { atWorker, a, b };
  });
  await cx.context.close();
  return r;
}

const { results, check } = makeChecker();
const t0 = Date.now();
if (arg('replay', '')) {                                            // node chaos.mjs --only <scenario> --replay "name#seed …"
  const sc = SCENARIOS.find(x => x.name.includes(ONLY)) || SCENARIOS[0];
  const acts = arg('replay', '').split('|').flatMap((part, b) => part.trim().split(/\s+/).filter(Boolean).map(x => { const [a, s] = x.split('#'); return { a, s: +s, b }; }));
  const bad = await replay(sc, acts);
  console.log(`replay on "${sc.name}": ${bad.length ? bad.join('\n  ') : 'every invariant held'}`);
  if (argv.includes('--min') && bad.length) { const m = await ddmin(sc, acts, bad[0].slice(0, 2)); console.log(`minimal (${m.tries} tries): ${m.actions ? fmt(m.actions) : 'did not reproduce'}`); }
  await browser.close();
  process.exit(bad.length ? 1 : 0);
}
if (!ONLY || 'C1'.includes(ONLY)) {
  const r = await c1Direct();
  check('C1 two asks for the engine while its Worker runs: both answered, Our words read', r.atWorker && r.a === 'words' && r.b === 'view', JSON.stringify(r));
}
for (const rg of REGRESSIONS) {
  if (ONLY && !rg.name.includes(ONLY)) continue;
  const sc = SCENARIOS.find(s => s.name === rg.scenario);
  const bad = await replay(sc, rg.actions);
  check(`R ${rg.name}`, bad.length === 0, bad.join(' · ') || fmt(rg.actions));
}
for (const [si, sc] of SCENARIOS.entries()) {
  if (ONLY && !sc.name.includes(ONLY)) continue;
  const sr = mulberry32(hash(SEED, si, sc.name));
  const cx = await openPage(sc); cx.errSeen = 0; cx.actionErrors = [];
  const history = [], found = new Map();
  const ts = Date.now();
  for (let b = 0; b < sc.bursts; b++) {
    const burst = [];
    for (let k = 4 + Math.floor(sr() * 7); k > 0; k--) burst.push({ a: chooseAction(sr), s: Math.floor(sr() * 1e9), b });
    history.push(...burst);
    await runActions(cx, burst);
    const bad = [...await snapshotChecks(cx), ...await escapeChecks(cx)];
    for (const x of bad) { const cls = x.slice(0, 2); if (!found.has(cls)) found.set(cls, { msg: x, at: history.slice(), burst: b }); }
    console.log(`  ${sc.name} · burst ${b + 1}: ${fmt(burst)}${bad.length ? '\n    ✗ ' + bad.join('\n    ✗ ') : ''}`);
  }
  const cons = await memoriesConsistent(cx).catch(e => [`I9 could not compare: ${String(e.message || e).slice(0, 120)}`]);
  for (const x of cons) if (!found.has('I9')) found.set('I9', { msg: x, at: history.slice(), burst: sc.bursts });
  if (cx.actionErrors.length) console.log(`    (actions that could not run: ${cx.actionErrors.slice(0, 4).join(' | ')})`);
  if (cx.leftApp) console.log(`    (Back left the app ${cx.leftApp}× — a real Back past the first page)`);
  if (cx.opened.length) console.log(`    (the reader opened ${cx.opened.length} link(s) from the chat in a new tab: ${[...new Set(cx.opened)].slice(0, 2).join(', ')})`);
  await cx.context.close();
  for (const [cls, f] of found) {
    if (NO_MIN) { console.log(`    ${cls} repro (not minimised): ${fmt(f.at)}`); continue; }
    const m = await ddmin(sc, f.at, cls);
    console.log(m.actions ? `    ${cls} minimal (${m.tries} tries): ${JSON.stringify(m.actions)}` : `    ${cls} did not reproduce on a fresh page (${m.tries} tries; timing-dependent): ${fmt(f.at)}`);
  }
  check(`${sc.name}: ${sc.bursts} bursts of chaos, every invariant held (${Math.round((Date.now() - ts) / 1000)} s)`, found.size === 0, [...found.values()].map(f => f.msg).join(' · '));
}
await browser.close();
console.log(`\n${results.filter(r => r.ok).length}/${results.length} passed in ${Math.round((Date.now() - t0) / 1000)} s (seed ${SEED})`);
process.exit(results.some(r => !r.ok) ? 1 : 0);
