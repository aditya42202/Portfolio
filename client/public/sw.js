const CACHE = "portfolio-shell-v1";
const PUBLIC_ASSETS = ["/", "/manifest.webmanifest"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(PUBLIC_ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))
  ));
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  const requestUrl = new URL(event.request.url);
  if (event.request.method !== "GET" || requestUrl.origin !== self.location.origin ||
      requestUrl.pathname === "/api" || requestUrl.pathname.startsWith("/api/")) return;
  event.respondWith(fetch(event.request).catch(() =>
    caches.match(event.request).then(response => response || caches.match("/"))
  ));
});
