/* ============================================================
   Real-browser harness (Playwright + Chromium).

   Why this exists: the old Node DOM-stub harnesses proved the
   render-window LOGIC was sound, but the worst bugs (scroll
   anchoring, scrollIntoView timing, the scrubber collapse) only
   happen in a real layout engine. Every phase gate runs in a
   real browser now.

   Resolution order for Playwright:
     1. ./node_modules/playwright         (if someone ran npm install)
     2. /opt/node-tools/node_modules/...   (pre-installed in Claude Code
                                            cloud images as of 2026-10)
   Browsers: $PLAYWRIGHT_BROWSERS_PATH, else /opt/pw-browsers if present.
   If neither resolves, run:  npm i -D playwright && npx playwright install chromium
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const VIEWER = process.env.VIEWER ? path.resolve(process.env.VIEWER) : path.join(ROOT, 'whatsapp_viewer.html');

if (!process.env.PLAYWRIGHT_BROWSERS_PATH && fs.existsSync('/opt/pw-browsers')) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = '/opt/pw-browsers';
}

function loadPlaywright() {
  const tries = [path.join(ROOT, 'package.json'), '/opt/node-tools/package.json', '/opt/npm-tools/package.json'];
  for (const from of tries) {
    try { return createRequire(from)('playwright'); } catch (_) { /* try next location */ }
  }
  console.error('Playwright not found. Run: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}
export const { chromium, firefox, webkit } = loadPlaywright();
export const BROWSER_NAME = (process.env.WA_BROWSER || 'chromium').toLowerCase();
export const activeBrowser = BROWSER_NAME === 'firefox' ? firefox : BROWSER_NAME === 'webkit' ? webkit : chromium;

/* Test fixtures often use one placeholder picture for several photos — the
   same bytes, seconds apart — which the viewer now (2026-11-29) hides by
   itself as "photos sent twice". Every page a suite opens starts with that
   switched off, unless the stored settings already say otherwise; the suites
   about copies switch it on themselves (test:copies P16). */
const NO_AUTO_COPIES = () => {
  // Read-only: the settings the page reads say "off" when they don't say
  // anything; nothing is written (writing here, before the page runs, once
  // replaced settings a reload had just saved — test:walk W4).
  const k = 'wa-viewer-settings-v1', get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (key) {
    const v = get.call(this, key);
    if (key !== k) return v;
    try {
      const s = v ? JSON.parse(v) : {};
      if (s && typeof s === 'object' && !Array.isArray(s) && s.autoHideCopies === undefined) { s.autoHideCopies = false; return JSON.stringify(s); }
    } catch (_) { /* not JSON: the page deals with it */ }
    return v;
  };
};
for (const bt of [chromium, firefox, webkit]) {
  if (!bt) continue;
  const launch0 = bt.launch.bind(bt);
  bt.launch = async (...a) => {
    const browser = await launch0(...a);
    const np = browser.newPage.bind(browser), nc = browser.newContext.bind(browser);
    browser.newPage = async (...x) => { const page = await np(...x); await page.addInitScript(NO_AUTO_COPIES); return page; };
    browser.newContext = async (...x) => { const ctx = await nc(...x); await ctx.addInitScript(NO_AUTO_COPIES); return ctx; };
    return browser;
  };
}

/* Optional: record which functions run (npm run coverage). Off by default.
   Every page of every browser a suite launches is recorded — openViewer's,
   and the pages the app / phone / personas / scroll-steady suites open
   themselves. V8 forgets a page's counts when the page goes away, so they
   are saved before every reload / navigation and before a page, context or
   browser closes (2026-11-23: 14 suites reload, and everything they did
   before the reload was missing from the report). */
if (process.env.WA_COVERAGE && BROWSER_NAME === 'chromium') {
  const launch = chromium.launch.bind(chromium);
  chromium.launch = async (...launchArgs) => {
    const browser = await launch(...launchArgs);
    const tracked = new Map();                       // page → save()
    const track = async page => {
      if (tracked.has(page)) return;
      let on = false;
      const begin = async () => { await page.coverage.startJSCoverage({ resetOnNavigation: false }); on = true; };
      const save = async () => {
        if (!on) return;
        on = false;
        try {
          const cov = (await page.coverage.stopJSCoverage()).filter(e => e.url.endsWith(path.basename(VIEWER)));
          if (!cov.length) return;
          fs.mkdirSync(process.env.WA_COVERAGE, { recursive: true });
          fs.writeFileSync(path.join(process.env.WA_COVERAGE, `cov-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`), JSON.stringify(cov));
        } catch (e) { console.warn('[coverage] not recorded:', e.message); }
      };
      tracked.set(page, save);
      await begin();
      for (const m of ['reload', 'goto']) {
        const nav = page[m].bind(page);
        page[m] = async (...a) => { await save(); await begin(); return nav(...a); };
      }
      const pclose = page.close.bind(page);
      page.close = async (...a) => { await save(); return pclose(...a); };
    };
    const saveAll = async () => { for (const save of tracked.values()) await save(); };
    const hookNewPage = owner => {
      const np = owner.newPage.bind(owner);
      owner.newPage = async (...a) => { const page = await np(...a); await track(page); return page; };
    };
    hookNewPage(browser);
    const nc = browser.newContext.bind(browser);
    browser.newContext = async (...a) => {
      const ctx = await nc(...a);
      hookNewPage(ctx);
      const cclose = ctx.close.bind(ctx);
      ctx.close = async (...x) => { await saveAll(); return cclose(...x); };
      return ctx;
    };
    const close = browser.close.bind(browser);
    browser.close = async (...a) => { await saveAll(); return close(...a); };
    return browser;
  };
}

/* Open the viewer, block every network request (records them so a test can
   assert the zero-dependency rule), and collect console errors / page errors. */
export async function openViewer({ viewport = { width: 1280, height: 860 } } = {}) {
  const launchOpts = BROWSER_NAME === 'chromium'
    ? { args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'] }
    : {};
  const browser = await activeBrowser.launch(launchOpts);
  const page = await browser.newPage({ viewport });
  const net = [], errors = [], warnings = [];
  await page.route('**/*', route => {
    const u = route.request().url();
    if (u.startsWith('file:') || u.startsWith('blob:') || u.startsWith('data:')) return route.continue();
    net.push(u);
    return route.abort();
  });
  page.on('pageerror', e => errors.push(String(e && e.message || e)));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
    if (m.type() === 'warning') warnings.push(m.text());
  });
  await page.goto(pathToFileURL(VIEWER).href);
  return { browser, page, net, errors, warnings };
}

