#!/usr/bin/env node
/* ============================================================
   Five kinds of people, each using the viewer the way they would
   (Lai, 2026-10-14: "the tests we do are generally conducted under ideal
   conditions … imagine four or five different types of users … what
   glitches might occur if they operate according to their personalities").

   Each persona is a seeded random walk over the real controls, driven with
   the REAL mouse, touch screen and keyboard — not with function calls — at
   that person's pace. After EVERY action the page is checked:
     - no page error, no console error, no network request
     - the DOM queue settles (nothing stuck busy for > 6 s)
     - the page still answers within 1 s (one animation frame)
     - if a chat is open and nothing covers it: some message is on screen
     - the render-window invariant holds
   A failure prints the persona, seed, step and the last actions, so it can
   be replayed exactly: node tests/e2e/personas.mjs --persona tapper --seed 7

     U1  the grieving reader — a phone at night, slow, scrolls back through
         old days, opens Memories, bookmarks, the photos, comes back the
         next day (reload) to the same chat; memory must not keep growing
     U2  the impatient tapper — desktop, no pauses: fast drags, flicks,
         typing while it searches, Escape mashing, every button twice,
         settings while scrolling, a second chat opened while one loads
     U3  the archivist — a very large chat (500k lines if the bench fixture
         exists, else 200k): search, timeline, Memories, gallery, Numbers;
         no action may freeze the page
     U4  the first-timer — a small phone, wrong files first (a photo, an
         empty text, a broken zip, a folder without the chat), the biggest
         text size, long presses by accident, the phone turned sideways
     U5  the multilingual switcher — a Chinese Android group export, the
         language switched back and forth, sides swapped, CJK and emoji
         searches, Memories in Chinese, the window resized

   Usage: node tests/e2e/personas.mjs [--persona name] [--seed n] [--steps n]
   (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { chromium, VIEWER, makeChecker } from './harness.mjs';
import { zipDir } from '../zip-writer.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const ONLY = arg('persona', null), SEED = +arg('seed', '20261014'), STEPS = arg('steps', null);
const { results, check } = makeChecker();

/* ---------- fixtures (synthetic, generated if missing) ---------- */
const gen = (dir, ...flags) => { if (!fs.existsSync(dir + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', dir, ...flags], { stdio: 'ignore' }); return dir; };
const FX = {
  ios: () => gen('tests/out/fx-ios', '--messages', '3000'),
  other: () => gen('tests/out/fx-persona-b', '--messages', '1500', '--seed', '7'),
  zhGroup: () => gen('tests/out/fx-persona-zh', '--messages', '4000', '--format', 'android-zh', '--group'),
  big: () => fs.existsSync('tests/out/fx-bench-500000/_chat.txt') ? 'tests/out/fx-bench-500000' : gen('tests/out/fx-persona-big', '--messages', '200000', '--media', '2000'),
};
function wrongInputs() {
  const d = 'tests/out/fx-persona-wrong';
  fs.mkdirSync(d + '/no-chat', { recursive: true });
  const jpg = fs.readdirSync(FX.ios()).find(n => /\.jpg$/i.test(n));
  fs.copyFileSync(path.join(FX.ios(), jpg), d + '/no-chat/photo.jpg');
  fs.copyFileSync(path.join(FX.ios(), jpg), d + '/photo.jpg');
  fs.writeFileSync(d + '/empty.txt', '');
  fs.mkdirSync(d + '/not-whatsapp', { recursive: true });
  fs.writeFileSync(d + '/not-whatsapp/_chat.txt', 'Shopping list\nmilk\neggs\nbread\n');
  const zip = zipDir(FX.other(), { prefix: 'WhatsApp Chat - Mei/' });
  fs.writeFileSync(d + '/broken.zip', zip.subarray(0, Math.floor(zip.length / 2)));
  fs.writeFileSync(d + '/photo.zip', fs.readFileSync(d + '/photo.jpg'));
  return d;
}

/* ---------- the browser ---------- */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

async function launch({ phone = false, viewport, calm = false }) {
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info'] });
  const context = await browser.newContext({ viewport, hasTouch: phone, isMobile: phone, deviceScaleFactor: phone ? 2 : 1, reducedMotion: calm ? 'reduce' : 'no-preference' });
  const page = await context.newPage();
  // Record whether the app asks to keep its storage (see askToKeepStorage).
  await page.addInitScript(() => {
    window.__persistAsked = 0;
    if (navigator.storage && navigator.storage.persist) {
      const p = navigator.storage.persist.bind(navigator.storage);
      navigator.storage.persist = () => { window.__persistAsked++; return p(); };
    }
  });
  const net = [], errors = [];
  await page.route('**/*', r => { const u = r.request().url(); if (/^(file|blob|data):/.test(u)) return r.continue(); net.push(u); return r.abort(); });
  page.on('pageerror', e => errors.push('pageerror: ' + String(e && e.message || e)));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', d => d.dismiss().catch(() => {}));
  await page.goto(pathToFileURL(VIEWER).href);
  return { browser, page, net, errors };
}

/* ---------- one persona run ---------- */
async function runPersona(P) {
  const R = rng(SEED + P.salt);
  const pick = arr => arr[Math.floor(R() * arr.length)];
  const between = (a, b) => a + R() * (b - a);
  const env = await launch(P.device);
  const { page, net, errors } = env;
  const trail = [], problems = [], done = {};
  let netSeen = 0, errSeen = 0, heap0 = 0;

  const say = s => { trail.push(s); if (trail.length > 10) trail.shift(); };
  const box = async sel => {
    const h = await page.$(sel);
    if (!h) return null;
    const b = await h.boundingBox().catch(() => null);
    const vp = page.viewportSize();
    if (!b || b.width < 2 || b.height < 2 || b.x + b.width < 0 || b.y + b.height < 0 || b.x > vp.width || b.y > vp.height) return null;
    const shown = await h.evaluate(el => { const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && !el.disabled; }).catch(() => false);
    return shown ? b : null;
  };
  // With a chat open, Settings / ⇄ / switch chat are in the ⚙ menu: tap ⚙, then the item.
  const viaMenu = async id => (await press(`#${id}`)) || ((await press('#refresh-menu-btn')) && (await press(`#refresh-dropdown [data-proxy="${id}"]`)));
  const press = async (sel, how = 'click') => {
    const b = await box(sel);
    if (!b) return false;
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (P.device.phone) {
      if (how === 'long') await longPress(x, y);
      else await page.touchscreen.tap(x, y);
    } else if (how === 'right') await page.mouse.click(x, y, { button: 'right' });
    else if (how === 'double') await page.mouse.dblclick(x, y);
    else await page.mouse.click(x, y);
    return true;
  };
  // A long press: a touch held still for 600 ms (the CDP touch events a finger sends).
  const longPress = async (x, y) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await page.waitForTimeout(650);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  };
  const chatOpen = () => page.evaluate(() => !!document.getElementById('chat-area') && state.messages.length > 0).catch(() => false);
  const openChat = async dir => {
    if (await box('#btn-folder')) await page.setInputFiles('#in-folder', path.resolve(dir));   // the landing page's own picker
    else await dropFolder(dir);
    await page.waitForFunction(() => state.messages.length > 0 && document.getElementById('chat-area') && !document.getElementById('loading'), null, { timeout: 240000 });
  };
  const dropFolder = async dir => {
    const files = fs.readdirSync(dir).filter(n => fs.statSync(path.join(dir, n)).isFile()).map(n => ({ name: n, b64: fs.readFileSync(path.join(dir, n)).toString('base64') }));
    await page.evaluate(files => {
      const dt = new DataTransfer();
      for (const f of files) { const bin = atob(f.b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); dt.items.add(new File([u], f.name)); }
      document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    }, files);
  };
  const rowSel = async () => {
    const idx = await page.evaluate(() => {
      const ca = state.chatArea; if (!ca) return null;
      const r = ca.getBoundingClientRect();
      const rows = [...ca.querySelectorAll('.msg-row[data-msg-idx]')].filter(x => { const b = x.getBoundingClientRect(); return b.height > 8 && b.top > r.top + 4 && b.bottom < r.bottom - 4; });
      return rows.length ? rows[Math.floor(Math.random() * rows.length)].dataset.msgIdx : null;
    });
    return idx == null ? null : `#chat-area .msg-row[data-msg-idx="${idx}"] .bubble`;
  };
  const chatBox = () => box('#chat-area');

  /* The actions, shared by every persona (each persona weights them). */
  const A = {
    async scroll(speed) {
      const b = await chatBox(); if (!b) return null;
      const dy = (R() < 0.5 ? -1 : 1) * speed * between(0.5, 1.5);
      if (P.device.phone) {
        const x = b.x + b.width / 2, y0 = b.y + b.height * 0.7, y1 = b.y + b.height * 0.3;
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Input.synthesizeScrollGesture', { x, y: (y0 + y1) / 2, yDistance: -dy, speed: Math.max(400, Math.abs(dy) * 4), gestureSourceType: 'touch' });
        await cdp.detach();
      } else {
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        for (let k = 0; k < 4; k++) { await page.mouse.wheel(0, dy / 4); await page.waitForTimeout(16); }
      }
      return `scroll ${Math.round(dy)}`;
    },
    async drag(fast) {
      const b = await box('#tl-slider'); if (!b) return null;
      const from = R(), to = R(), y = b.y + b.height / 2;
      const along = p => b.x + b.width * p;
      await page.mouse.move(along(from), y); await page.mouse.down();
      const n = fast ? 6 : 14;
      for (let k = 1; k <= n; k++) { await page.mouse.move(along(from + (to - from) * k / n + (fast ? (R() - 0.5) * 0.2 : 0)), y); await page.waitForTimeout(fast ? 8 : 40); }
      await page.mouse.up();
      return `drag ${from.toFixed(2)}→${to.toFixed(2)}`;
    },
    async search(words) {
      if (!(await press('#search-input'))) return null;
      const q = pick(words);
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await page.keyboard.type(q, { delay: P.typeDelay });
      if (R() < 0.6) await page.keyboard.press('Enter');
      if (R() < 0.4) for (let k = 0; k < 1 + Math.floor(R() * 4); k++) await press(pick(['#search-next', '#search-prev']));
      if (R() < 0.3) { await page.keyboard.press('Escape'); }
      return `search “${q}”`;
    },
    async overlay() {
      const sel = pick(['#analytics-btn', '#bookmarks-btn', '#gallery-btn', '#settings-btn', '#search-panel-toggle', '#hero-info-btn', '#refresh-menu-btn', '#jump-btn']);
      if (!(await press(sel))) return null;
      await page.waitForTimeout(P.pause());
      // Inside: click something in it, sometimes.
      if (R() < 0.6) {
        const inner = pick(['.mem-nav-btn', '.mem-tab', '.gal-item', '.theme-tile', '.accent-tile', '.bm-item', '#lb-next', '#lb-prev', '.ctx-item']);
        const all = await page.$$(inner);
        if (all.length) { const h = all[Math.floor(R() * all.length)]; const bb = await h.boundingBox().catch(() => null); if (bb && bb.width > 2) { if (P.device.phone) await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2); else await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); } }
      }
      if (R() < 0.7) await A.close();
      return `open ${sel}`;
    },
    async close() {
      if (!P.device.phone) { await page.keyboard.press('Escape'); return 'Escape'; }
      for (const s of ['#lb-close', '#gal-close', '#an-close', '#bm-close', '#set-close', '#info-close', '#corr-modal-close', '#corr-sheet-close', '#bg-close', '#sp-close']) if (await press(s)) return 'close ' + s;
      return 'nothing to close';
    },
    async menu() {
      const sel = await rowSel(); if (!sel) return null;
      await press(sel, P.device.phone ? 'long' : 'right');
      await page.waitForTimeout(120);
      const items = await page.$$('#msg-menu.open .ctx-item');
      if (!items.length) return 'menu (did not open)';
      const labels = await Promise.all(items.map(i => i.textContent()));
      // Not "Save" (a download) — everything else, including corrections.
      const ok = items.map((h, i) => [h, labels[i]]).filter(([, l]) => !/save|保存/i.test(l));
      const [h, l] = pick(ok);
      await h.click();
      await page.waitForTimeout(P.pause());
      if (R() < 0.8) await A.close();
      return `menu → ${l}`;
    },
    async photo() {
      const imgs = await page.$$('#chat-area .msg-row img, #chat-area .album-tile');
      if (!imgs.length) return null;
      const h = imgs[Math.floor(R() * imgs.length)];
      const bb = await h.boundingBox().catch(() => null); if (!bb || bb.width < 4) return null;
      if (P.device.phone) await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2); else await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
      for (let k = 0; k < Math.floor(R() * 5); k++) await press(pick(['#lb-next', '#lb-prev']));
      await A.close();
      return 'photo';
    },
    async settings() {
      if (!(await viaMenu('settings-btn'))) return null;
      await press('#st-tab-look');                    // Settings in pages: the tiles are on Look
      const tiles = await page.$$('#settings-modal .theme-tile, #settings-modal .accent-tile');
      for (let k = 0; k < 1 + Math.floor(R() * 3) && tiles.length; k++) { const h = tiles[Math.floor(R() * tiles.length)]; await h.scrollIntoViewIfNeeded().catch(() => {}); await h.click().catch(() => {}); }
      if (P.bigText) await page.evaluate(() => { const s = $('set-fontsize'); s.value = s.max; s.dispatchEvent(new Event('input', { bubbles: true })); });
      await A.close();
      return 'settings';
    },
    async lang() {
      if (await press('#lang-btn')) return 'language (header)';
      // The header button is hidden (L-43): Settings → Language, as a person would.
      if (!(await viaMenu('settings-btn'))) return null;
      await press('#st-tab-reading');                 // Language is on Reading
      const sel = await page.$('#set-language');
      if (!sel) { await A.close(); return null; }
      await sel.scrollIntoViewIfNeeded().catch(() => {});
      const cur = await sel.inputValue();
      await sel.selectOption(cur === 'zh' ? 'en' : 'zh');
      await A.close();
      return `language → ${cur === 'zh' ? 'en' : 'zh'} (Settings)`;
    },
    async swap() { return (await viaMenu('swap-btn')) ? 'swap sides' : null; },
    async keys() {
      const k = pick(['PageUp', 'PageDown', 'Home', 'End', 'Escape', 'Control+f', 'ArrowUp', 'Tab']);
      await page.keyboard.press(k);
      return 'key ' + k;
    },
    async mash() {
      const sel = pick(['#search-next', '#analytics-btn', '#bookmarks-btn', '#gallery-btn', '#settings-btn', '#swap-btn', '#lang-btn', '#search-panel-toggle']);
      const b = await box(sel); if (!b) return null;
      for (let k = 0; k < 2 + Math.floor(R() * 4); k++) await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { delay: 0 });
      await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
      return 'mash ' + sel;
    },
    async resize() {
      const vp = page.viewportSize();
      await page.setViewportSize(P.device.phone ? { width: vp.height, height: vp.width } : { width: Math.round(between(700, 1600)), height: Math.round(between(500, 1000)) });
      return 'resize';
    },
    async secondChat() {
      // A second chat dropped while this one is still busy, then straight back to work.
      await dropFolder(FX.other());
      await page.waitForTimeout(between(0, 300));
      await A.drag(true);
      await page.waitForFunction(() => state.messages.length > 0 && !document.getElementById('loading'), null, { timeout: 120000 });
      return 'second chat while busy';
    },
    async reload() {
      await page.reload();
      await openChat(P.fixture());
      return 'came back the next day (reload, same chat)';
    },
    async longTouch() {
      const b = await chatBox(); if (!b) return null;
      await longPress(b.x + between(10, b.width - 10), b.y + between(10, b.height - 10));
      await page.waitForTimeout(200);
      await A.close();
      return 'accidental long press';
    },
    async idle() { await page.waitForTimeout(between(1500, 4000)); return 'idle'; },
  };

  /* The checks after every action. */
  const verify = async (step, label) => {
    const t0 = Date.now();
    const settled = await page.waitForFunction(() => { try { return !isDomBusy(); } catch (_) { return true; } }, null, { timeout: 6000 }).then(() => true, () => false);
    const frameT = Date.now();
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => r()))).catch(() => {});
    const frame = Date.now() - frameT;
    const s = await page.evaluate(() => {
      const ca = state.chatArea && state.chatArea.isConnected ? state.chatArea : null;
      const covered = !!document.querySelector('.modal.open, #analytics.open, #gallery.open, #lightbox.open, #bookmarks.open, #settings-modal.open, #info-modal.open, #corr-modal.open, #corr-sheet.open, #bundle-gallery.open, #chat-chooser.open, #loading');
      let visible = 0, refOutside = 0, refMissing = 0;
      if (ca) {
        const r = ca.getBoundingClientRect();
        for (const row of ca.querySelectorAll('.msg-row[data-msg-idx]')) { const b = row.getBoundingClientRect(); if (b.height > 0 && b.bottom > r.top && b.top < r.bottom) visible++; }
        for (let i = 0; i < state.messageEls.length; i++) { const inside = i >= state.renderStartIdx && i < state.renderEndIdx; if (!inside && state.messageEls[i]) refOutside++; if (inside && !state.messageEls[i]) refMissing++; }
      }
      return { chat: !!ca && state.messages.length > 0, covered, visible, refOutside, refMissing, tall: ca ? ca.clientHeight : 0, heap: performance.memory ? performance.memory.usedJSHeapSize : 0 };
    }).catch(e => ({ dead: String(e.message || e) }));
    const bad = [];
    if (s.dead) bad.push('page not answering: ' + s.dead);
    if (!settled) bad.push('DOM queue still busy after 6 s');
    if (frame > 1000) bad.push(`a frame took ${frame} ms`);
    if (errors.length > errSeen) { bad.push(...errors.slice(errSeen)); errSeen = errors.length; }
    if (net.length > netSeen) { bad.push('network: ' + net.slice(netSeen).join(', ')); netSeen = net.length; }
    if (s.chat && !s.covered && s.tall > 40 && s.visible === 0) bad.push('blank chat');
    if (s.refOutside || s.refMissing) bad.push(`render window broken (outside ${s.refOutside}, missing ${s.refMissing})`);
    if (bad.length) problems.push({ step, label, bad, trail: trail.slice(), ms: Date.now() - t0 });
    return s;
  };

  console.log(`\n${P.id}  ${P.name}  (seed ${SEED + P.salt})`);
  let s;
  if (P.before) await P.before({ page, press, problems, verify, errors, net, say, setSeen: () => { errSeen = errors.length; netSeen = net.length; } });
  if (!(await chatOpen())) await openChat(P.fixture());
  if (P.device.calm) {
    // Reduced motion asked for: nothing in the chat slides or fades in.
    const moving = await page.evaluate(() => state.chatArea.getAnimations({ subtree: true }).length);
    check(`${P.id} reduced motion: the chat opens without animations`, moving === 0, `${moving} animations running`);
  }
  s = await verify(0, 'open');
  heap0 = s.heap || 0;
  const steps = STEPS ? +STEPS : P.steps;
  const total = P.mix.reduce((a, [, w]) => a + w, 0);
  for (let step = 1; step <= steps && problems.length < 8; step++) {
    let r = R() * total, name = P.mix[0][0];
    for (const [n, w] of P.mix) { if ((r -= w) < 0) { name = n; break; } }
    let label;
    try {
      if (!(await chatOpen())) { await openChat(P.fixture()); label = 'reopen chat'; }
      else label = await A[name](P.arg && P.arg[name]);
    } catch (e) { label = `${name} (threw in the test: ${String(e.message || e).split('\n')[0]})`; }
    if (!label) continue;
    done[name] = (done[name] || 0) + 1;
    say(label);
    await page.waitForTimeout(P.pause());
    s = await verify(step, label);
  }
  const heapMB = s && s.heap ? Math.round((s.heap - heap0) / 1048576) : 0;
  for (const p of problems.slice(0, 4)) console.log(`   step ${p.step} after “${p.label}”: ${p.bad.join(' | ')}\n      last: ${p.trail.join(' → ')}`);
  // Proof the person really did things (an action that found nothing to
  // press is skipped, not counted).
  const did = Object.values(done).reduce((a, b) => a + b, 0);
  console.log(`   did: ${JSON.stringify(done)}`);
  check(`${P.id} ${P.name}: ${did} of ${steps} actions really done, nothing broke`, problems.length === 0 && did >= steps * 0.6 && Object.keys(done).length >= Math.min(5, P.mix.length), `${problems.length} problem step(s)`);
  if (P.heapLimitMB) check(`${P.id} memory after the session grew by ≤ ${P.heapLimitMB} MB`, heapMB <= P.heapLimitMB, `+${heapMB} MB`);
  if (P.id === 'U1') {
    // Their bookmarks and notes are what matter most: the app asked the
    // browser to keep its storage rather than clear it when space runs low.
    const asked = await page.evaluate(() => window.__persistAsked || 0);
    check('U1 the app asks the browser to keep saved bookmarks and notes', asked >= 1, `persist() asked ${asked}×`);
  }
  if (P.after) await P.after({ page, check });
  await env.browser.close();
}

