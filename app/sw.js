/* ============================================================
   WhatsApp Viewer-Zzz — offline app shell (Phase 5, ROADMAP option B).

   Caches ONLY the app itself (the same whatsapp_viewer.html, served as
   index.html, plus this manifest and the icons). After the first visit the
   app opens with no network at all. Chats are never cached, stored or sent
   anywhere by this worker.
   No "Share → app" (Web Share Target): Android delivers a share as an
   upload to the app's address, and if this worker were ever gone (cleared
   site data, storage evicted) the chat would go to the web server. Rule 1:
   the data never leaves the device — so chats are opened with the picker.
   ============================================================ */
const VERSION = 'zzz-shell-v2';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Older shells, and any file an older version kept from a share.
    for (const key of await caches.keys()) if (key !== VERSION) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;            // the app never asks for anything else
  if (req.method !== 'GET') return;
  // App shell: answered from the cache (so it works offline), refreshed in
  // the background for next time. Paths are relative to the app's scope.
  const scope = new URL(self.registration.scope).pathname;
  const rel = './' + url.pathname.slice(scope.length);
  const key = rel === './' || req.mode === 'navigate' ? './index.html' : rel;
  if (!SHELL.includes(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(key);
    const fresh = fetch(req).then(res => { if (res.ok) cache.put(key, res.clone()); return res; }).catch(() => null);
    if (hit) { event.waitUntil(fresh); return hit; }
    return (await fresh) || new Response('Offline', { status: 503 });
  })());
});
