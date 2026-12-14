// Offline support: keeps a copy of the app on the phone. Bump VERSION after each update.
const VERSION = "v12";
const FILES = ["./", "index.html", "app.css", "app.js", "data.js", "manifest.json", "icon-180.png", "icon-192.png", "icon-512.png", "splash.jpg", "compass.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== "zw-audio").map((k) => caches.delete(k))))); self.clients.claim(); });
// Network first (so updates arrive), cache as fallback when offline.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then((r) => { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