/* ---------- the five people ---------- */
const WORDS_EN = ['love', 'miss you', 'tomorrow', 'haha', 'photo', 'ok', 'sorry', 'birthday', 'dinner', '❤️', '😂', 'the', 'xyzzy-nothing'];
const WORDS_ZH = ['你好', '明天', '哈哈', '照片', '生日', '想你', '吃饭', '😂', '🐷', '好的', '的'];
const PERSONAS = [
  {
    id: 'U1', name: 'the grieving reader', salt: 1, device: { phone: true, viewport: { width: 390, height: 844 }, calm: true }, steps: 70,
    fixture: FX.ios, pause: () => 350 + Math.random() * 600, typeDelay: 120, heapLimitMB: 120,
    mix: [['scroll', 30], ['overlay', 10], ['menu', 8], ['photo', 8], ['search', 4], ['settings', 2], ['reload', 2], ['close', 5], ['idle', 3], ['drag', 3]],
    arg: { scroll: 500, search: WORDS_EN },
  },
  {
    id: 'U2', name: 'the impatient tapper', salt: 2, device: { phone: false, viewport: { width: 1280, height: 860 } }, steps: 160,
    fixture: FX.ios, pause: () => Math.random() * 40, typeDelay: 5,
    mix: [['drag', 16], ['scroll', 14], ['search', 10], ['mash', 12], ['overlay', 10], ['menu', 8], ['keys', 8], ['settings', 4], ['lang', 3], ['resize', 3], ['photo', 4], ['secondChat', 2], ['swap', 2]],
    arg: { scroll: 3000, drag: true, search: WORDS_EN },
  },
  {
    id: 'U3', name: 'the archivist (a very large chat)', salt: 3, device: { phone: false, viewport: { width: 1440, height: 900 } }, steps: 45,
    fixture: FX.big, pause: () => 150, typeDelay: 30,
    mix: [['search', 10], ['drag', 10], ['scroll', 8], ['overlay', 8], ['menu', 3], ['photo', 3], ['keys', 3]],
    arg: { scroll: 2500, drag: false, search: WORDS_EN },
  },
  {
    id: 'U4', name: 'the first-timer (small phone, wrong files first)', salt: 4, device: { phone: true, viewport: { width: 360, height: 740 } }, steps: 60,
    fixture: FX.other, pause: () => 250 + Math.random() * 500, typeDelay: 160, bigText: true,
    mix: [['longTouch', 8], ['scroll', 12], ['overlay', 8], ['settings', 4], ['photo', 5], ['menu', 4], ['resize', 3], ['close', 6], ['search', 3]],
    arg: { scroll: 400, search: WORDS_EN },
    async before({ page, verify, errors, net, setSeen }) {
      // Wrong things first. Each must give a clear message, never a crash,
      // and leave the page able to open the right thing afterwards.
      const d = wrongInputs();
      const tries = [['#in-zip', d + '/photo.zip', 'a photo renamed .zip'], ['#in-zip', d + '/broken.zip', 'half a zip'],
        ['#in-folder', d + '/no-chat', 'a folder without the chat'], ['#in-zip', d + '/empty.txt', 'an empty text file'],
        ['#in-folder', d + '/not-whatsapp', 'a text file that is not a WhatsApp chat']];
      for (const [sel, file, what] of tries) {
        if (!(await page.$(sel))) { await page.reload(); }
        await page.setInputFiles(sel, path.resolve(file)).catch(() => {});
        const msg = await page.waitForSelector('.load-error', { timeout: 15000 }).then(h => h.textContent(), () => '');
        const crashed = errors.filter(e => /pageerror/.test(e));
        // Readable: the message's contrast against what it sits on (WCAG AA 4.5).
        const contrast = await page.evaluate(() => {
          const el = document.querySelector('.load-error'); if (!el) return 0;
          const rgb = s => (s.match(/[\d.]+/g) || []).map(Number);
          const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
          let bg = null;
          for (let n = el; n && !bg; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] > 0.5)) bg = c; }
          bg = bg || rgb(getComputedStyle(document.body).backgroundColor);
          const a = lum(rgb(getComputedStyle(el).color)), b = lum(bg);
          return Math.round((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) * 10) / 10;
        });
        check(`U4 wrong file (${what}): a clear, readable message, no crash`, msg.trim().length > 10 && crashed.length === 0 && contrast >= 4.5, `${msg.trim().slice(0, 70) || 'no message shown'} · contrast ${contrast}:1`);
        errors.length = 0; setSeen();
        await page.reload();
      }
      void verify; void net;
    },
  },
  {
    id: 'U5', name: 'the multilingual switcher', salt: 5, device: { phone: false, viewport: { width: 1100, height: 800 } }, steps: 90,
    fixture: FX.zhGroup, pause: () => 60 + Math.random() * 200, typeDelay: 40,
    mix: [['lang', 10], ['swap', 6], ['search', 12], ['overlay', 12], ['scroll', 12], ['drag', 8], ['resize', 5], ['menu', 6], ['settings', 3]],
    arg: { scroll: 1500, drag: false, search: WORDS_ZH.concat(WORDS_EN) },
  },
];

for (const P of PERSONAS) {
  if (ONLY && !P.name.includes(ONLY) && P.id !== ONLY) continue;
  try { await runPersona(P); }
  catch (e) { check(`${P.id} ${P.name}: ran to the end`, false, String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); }
}
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
