/* DepotMate offline support: keeps the app files on the phone so it opens without a network.
   Records are saved by the app itself and sent to the sheet when the network returns. */
const CACHE = 'depotmate-v4';
const FILES = ['./', './index.html', './manifest.json', './depotmate-192.png', './depotmate-512.png',
  './sector-sales-192.png', './sector-security-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== 'depotmate-live').map(k => caches.delete(k))))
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

/* ---------- Live updates: a notification with the phone's own message sound ---------- */
async function liveText() {                               // an empty knock: ask the team sheet for the newest update
  const c = await caches.open('depotmate-live'), r = await c.match('./live.json'), me = r && await r.json();
  if (!me || !me.id || !me.lk) return null;
  const j = await (await fetch('https://script.google.com/macros/s/' + me.id + '/exec', { method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'live', lk: me.lk }) })).json();
  const e = (j.feed || []).filter(x => x.p).pop();
  return e ? { t: e.w, b: e.x, k: e.k, n: e.n } : null;
}
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let m = null;
    try { m = e.data ? e.data.json() : await liveText(); } catch (x) {}
    m = m || { t: '', b: 'There is a new live update.', k: 'msg' };
    (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).forEach(c => c.postMessage({ live: m }));
    await self.registration.showNotification('DepotMate' + (m.t ? ' · ' + m.t : ''), {
      body: m.b, icon: './depotmate-192.png', tag: 'dm-' + (m.k === 'msg' ? 'msg' + (m.n || Date.now()) : m.k), renotify: true, vibrate: [200, 100, 200] });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const url = new URL('./?app=live', self.registration.scope).href;
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const live = open.find(c => c.url.includes('app=live'));
    if (live) return live.focus();
    return self.clients.openWindow(url);                  // never moves someone away from a count he is typing
  })());
});
