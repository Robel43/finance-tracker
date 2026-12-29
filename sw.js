const CACHE = 'birrtrack-2.0.0-preview.5-ui.10';
const ASSETS = [
  './', './index.html', './styles.css?v=preview.5-ui.10', './interaction-ui.css?v=preview.5-ui.10', './PlusJakartaSans.ttf', './OFL.txt', './app.js?v=preview.5-ui.10', './lib.js', './manifest.webmanifest',
  './icons/birrtrack-192-v2.png', './icons/birrtrack-512-v2.png'
];

// 'reload' skips the HTTP cache, so a new version never installs stale files.
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))));
});

// The new version waits until the user taps "Update now" or fully closes the app.
self.addEventListener('message', event => { if (event.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('birrtrack-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(event.request);
    if (cached) return cached;
    if (event.request.mode === 'navigate') return fetch(event.request).catch(() => cache.match('./index.html'));
    return fetch(event.request);
  }));
});
