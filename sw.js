// Offline support: keeps a copy of the app on the phone. Bump VERSION after each update.
const VERSION = "v14";
const FILES = ["./", "index.html", "app.css", "app.js", "data.js", "manifest.json", "icon-180.png", "icon-192.png", "icon-512.png", "splash.jpg", "compass.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== "zw-audio").map((k) => caches.delete(k))))); self.clients.claim(); });
// Network first (so updates arrive), cache as fallback when offline.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // Recorded audio never changes (the file name is a hash of voice + text): serve it from the phone, keep it across updates.
  if (new URL(e.request.url).pathname.includes("/audio/")) {
    e.respondWith(caches.open("zw-audio").then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then((r) => { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
