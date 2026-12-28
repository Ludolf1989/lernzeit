// Lernzeit service worker: keeps the app working offline.
// Bump CACHE when any app file changes, so phones fetch the new version.
const CACHE = 'lernzeit-v2.10.0';
const KEEP = ['lernzeit-assets']; // game graphics imported on this device: never delete
const FILES = ['./', 'index.html', 'app.js', 'game.js', 'stage.js', 'run.js', 'plat.js', 'rooms.js', 'qmap.js', 'quest.js', 'mathe.js', 'dev.js', 'badges.js', 'style.css', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
const EXTRA = ['icons/logo.png']; // pictures only: a missing one must not block the update

self.addEventListener('install', e => {
  // cache: 'reload' skips the HTTP cache, so a new version never stores old app files
  const get = f => new Request(f, { cache: 'reload' });
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(get)).then(() => Promise.all(EXTRA.map(f => c.add(get(f)).catch(() => {})))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && !KEEP.includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => req.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
