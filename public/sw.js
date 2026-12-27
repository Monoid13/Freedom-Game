/*
 * Offline play. With a network the page itself always comes from there, so an update is never hidden.
 * Without one it comes from a kept copy, and a copy is only ever used when it is whole: the page and every file it names,
 * fetched together, with a mark that is written last. Nothing is added to a copy later, so two builds never mix.
 */
const PREFIX = 'vesperstone:';
const MARK = './whole';
const HASHED = /\/assets\/[^/]+-[\w-]{8,}\.\w+$/;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const nameOf = async (list) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(list.join('\n')));
  return PREFIX + [...new Uint8Array(digest, 0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
};
const isWhole = async (cache, list = []) => {
  for (const u of [MARK, ...list]) if (!(await cache.match(u))) return false;
  return true;
};

/** From the newest whole copy. */
const kept = async (request) => {
  for (const name of (await caches.keys()).reverse()) {
    if (!name.startsWith(PREFIX)) continue;
    const cache = await caches.open(name);
    const hit = (await cache.match(MARK)) && (await cache.match(request, { ignoreSearch: true, ignoreVary: true }));
    if (hit) return hit;
  }
  return undefined;
};

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  // A name with a hash of its content in it means the same file for ever, whichever copy it is in.
  if (HASHED.test(url.pathname)) e.respondWith(kept(request).then((hit) => hit || fetch(request)));
  else e.respondWith(fetch(request, request.mode === 'navigate' ? { cache: 'no-cache' } : undefined).catch(async () => (await kept(request)) || Response.error()));
});

/** Keep a whole copy of the build that consists of these files, the page first. True when there is one. */
const keep = async (list) => {
  const name = await nameOf(list);
  const cache = await caches.open(name);
  if (!(await isWhole(cache, list))) {
    await cache.delete(MARK);
    const got = await Promise.all(list.map(async (u, i) => { const r = await fetch(u, i ? undefined : { cache: 'no-cache' }); if (!r.ok) throw new Error(u); return r; }));
    // The page on the server may be newer than the one that asked. Then its own files are kept when it runs.
    const page = await got[0].clone().text();
    if (!list.every((u) => !HASHED.test(new URL(u).pathname) || page.includes(u.split('/').pop()))) { await caches.delete(name); return false; }
    await Promise.all(list.map((u, i) => cache.put(u, got[i])));
    await cache.put(MARK, new Response(''));
  }
  for (const other of await caches.keys()) if (other.startsWith('vesperstone') && other !== name) await caches.delete(other);
  return true;
};

let last = Promise.resolve();
self.addEventListener('message', (e) => {
  const list = e.data && e.data.files;
  if (!Array.isArray(list) || !list.length) return;
  // One after the other: two open pages must not fill the same copy at once.
  last = last.then(() => keep(list)).catch(() => false).then((whole) => { if (whole) e.source?.postMessage({ offline: 'ready' }); });
  e.waitUntil(last);
});
