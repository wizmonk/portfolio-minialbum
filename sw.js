const CACHE_NAME = 'portfolio-zine-studio-v14';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './pdf-exporter.js',
  './app.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './samples/p01.jpg',
  './samples/p02.jpg',
  './samples/p03.jpg',
  './samples/p04.jpg',
  './samples/p05.jpg',
  './samples/p06.jpg',
  './samples/p07.jpg',
  './samples/p08.jpg',
  './samples/p09.jpg',
  './samples/p10.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  // 매뉴얼 PDF/이미지는 캐시하지 않고 항상 네트워크에서 받는다 (최신본 보장, 캐시 용량 절약)
  if (new URL(event.request.url).pathname.includes('/manual/')) return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
        }
        return res;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
