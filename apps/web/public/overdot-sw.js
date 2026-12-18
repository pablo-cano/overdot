const cacheName = 'overdot-public-offline-v2';
const offline = new URL('/offline', globalThis.location.origin).href;

globalThis.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const response = await fetch(offline, { credentials: 'omit', redirect: 'error', cache: 'no-store' });
    if (!response.ok || response.url !== offline || response.headers.get('x-overdot-public-shell') !== '1') throw new Error('Public offline page unavailable.');
    await (await globalThis.caches.open(cacheName)).put(offline, response);
    await globalThis.skipWaiting();
  })());
});

globalThis.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await globalThis.caches.keys()) {
      if (name.startsWith('overdot-public-offline-') && name !== cacheName) await globalThis.caches.delete(name);
    }
    await globalThis.clients.claim();
  })());
});

globalThis.addEventListener('notificationclick', (event) => {
  if (event.notification.tag !== 'overdot-workspace-activity') return;
  event.notification.close();
  event.waitUntil((async () => {
    const path = new URL('/workspace/notifications', globalThis.location.origin).href;
    for (const client of await globalThis.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
      if (client.url === path && 'focus' in client) { await client.focus(); return; }
    }
    await globalThis.clients.openWindow(path);
  })());
});

globalThis.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.mode !== 'navigate' || request.method !== 'GET' || new URL(request.url).origin !== globalThis.location.origin || new URL(request.url).pathname.startsWith('/api/')) return;
  event.respondWith(fetch(request, { cache: 'no-store' }).catch(async () =>
    (await (await globalThis.caches.open(cacheName)).match(offline)) ?? Response.error()));
});
