/* Straka — service worker (instructor console PWA)
 * - App shell is cached so the console opens instantly and shows a friendly page offline.
 * - Pages are network-first (you always get the newest version when online).
 * - Supabase, Paystack and every non-GET request are NEVER cached or touched.
 * Bump VERSION whenever you want every device to pick up a fresh shell.
 */
const VERSION = 'v8';
const SHELL_CACHE = 'straka-shell-' + VERSION;
const RUNTIME_CACHE = 'straka-runtime-' + VERSION;

const PRECACHE = [
  '/instructor/console-ui.css',
  '/instructor/identity-ui.js',
  '/instructor/dashboard-ui.js',
  '/js/sdk-loader.js',
  '/js/service-card.js',
  '/assets/service-cards.css',
  '/instructor/index.html',
  '/instructor/offline.html',
  '/instructor/manifest.webmanifest',
  '/js/supabase.js',
  '/assets/icons/icon-192.png',
  '/assets/icons/icon-512.png',
  '/assets/icons/apple-touch-icon.png',
  '/assets/icons/favicon.svg'
];

/* Cross-origin hosts that are safe to cache (libraries + fonts only). */
const CDN_HOSTS = ['cdn.jsdelivr.net', 'cdn.tailwindcss.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
/* Never touch these. */
const NEVER = [/supabase\.(co|in)$/, /paystack\.(co|com)$/, /^js\.paystack\.co$/];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    /* tolerant precache: one missing file must not break the install */
    await Promise.all(PRECACHE.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => {})));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = [SHELL_CACHE, RUNTIME_CACHE];
    const names = await caches.keys();
    await Promise.all(names.filter((n) => /^straka-(shell|runtime)-/.test(n) && !keep.includes(n)).map((n) => caches.delete(n)));
    if (self.registration.navigationPreload) { try { await self.registration.navigationPreload.enable(); } catch (e) {} }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

function isNever(url) { return NEVER.some((re) => re.test(url.hostname)); }

async function networkFirstPage(event) {
  const req = event.request;
  const url = new URL(req.url);
  try {
    const preload = await event.preloadResponse;
    const res = preload || await fetchWithTimeout(req, 6000);
    /* keep a copy of console pages for offline use (never admin / auth) */
    if (res && res.ok && !/\/(admin|auth)/.test(url.pathname)) {
      const copy = res.clone();
      caches.open(SHELL_CACHE).then((c) => c.put(req, copy)).catch(() => {});
    }
    return res;
  } catch (err) {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    if (url.pathname === '/' || url.pathname.endsWith('/instructor/index.html')) {
      const shell = await caches.match('/instructor/index.html');
      if (shell) return shell;
    }
    return (await caches.match('/instructor/offline.html')) || new Response('You are offline.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
  }
}

function fetchWithTimeout(req, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(req).then((r) => { clearTimeout(t); resolve(r); }, (e) => { clearTimeout(t); reject(e); });
  });
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(req);
  const network = fetch(req).then((res) => {
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {});
    return res;
  }).catch(() => cached);
  return cached || network;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!/^https?:$/.test(url.protocol) || isNever(url)) return;

  if (req.mode === 'navigate') { event.respondWith(networkFirstPage(event)); return; }

  if (url.origin === self.location.origin) {
    if (/^\/(assets|js)\//.test(url.pathname) || /\.(png|jpg|jpeg|svg|webp|ico|woff2?|css|js)$/.test(url.pathname)) {
      event.respondWith(staleWhileRevalidate(req));
    }
    return; /* everything else same-origin: default network behaviour */
  }
  if (CDN_HOSTS.includes(url.hostname)) event.respondWith(staleWhileRevalidate(req));
});

/* ---- notifications ---- */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/instructor/index.html';
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin) {
        await c.focus();
        if (event.notification.data && event.notification.data.page) c.postMessage({ type: 'OPEN_PAGE', page: event.notification.data.page });
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});

/* Ready for Web Push later: shows whatever JSON {title, body, url} a push server sends. */
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { title: 'Straka', body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(d.title || 'Straka', {
    body: d.body || '', icon: '/assets/icons/icon-192.png', badge: '/assets/icons/favicon-48.png',
    tag: d.tag || 'straka', data: { url: d.url || '/instructor/index.html', page: d.page || null }
  }));
});
