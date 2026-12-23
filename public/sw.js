/* ============================================================
   MyLabourRights — Service Worker
   App shell: network first (a new deploy shows on the next visit), with the
   cached copy when offline or when the network takes over 3 seconds.
   Static assets: cache-first. Fonts: stale-while-revalidate.
   AI/payment API: network-only with graceful offline fallback.
   Bump CACHE_VERSION whenever you deploy a new build.
   ============================================================ */

const CACHE_VERSION = 'mlr-v7';
const SHELL_CACHE   = CACHE_VERSION + '-shell';
const FONT_CACHE    = CACHE_VERSION + '-fonts';
const DATA_CACHE    = CACHE_VERSION + '-data';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './fonts/fraunces-latin-opsz-normal.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => !k.startsWith(CACHE_VERSION)).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

/* Allow the page to trigger an immediate update */
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting' || event.data === 'SKIP_WAITING') self.skipWaiting();
});

const isShell = (url) =>
  url.origin === location.origin &&
  (url.pathname === '/' || url.pathname.endsWith('/index.html'));

const isFont = (url) =>
  (url.origin === location.origin && url.pathname.startsWith('/fonts/'));

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  /* Netlify functions (AI, payment): straight to the network. When offline the
     request fails and the app itself switches to its built-in guidance. */
  if (url.pathname.startsWith('/.netlify/')) return;

  if (event.request.method !== 'GET') return;

  /* ── Fonts — stale-while-revalidate ────────────────── */
  if (isFont(url)) {
    event.respondWith(
      caches.open(FONT_CACHE).then((cache) =>
        caches.match(event.request).then((cached) => {
          const fresh = fetch(event.request).then((res) => {
            if (res && res.status === 200) cache.put(event.request, res.clone());
            return res;
          }).catch(() => cached);
          return cached || fresh;
        })
      )
    );
    return;
  }

  /* ── App shell — network first, cache as fallback ─────────── */
  if (isShell(url) || event.request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const network = fetch('./index.html', { cache: 'no-cache' }).then((res) => {
        if (res && res.ok) cache.put('./index.html', res.clone());
        return res;
      });
      const cached = await cache.match('./index.html');
      if (!cached) return network;
      const slow = new Promise((resolve) => setTimeout(() => resolve(cached), 3000));
      return Promise.race([network.then((r) => (r && r.ok ? r : cached)).catch(() => cached), slow]);
    })());
    return;
  }

  /* ── Static assets — cache-first, then network ───────────── */
  event.respondWith(
    caches.open(DATA_CACHE).then((cache) =>
      cache.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          // a missing file is answered with the app page: do not cache that as an asset
          const html = (response.headers.get('content-type') || '').includes('text/html');
          if (response && response.status === 200 && !html && url.origin === location.origin) {
            cache.put(event.request, response.clone());
          }
          return response;
        }).catch(() => {
          if (event.request.mode === 'navigate') return caches.match('./index.html');
        });
      })
    )
  );
});
