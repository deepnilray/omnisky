// Keeps the page itself opening if the web host is unreachable. Network first, so updates arrive.
const C = 'omnisky-v14', FILES = ['./', 'index.html', 'help.html', 'style.css?v=14', 'core.js?v=14', 'app.js?v=14', 'registry.json', 'names.js?v=14', 'names.json?v=14', 'icon.svg', 'manifest.json'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x))))));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(C).then(c => c.put(u.pathname + (u.search.startsWith('?v=') ? u.search : ''), copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
