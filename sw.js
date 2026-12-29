const CACHE = 'birrtrack-2.0.0-preview.5-ui.20';
const ASSETS = [
  './', './index.html', './styles.css?v=preview.5-ui.20', './interaction-ui.css?v=preview.5-ui.20', './PlusJakartaSans.ttf', './OFL.txt', './app.js?v=preview.5-ui.20', './lib.js?v=preview.5-ui.20', './manifest.webmanifest',
  './icons/birrtrack-192-v2.png', './icons/birrtrack-512-v2.png'
];

// 'reload' skips the HTTP cache, so a new version never installs stale files.
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const responses = [];
    // Verify and drain each response before starting another request. This
    // prevents a constrained browser's connection pool from stalling install.
    for (const u of ASSETS) {
      const request = new Request(new URL(u, self.registration.scope).href, { cache: 'reload' });
      const response = await fetch(request);
      if (!response.ok) throw new Error('Missing app asset: ' + u);
      const mime = response.headers.get('content-type') || '';
      // Pages' SPA fallback can return HTML for a missing CSS or module URL.
      // Do not activate an incomplete or mixed-version offline application.
      if (/\.css(?:\?|$)/.test(u) && !/^text\/css\b/i.test(mime)) throw new Error('Invalid stylesheet: ' + u);
      if (/\.js(?:\?|$)/.test(u) && !/(?:java|ecma)script/i.test(mime)) throw new Error('Invalid script: ' + u);
      await response.clone().arrayBuffer();
      responses.push([request,response]);
    }
    for (const [request,response] of responses) await cache.put(request,response);
  })());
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
    if (event.request.mode === 'navigate') return fetch(event.request).catch(() => cache.match(new URL('./index.html',self.registration.scope).href));
    return fetch(event.request);
  }));
});
