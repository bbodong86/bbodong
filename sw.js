// 앱 화면 파일만 보관한다. 항상 새 파일을 먼저 받고, 인터넷이 안 될 때만 보관본을 쓴다 (시세·키·기록은 여기서 다루지 않음)
const C = 'imjang-shell-1';
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(['./', 'manifest.webmanifest', 'icon-192.png'])).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('imjang-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url), nav = r.mode === 'navigate';
  if (r.method === 'GET' && u.origin === location.origin && /\/(zone\/\w+|mid)\.json$/.test(u.pathname)) return e.respondWith(caches.open(C).then(async c => await c.match(r.url) || fetch(r).then(f => { if (f.ok) c.put(r.url, f.clone()); return f; })));
  if (r.method !== 'GET' || u.origin !== location.origin || !nav && !/\.(js|css|png|webmanifest)$/.test(u.pathname)) return;
  e.respondWith((async () => {
    const c = await caches.open(C);
    try { const f = await fetch(r.url, { cache: 'no-cache' }); if (f.ok && !f.redirected) c.put(nav ? './' : r.url, f.clone()); return f; }
    catch (x) { return await c.match(nav ? './' : r.url) || await c.match(r.url, { ignoreSearch: true }) || Response.error(); }
  })());
});
