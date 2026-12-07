// GitHub Pages apps share an origin; keep each repository's offline files separate.
const PREFIX = 'biologie-pwa:' + new URL(self.registration.scope).pathname + ':';
const CACHE = PREFIX + '97bd1775ba00';
const ASSETS = ['./', './index.html', './Biologie_Klasse5_Illustrationen.html', './pwa.js', './learning-sync.js', './learning-assessments.js', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS.map(url => new Request(url, {cache: 'reload'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        if (response.ok) return response;
      } catch (_) {}
      return await cache.match('./index.html');
    })());
  } else {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      return await cache.match(request, {ignoreSearch:true}) || fetch(request);
    })());
  }
});
