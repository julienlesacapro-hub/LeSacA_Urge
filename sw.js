/* LeSacA_Urge - service worker (fonctionnement hors ligne)
   ©2026 LESACA Julien - Tous droits reserves. */
const VERSION = '1.1.0'; // a aligner avec index.html (?v=) et js/config.js
const CACHE = 'lsu-v' + VERSION;
const V = '?v=' + VERSION;
const ASSETS = ['./', 'index.html', 'manifest.webmanifest', 'css/styles.css' + V,
  'js/config.js' + V, 'js/core.js' + V, 'js/crypto.js' + V, 'js/sync.js' + V, 'js/seed.enc.js' + V, 'js/app.js' + V,
  'icons/icon-32.png', 'icons/icon-64.png', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return; // jamais la base distante
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(res => {
    const copy = res.clone();
    if (res.ok) caches.open(CACHE).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request).then(r => r || caches.match(e.request, { ignoreSearch: true })).then(r => r || caches.match('index.html'))));
});
