// Bloom service worker: lets the app open offline from the home screen.
// Built files in /assets/ have fingerprinted names, so they are served cache first.
// Everything else (the page, manifest, icons) is network first, so updates always
// show up, with the cache as an offline fallback. Network fetches skip the browser's
// own HTTP cache (GitHub Pages lets it keep pages for 10 minutes), so a new version
// shows up the next time the app opens.
const CACHE = 'bloom-cache-v15';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest'])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;

  const fresh = (cacheKey) =>
    fetch(request.mode === 'navigate' ? request.url : request, { cache: 'no-store' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(cacheKey, copy));
        }
        return res;
      })
      .catch(() => caches.match(cacheKey));

  if (request.mode === 'navigate') {
    event.respondWith(fresh('./'));
    return;
  }

  if (!new URL(request.url).pathname.includes('/assets/')) {
    event.respondWith(fresh(request));
    return;
  }

  event.respondWith(caches.match(request).then((hit) => hit || fresh(request)));
});
