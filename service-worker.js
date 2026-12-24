// Change this name when the app shell changes so existing installs replace stale cached files.
const CACHE_NAME = "ferntools-shell-v21";

// Only app files belong here; user project files must never be copied into the shared cache.
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles/styles.css",
  "./scripts/app.js",
  "./manifest.webmanifest",
  "./assets/icon.png",
  "./assets/ferntools-wordmark.png",
];

// Precache the interface and activate the updated worker without waiting for every old tab to close.
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

// Remove older app-shell caches so previous UI and scripts cannot stay pinned on the device.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
    )),
  );
  self.clients.claim();
});

// Try the network first for updates, then use the saved app shell when the device is offline.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request).then((response) => {
      if (response.ok && response.type === "basic") {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
      }
      return response;
    }).catch(async () => {
      const cached = await caches.match(event.request);
      if (cached) return cached;
      if (event.request.mode === "navigate") {
        return (await caches.match("./index.html")) || Response.error();
      }
      return Response.error();
    }),
  );
});
