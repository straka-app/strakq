/* Client Passport service worker. Run scripts/build-client-pwa.mjs before deploying. */
const VERSION = 'client-pwa-bab8a0476206d4e1';
const CACHE = 'client-straka-shell-' + VERSION;
const SHELL_FILES = [
  "/clients/index.html",
  "/clients/offline.html",
  "/clients/manifest.webmanifest",
  "/clients/console-ui.css",
  "/clients/console-settings.js",
  "/clients/profile-ui.js",
  "/clients/pwa.js",
  "/clients/pwa-ui.css",
  "/js/sdk-loader.js",
  "/js/connections.js",
  "/js/service-card.js",
  "/assets/service-cards.css",
  "/assets/icons/icon-192.png",
  "/assets/icons/icon-512.png",
  "/assets/icons/maskable-512.png",
  "/assets/icons/apple-touch-icon.png"
];
const publicFiles = new Set(SHELL_FILES);

self.addEventListener('install', event => {
  // A complete shell is required before an update is offered.
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll(SHELL_FILES.map(path => new Request(path, {cache:'reload'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith('client-straka-shell-') && n !== CACHE)
      .map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

async function networkWithTimeout(request, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try { return await fetch(request, {signal:controller.signal,cache:'no-cache'}); }
  finally { clearTimeout(timer); }
}
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  // Never cache API requests, credentials, cross-origin resources or writes.
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      request.headers.has('authorization')) return;
  const clientPage = url.pathname === '/clients/' || url.pathname === '/clients/index.html';
  if (request.mode === 'navigate' && clientPage) {
    event.respondWith((async () => {
      try { return await networkWithTimeout(request, 6000); }
      catch (e) {
        return (await (await caches.open(CACHE)).match('/clients/offline.html')) ||
          new Response('You are offline.', {status:503, headers:{'Content-Type':'text/plain'}});
      }
    })());
    return;
  }
  if (!publicFiles.has(url.pathname) || clientPage || url.pathname === '/clients/index.html') return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // Use fresh public files online. The installed shell remains available offline.
      const response = await networkWithTimeout(request, 6000);
      if (response.ok && !response.redirected && response.type === 'basic') {
        await cache.put(url.origin + url.pathname, response.clone()).catch(() => {});
      }
      return response;
    } catch (e) {
      return (await cache.match(url.origin + url.pathname)) ||
        new Response('Unavailable offline', {status:503});
    }
  })());
});
