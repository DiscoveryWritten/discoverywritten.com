// Story Maps offline: keeps the planner page and everything it loaded from this origin, so it opens
// with no network. Network first, so a deploy shows up on the next online visit; the cache answers
// only when the network does not. /api/ is never cached: a send or a status check is live or nothing.
// Scope is /storymaps (the page, /storymaps.html and /storymaps/*), registered by js/storymap.js.
const CACHE = 'storymaps-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('storymaps-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const r = await fetch(e.request);
      if (r.ok && r.type === 'basic') cache.put(e.request, r.clone());
      return r;
    } catch {
      const hit = await cache.match(e.request, { ignoreSearch: false }) || (e.request.mode === 'navigate' && await cache.match('/storymaps.html'))
        || (e.request.mode === 'navigate' && await cache.match('/storymaps'));
      return hit || Response.error();
    }
  })());
});
