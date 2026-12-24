const CACHE_NAME = 'bujo-zen-v3';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './app.orchestrator.js',
  './core/clock.service.js',
  './core/schema.validator.js',
  './core/storage.indexeddb.js',
  './core/sync.merge.js',
  './features/tasks.service.js',
  './features/taxonomy.catalog.js',
  './features/timeblock.planner.js',
  './features/pomodoro.engine.js',
  './features/ram-queue.service.js',
  './features/carryover.planner.js',
  './features/analytics.heatmap.js',
  './features/prompt-generator.service.js',
  './features/print.export.js',
  './ui/theme-zen.css',
  './ui/print-letter.css',
  './ui/views.board.js',
  './ui/views.calendar.js',
  './ui/views.analytics.js',
  './ui/views.print-sheets.js',
  './ui/taxonomy.selectors.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html'));
    })
  );
});
