// Service Worker: تخزين ملفات التطبيق للعمل دون إنترنت
const V = 'mazra3ti-v1';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/style.css', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/util.js', 'js/defaults.js', 'js/data.js', 'js/db.js', 'js/calc.js', 'js/charts.js', 'js/xlsx.js', 'js/ui.js', 'js/entities.js', 'js/views.js', 'js/views2.js', 'js/views3.js', 'js/reports.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(V).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
