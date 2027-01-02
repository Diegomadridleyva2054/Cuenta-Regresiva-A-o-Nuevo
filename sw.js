// Service worker de la cuenta regresiva de Año Nuevo.
// Al publicar cambios en index.html o en los archivos de la app, sube VERSION (por ejemplo 'nye-2027-v2').
const VERSION = 'nye-2027-v8';
const SHELL = ['./', 'index.html', 'styles.css', 'Mundo.jpeg', 'manifest.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'banner.jpg'];

self.addEventListener('install', (event) => {
  // Sin skipWaiting aquí: la página muestra el aviso "Actualizar" y activa la versión nueva al confirmar.
  event.waitUntil(caches.open(VERSION).then((cache) =>
    // Si falta un archivo, el resto se instala igual.
    Promise.all(SHELL.map((url) => cache.add(url).catch(() => {})))));
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== VERSION) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Audio, vídeo y peticiones de rango van directamente a la red: son demasiado grandes para la caché.
  if (request.destination === 'audio' || request.destination === 'video' || request.headers.has('range')) return;
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(new URL('index.html', self.registration.scope).href, request));
  } else {
    event.respondWith(cacheFirst(request));
  }
});

async function networkFirst(key, request) {
  const cache = await caches.open(VERSION);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(key, response.clone());
    return response;
  } catch {
    return (await cache.match(key)) || Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request);
  if (hit) return hit;
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    return Response.error();
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) =>
    list.length ? list[0].focus() : self.clients.openWindow(self.registration.scope)));
});
