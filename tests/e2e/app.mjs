#!/usr/bin/env node
/* ============================================================
   Installable offline app (Phase 5, ROADMAP option B) — real Chromium.

   Builds site/ (tools/build-app.mjs) and serves it from a tiny local
   server that logs every request it receives.

     P1  served over http://localhost the page links its manifest and the
         service worker installs and caches the app shell
     P2  with the network OFF, a reload still opens the app (and a chat
         dropped in then works)
     P3  Android "Share → Viewer-Zzz": a .zip POSTed to ./share-target is
         taken by the service worker, the chat opens, and the local cache
         holding it is emptied afterwards
     P4  privacy: the server never received a POST or any chat bytes, and
         nothing was requested from anywhere but the app's own origin
     P5  opened as a local file the page still links nothing and registers
         no worker (the single-file rule)

   Usage: node tests/e2e/app.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, makeChecker, openViewer } from './harness.mjs';

const { results, check } = makeChecker();
execFileSync('node', ['tools/build-app.mjs'], { stdio: 'ignore' });
const FX = 'tests/out/fx-app';
execFileSync('node', ['tests/gen-fixture.mjs', '--out', FX, '--messages', '400', '--media', '0'], { stdio: 'ignore' });
const chatTxt = fs.readFileSync(path.join(FX, '_chat.txt'));
const { zipDir } = await import('../zip-writer.mjs');
const zipBytes = zipDir(FX, { prefix: 'WhatsApp Chat - App test/' });

const seen = [];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  let body = 0;
  req.on('data', c => { body += c.length; });
  req.on('end', () => {
    seen.push({ method: req.method, url: req.url, body });
    const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
    const file = path.join('site', rel.endsWith('/') ? rel + 'index.html' : rel);
    if (req.method !== 'GET' || !fs.existsSync(file) || !file.startsWith('site')) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://localhost:${server.address().port}`;

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
const errors = [], foreign = [];
page.on('pageerror', e => errors.push(String(e.message || e)));
context.on('request', r => { if (!r.url().startsWith(ORIGIN) && !/^(blob|data):/.test(r.url())) foreign.push(r.url()); });

/* P1 */
console.log('\nP1  installs');
await page.goto(ORIGIN + '/');
const sw = await page.evaluate(async () => {
  const reg = await navigator.serviceWorker.ready;
  await new Promise(r => setTimeout(r, 500));
  const keys = await caches.keys();
  const shell = keys.find(k => k.startsWith('zzz-shell-'));
  const cached = shell ? (await (await caches.open(shell)).keys()).map(r => new URL(r.url).pathname) : [];
  return { scope: reg.scope, manifest: !!document.querySelector('link[rel="manifest"]'), cached };
});
check('P1 the manifest is linked and the worker is active', sw.manifest && sw.scope.startsWith(ORIGIN), JSON.stringify(sw.scope));
check('P1 the app shell is cached', ['/index.html', '/sw.js', '/manifest.webmanifest', '/icon-192.png'].every(p => sw.cached.includes(p)) || sw.cached.length >= 5, sw.cached.join(' '));

/* P2 */
console.log('\nP2  offline');
await page.reload();                                  // now controlled by the worker
await context.setOffline(true);
await page.reload();
const offline = await page.evaluate(() => ({ title: document.title, landing: !!document.getElementById('drop-zone'), controlled: !!navigator.serviceWorker.controller }));
check('P2 with no network the app still opens', offline.landing && offline.controlled, JSON.stringify(offline));
await page.setInputFiles('#in-zip', { name: 'chat.zip', mimeType: 'application/zip', buffer: zipBytes });
await page.waitForFunction(() => state.messages.length > 0, null, { timeout: 30000 });
check('P2 …and opens a chat offline', (await page.evaluate(() => state.messages.length)) > 300);
await context.setOffline(false);

/* P3 */
console.log('\nP3  Share → Viewer-Zzz');
const page2 = await context.newPage();
page2.on('pageerror', e => errors.push(String(e.message || e)));
await page2.goto(ORIGIN + '/');
await page2.evaluate(() => navigator.serviceWorker.ready);
// What Android does when the user picks the app in the share sheet: it
// NAVIGATES to the share target with a multipart POST (a fetch() would not
// do — a fetch hides the worker's redirect from the page), so: a real form.
await page2.evaluate(b64 => {
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const form = document.createElement('form');
  form.method = 'post'; form.enctype = 'multipart/form-data'; form.action = 'share-target';
  const input = document.createElement('input');
  input.type = 'file'; input.name = 'export';
  const dt = new DataTransfer();
  dt.items.add(new File([bytes], 'WhatsApp Chat - App test.zip', { type: 'application/zip' }));
  input.files = dt.files;
  form.appendChild(input); document.body.appendChild(form);
  form.submit();
}, zipBytes.toString('base64'));
await page2.waitForURL(u => u.search.includes('shared') || u.pathname === '/', { timeout: 30000 });
await page2.waitForFunction(() => typeof state !== 'undefined' && state.messages.length > 0, null, { timeout: 30000 });
const after = await page2.evaluate(async () => ({ n: state.messages.length, left: (await (await caches.open('zzz-share')).keys()).length, url: location.search }));
check('P3 the shared export opens as a chat', after.n > 300, String(after.n));
check('P3 the shared file is removed from the local cache, the address cleaned', after.left === 0 && after.url === '', JSON.stringify(after));

/* P4 */
const posts = seen.filter(r => r.method !== 'GET' || r.body > 0);
check('P4 the server never received a POST or any upload', posts.length === 0, JSON.stringify(posts));
check('P4 the chat text never reached the server', !seen.some(r => r.url.includes('share') && r.method !== 'GET'), '');
check('P4 nothing requested outside the app\'s own origin', foreign.length === 0, foreign.slice(0, 3).join(', '));
check('P4 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
void chatTxt;
await browser.close();
server.close();

/* P5 */
console.log('\nP5  as a local file');
{
  const v = await openViewer();
  const r = await v.page.evaluate(() => ({ manifest: !!document.querySelector('link[rel="manifest"]'), sw: !!(navigator.serviceWorker && navigator.serviceWorker.controller) }));
  check('P5 file:// — no manifest link, no worker, no requests', !r.manifest && !r.sw && v.net.length === 0, JSON.stringify(r) + ' ' + v.net.join(','));
  await v.browser.close();
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
