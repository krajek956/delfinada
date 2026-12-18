/* Planer Ady — service worker
 * - działanie offline (pliki aplikacji w pamięci podręcznej)
 * - kliknięcie w powiadomienie otwiera planer
 * - okresowa synchronizacja (Android/Chrome po instalacji): przypomnienia nawet przy zamkniętej aplikacji
 */
const VERSION = 'planer-ady-v1.1.2';
const DATA = 'planer-ady-data';
const FILES = [
  './',
  './index.html',
  './app.css',
  './manifest.webmanifest',
  './js/main.js',
  './js/store.js',
  './js/util.js',
  './js/ui.js',
  './js/views.js',
  './js/week.js',
  './js/sheets.js',
  './js/ics.js',
  './js/sync.js',
  './js/backend.js',
  './js/account.js',
  './js/config.js',
  './vendor/supabase.js',
  './fonts/bigshoulders-latin.woff2',
  './fonts/bigshoulders-latinext.woff2',
  './fonts/instrument-latin.woff2',
  './fonts/instrument-latinext.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/badge-96.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('planer-ady-v') && k !== VERSION).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

// Najpierw sieć (świeża wersja), a bez internetu — kopia z pamięci.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return; // Supabase i inne domeny — bez pośrednictwa
  e.respondWith(
    (async () => {
      const cache = await caches.open(VERSION);
      try {
        const fresh = await fetch(req);
        if (fresh.ok) cache.put(req, fresh.clone());
        return fresh;
      } catch {
        return (await cache.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? cache.match('./index.html') : Response.error());
      }
    })()
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './#dzis', self.registration.scope).href;
  e.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const win = all.find((c) => c.url.startsWith(self.registration.scope));
      if (win) {
        await win.focus();
        return win.navigate ? win.navigate(url) : null;
      }
      return self.clients.openWindow(url);
    })()
  );
});

// Obudzenie w tle: sprawdź, czy trzeba przypomnieć o telefonie do klienta.
self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'przypomnienia') e.waitUntil(checkReminders());
});

async function checkReminders() {
  const cache = await caches.open(DATA);
  const res = await cache.match('reminders.json');
  if (!res) return;
  const { hours, upcoming } = await res.json();
  const seenRes = await cache.match('sw-notified.json');
  const seen = new Set(seenRes ? await seenRes.json() : []);
  const now = Date.now();
  const hs = [...hours].sort((a, b) => a - b);
  for (const l of upcoming) {
    if (l.start <= now) continue;
    const h = hs.find((x) => now >= l.start - x * 36e5);
    if (h === undefined || l.done?.[h]) continue;
    const key = `${l.id}|${l.date}|${l.time}|${h}`;
    if (seen.has(key)) continue;
    seen.add(key);
    await self.registration.showNotification(`☎ Zadzwoń: ${l.name}`, {
      body: `Zajęcia ${l.date.slice(8)}.${l.date.slice(5, 7)} o ${l.time} — potwierdź (${h} h przed).`,
      tag: key,
      icon: 'icons/icon-192.png',
      badge: 'icons/badge-96.png',
      data: { url: './#dzis' },
    });
  }
  await cache.put('sw-notified.json', new Response(JSON.stringify([...seen].slice(-300))));
}
