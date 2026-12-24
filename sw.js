/* DepotMate offline support: keeps the app files on the phone so it opens without a network.
   Records are saved by the app itself and sent to the sheet when the network returns. */
const CACHE = 'depotmate-v3';
const FILES = ['./', './index.html', './manifest.json', './depotmate-192.png', './depotmate-512.png',
  './sector-sales-192.png', './sector-security-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;                       // sheet saves go straight to the network
  const url = new URL(req.url);
  if (url.hostname.endsWith('script.google.com') || url.hostname.endsWith('googleusercontent.com')) return;

  if (req.mode === 'navigate' || url.origin === location.origin) {
    // App files: try the network first (so updates arrive), fall back to the saved copy offline
    // Every page (Logistics, Sales, Security) is the same file, so one saved copy serves them all
    const page = req.mode === 'navigate', key = page ? './index.html' : req;
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      return res;
    }).catch(() => caches.match(key)));
    return;
  }
  if (url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com')) {
    // Fonts: use the saved copy, refresh it in the background
    e.respondWith(caches.match(req).then(hit => {
      const net = fetch(req).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return res; }).catch(() => hit);
      return hit || net;
    }));
  }
});
