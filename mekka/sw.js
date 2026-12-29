// Gemmer hele appen på telefonen, så den virker uden internet.
const LAGER = 'mekka-3';
const FILER = ['./', 'style.css', 'app.js', 'retning.js', 'wmm.js', 'steder.json', 'manifest.webmanifest',
  'fonts/vazirmatn.woff2', 'icons/ikon-180.png', 'icons/ikon-192.png', 'icons/ikon-512.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(LAGER).then(c => c.addAll(FILER.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('mekka-') && n !== LAGER).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r ?? fetch(e.request)));
});
