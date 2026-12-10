/* أمنية — offline shell */
var CACHE = 'omnia-v3-16';
var FILES = [
  './',
  './index.html',
  './assets/styles.css',
  './assets/omnia-app.js',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/fonts/cairo-arabic.woff2',
  './assets/wall-default.webp',
  './assets/wall-default.jpg',
  './assets/vendor/pdf.min.js',
  './assets/vendor/pdf.worker.min.js',
  './manifest.webmanifest'
];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) { return cache.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (event) {
  var url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  event.respondWith(caches.match(event.request).then(function (hit) {
    if (hit) return hit;
    return fetch(event.request).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
      return res;
    }).catch(function () { return caches.match('./index.html'); });
  }));
});
