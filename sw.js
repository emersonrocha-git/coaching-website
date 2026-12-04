// Service worker: makes the site installable and keeps the app shell available offline.
// Pages always come from the network first, so clients never see stale workouts.
const VERSION = "erp-1.13.0";
const SHELL = [
  "/offline.html", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png",
  "/app/styles.css", "/app/core.js", "/app/views.js", "/app/messages.js", "/app/loader.js", "/app/vendor/supabase.js",
  "/logo/mark-black.svg", "/logo/mark-white.svg",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Only same-origin GETs. Never cache the API, sign-in, the database, or video (range requests).
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || req.headers.has("range") || /\.(mp4|webm|mov)$/i.test(url.pathname)) return;

  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match("/offline.html"))));
    return;
  }

  // Scripts, styles, images, fonts: serve from cache, refresh in the background.
  e.respondWith(caches.match(req).then((hit) => {
    const net = fetch(req).then((res) => {
      if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {}); }
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});
