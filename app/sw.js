/* ============================================================
   WhatsApp Viewer-Zzz — offline app shell (Phase 5, ROADMAP option B).

   Caches ONLY the app itself (the same whatsapp_viewer.html, served as
   index.html, plus this manifest and the icons). After the first visit the
   app opens with no network at all. Chats are never cached, stored or sent
   anywhere by this worker: the only user data it ever touches is a file
   shared to the app from another app on Android (Web Share Target), which
   it keeps in a local cache just long enough for the page to open it, then
   the page deletes it.
   ============================================================ */
const VERSION = 'zzz-shell-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];
const SHARE_CACHE = 'zzz-share';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== VERSION && key !== SHARE_CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;            // the app never asks for anything else
  // Android: WhatsApp → Export chat → Share → this app. The .zip arrives as
  // a POST to ./share-target; keep it on the device and open the app on it.
  if (req.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith((async () => {
      const form = await req.formData();
      const files = form.getAll('export').filter(f => f && typeof f === 'object');
      const cache = await caches.open(SHARE_CACHE);
      for (const k of await cache.keys()) await cache.delete(k);
      await Promise.all(files.map((f, i) => cache.put(`./shared/${i}`, new Response(f, { headers: { 'x-name': encodeURIComponent(f.name || `export-${i}.zip`) } }))));
      return Response.redirect(`./?shared=${files.length}`, 303);
    })());
    return;
  }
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