/* Load a fixture folder through the real folder picker (#in-folder has
   webkitdirectory) and wait until the chat is on screen and idle.
   WebKit's Playwright protocol does not support passing a directory directly
   to setInputFiles on webkitdirectory inputs, so it uses dropFolder(). */
export async function loadFixture(page, dir, { timeout = 180000 } = {}) {
  const t0 = Date.now();
  if (BROWSER_NAME === 'webkit') {
    await dropFolder(page, dir, { timeout });
    return Date.now() - t0;
  }
  await page.setInputFiles('#in-folder', path.resolve(dir));   // webkitdirectory input takes the folder itself
  await waitForChat(page, { timeout });
  return Date.now() - t0;
}

/* Wait until a chat is on screen and the loader is gone. */
export async function waitForChat(page, { timeout = 180000 } = {}) {
  await page.waitForFunction(() => state.messages.length > 0, null, { timeout });
  await page.waitForSelector('#chat-area .msg-row', { timeout });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout });
  await settle(page);
}

/* Open one or more .zip files through the real ZIP picker (#in-zip). */
export async function loadZip(page, files, { timeout = 180000, waitChat = true } = {}) {
  const t0 = Date.now();
  await page.setInputFiles('#in-zip', [].concat(files).map(f => path.resolve(f)));
  if (waitChat) await waitForChat(page, { timeout });
  return Date.now() - t0;
}

/* Simulate a drag-and-drop of files onto the page. Playwright can't fake an
   OS-level drop, so this builds a real DataTransfer with File objects in the
   page and dispatches the same `drop` event the browser would.
   files: [{ name, path }] or [{ name, data: Buffer }] */
