// GitHub Pages apps share an origin; keep each repository's offline files separate.
// One build id per release (build-cache.mjs). Pages request "<file>?v=<build>" and this worker matches
// those URLs exactly, so files of different releases are never mixed.
const PREFIX = 'biologie-pwa:' + new URL(self.registration.scope).pathname + ':';
const BUILD = 'e709d91186c1';
const CACHE = PREFIX + BUILD;
const ASSETS = ['./', './index.html', './tierwelt.html', './Biologie_Klasse5_Illustrationen.html', './vendor/jsQR-1.4.0.js', './manifest.webmanifest', './install.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png', './pwa.js?v=e709d91186c1', './learning-sync-device.js?v=e709d91186c1', './learning-assessments.js?v=e709d91186c1', './bioquest/app.css?v=e709d91186c1', './bioquest/atlas.css?v=e709d91186c1', './bioquest/diagrams.js?v=e709d91186c1', './bioquest/engine.js?v=e709d91186c1', './bioquest/photo-atlas.js?v=e709d91186c1', './bioquest/skeletons.js?v=e709d91186c1', './content/curriculum.json?v=e709d91186c1', './content/glossar.json?v=e709d91186c1', './content/sources.json?v=e709d91186c1', './content/atlas-photos.json?v=e709d91186c1', './content/modules/skelett.json?v=e709d91186c1', './img/atlas/hund.jpg?v=e709d91186c1', './img/atlas/katze.jpg?v=e709d91186c1', './img/atlas/mensch.jpg?v=e709d91186c1', './img/atlas/pferd.jpg?v=e709d91186c1'];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map(url => new Request(url, {cache: 'reload'})));
    // Activate at once: an open page keeps the files it already loaded; the next start uses this release.
    await self.skipWaiting();
  })());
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
    // Pages: network first (newest release), offline from this release's cache.
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      // Revalidate the start page even while Chrome's HTTP cache is fresh.
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        if (self.navigator.onLine !== false) {
          const response = await fetch(request, {cache: 'no-cache', signal: controller.signal});
          if (response.ok) return response;
        }
      } catch (_) {} finally { clearTimeout(timer); }
      return await cache.match(request, {ignoreSearch: true}) || await cache.match('./index.html');
    })());
  } else {
    // Files: exact URL incl. "?v=<build>"; anything else comes from the network.
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      return await cache.match(request) || fetch(request);
    })());
  }
});
