// Offline-first PWA Service Worker for Trail Rider 3D (2027 Edition)
const CACHE = "trail-rider-3d-2027-v3";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./favicon.svg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/og-image.png",
  "./css/style.css",
  "./js/main.js",
  "./js/config.js",
  "./js/util.js",
  "./js/track.js",
  "./js/physics.js",
  "./js/save.js",
  "./js/world.js",
  "./js/bike.js",
  "./js/effects.js",
  "./js/input.js",
  "./js/ui.js",
  "./js/audio.js",
  "./vendor/three.module.js",
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request).then(cached => {
      const fresh = fetch(e.request).then(res => {
        if (res && res.ok) caches.open(CACHE).then(c => c.put(e.request, res.clone()));
        return res;
      }).catch(() => cached);
      return cached || fresh;
    })
  );
});