export async function dropFiles(page, files) {
  const payload = files.map(f => ({ name: f.name, b64: (f.data || fs.readFileSync(f.path)).toString('base64') }));
  await page.evaluate((payload) => {
    const dt = new DataTransfer();
    for (const f of payload) {
      const bin = atob(f.b64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      dt.items.add(new File([bytes], f.name));
    }
    document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, payload);
}

/* Drop a whole export folder (flat) onto the page — the way a user opens a
   second chat once the landing page and its pickers are gone. */
export async function dropFolder(page, dir, { timeout = 60000 } = {}) {
  const files = fs.readdirSync(dir).filter(n => fs.statSync(path.join(dir, n)).isFile()).map(n => ({ name: n, path: path.join(dir, n) }));
  const t0 = Date.now();
  await dropFiles(page, files);
  await waitForChat(page, { timeout });
  return Date.now() - t0;
}

/* Wait until the DOM-op queue is idle and two frames have painted. */
export async function settle(page, ms = 250) {
  await page.waitForFunction(() => {
    try { return !isDomBusy(); } catch (_) { return true; }
  }, null, { timeout: 20000 }).catch(() => {});
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForTimeout(ms);
}

/* Snapshot of the render-window invariant + what the user actually sees.
   `blank` is the real-world symptom Lai kept reporting: the chat area
   shows no message rows inside its visible viewport. */
export async function windowState(page) {
  return page.evaluate(() => {
    const ca = state.chatArea;
    const rows = ca ? ca.querySelectorAll('.msg-row[data-msg-idx]') : [];
    let visible = 0;
    if (ca) {
      const r = ca.getBoundingClientRect();
      for (const row of rows) {
        const b = row.getBoundingClientRect();
        if (b.bottom > r.top && b.top < r.bottom && b.height > 0) visible++;
      }
    }
    // Invariant: refs non-null ⟺ inside [renderStartIdx, renderEndIdx)
    let refOutside = 0, refMissingInside = 0, detachedInside = 0;
    for (let i = 0; i < state.messageEls.length; i++) {
      const el = state.messageEls[i];
      const inside = i >= state.renderStartIdx && i < state.renderEndIdx;
      if (!inside && el) refOutside++;
      if (inside && !el) refMissingInside++;
      if (inside && el && !el.isConnected) detachedInside++;
    }
    return {
      total: state.messages.length,
      start: state.renderStartIdx, end: state.renderEndIdx,
      domRows: rows.length, visible,
      scrollTop: ca ? Math.round(ca.scrollTop) : -1,
      scrollHeight: ca ? ca.scrollHeight : -1,
      clientHeight: ca ? ca.clientHeight : -1,
      slider: Number(document.getElementById('tl-slider').value),
      strip: (document.getElementById('ps-date') || {}).textContent || '',
      refOutside, refMissingInside, detachedInside,
      busy: (() => { try { return isDomBusy(); } catch (_) { return null; } })(),
    };
  });
}

/* Drive the timeline slider the way a user does: pointerdown, a series of
   input events while dragging, then change + pointerup on release. */
export async function dragSlider(page, fromPct, toPct, steps = 8, stepDelay = 40) {
  await page.evaluate(async ({ fromPct, toPct, steps, stepDelay }) => {
    const s = document.getElementById('tl-slider');
    const fire = t => s.dispatchEvent(new Event(t, { bubbles: true }));
    s.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    for (let k = 0; k <= steps; k++) {
      const p = fromPct + (toPct - fromPct) * (k / steps);
      s.value = String(Math.round(p * 10000));
      fire('input');
      await new Promise(r => setTimeout(r, stepDelay));
    }
    // A real browser: pointerup first, then change (the old order hid the
    // release glitches — tests/e2e/scrub-glitch.mjs uses the real mouse).
    s.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    fire('change');
  }, { fromPct, toPct, steps, stepDelay });
}

export function makeChecker() {
  const results = [];
  const check = (name, ok, detail = '') => {
    results.push({ name, ok: !!ok, detail });
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? '  — ' + detail : ''}`);
  };
  return { results, check };
}

/* The header's ⚙ menu (2026-10-16): with a chat open, Settings, "which side
   is me" and "switch chat" live there (their real buttons are hidden). Open
   one of them — or any other menu item by id — the way a person does. */
const MENU_PROXIES = ['settings-btn', 'swap-btn', 'switch-chat-btn'];
export async function fromMenu(page, id) {
  const chatOpen = await page.evaluate(() => document.body.classList.contains('chat-open'));
  if (!chatOpen && id === 'settings-btn') return page.click('#settings-btn');
  if (!(await page.evaluate(() => document.getElementById('refresh-dropdown').classList.contains('open')))) await page.click('#refresh-menu-btn');
  await page.waitForSelector('#refresh-dropdown.open');
  await page.click(MENU_PROXIES.includes(id) ? `#refresh-dropdown [data-proxy="${id}"]` : `#${id}`);
}
