/*
 * Offline play. The page itself always comes from the network when there is one, so an update is never hidden;
 * only files whose names contain a hash of their content are served from the cache first.
 */
const CACHE = 'vesperstone';
const HASHED = /\/assets\/[^/]+-[\w-]{8,}\.\w+$/;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const keep = async (request, response) => {
  if (response.ok) await (await caches.open(CACHE)).put(request, response.clone());
  return response;
};

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (HASHED.test(url.pathname)) {
    e.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((r) => keep(request, r))));
  } else {
    e.respondWith(fetch(request, request.mode === 'navigate' ? { cache: 'no-cache' } : undefined).then((r) => keep(request, r))
      .catch(async () => (await caches.match(request, { ignoreSearch: true })) || Response.error()));
  }
});

/* The page lists what it is made of: fetch what is missing, forget what an older build left behind. */
self.addEventListener('message', (e) => {
  const list = e.data && e.data.files;
  if (!Array.isArray(list)) return;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const wanted = new Set(list);
    await Promise.all(list.map(async (u) => { if (!(await cache.match(u))) await cache.add(u).catch(() => undefined); }));
    for (const r of await cache.keys()) if (HASHED.test(new URL(r.url).pathname) && !wanted.has(r.url)) await cache.delete(r);
  })());
});
