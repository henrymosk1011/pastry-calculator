// Lets the app open with no internet. It keeps a copy of the app itself and of photos.
// It never touches the API, so data always comes from the server or from the device's own saved copy.

const SHELL = 'shell-v1';
const PHOTOS = 'photos-v1';

function assetsIn(html) {
  return [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((match) => match[1]);
}

async function keepShell(response) {
  const cache = await caches.open(SHELL);
  const html = await response.clone().text();
  await cache.put('/', response.clone());
  const wanted = new Set(assetsIn(html));
  await Promise.all([...wanted].map(async (url) => (await cache.match(url)) || cache.add(url).catch(() => {})));
  // Clear out files from older versions of the app.
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/assets/') && !wanted.has(path)) await cache.delete(request);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const response = await fetch('/', { cache: 'no-store' });
      if (response.ok) await keepShell(response);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name !== SHELL && name !== PHOTOS) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

async function page(event) {
  try {
    const response = await fetch(event.request);
    if (response.ok) event.waitUntil(keepShell(response.clone()));
    return response;
  } catch {
    const cached = await caches.match('/', { cacheName: SHELL });
    return cached || Response.error();
  }
}

async function cacheFirst(cacheName, request) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function networkFirst(request) {
  const cache = await caches.open(SHELL);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch {
    return (await cache.match(request)) || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/photos/')) {
    event.respondWith(cacheFirst(PHOTOS, request));
    return;
  }
  if (url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(page(event));
    return;
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(SHELL, request));
    return;
  }
  event.respondWith(networkFirst(request));
});
