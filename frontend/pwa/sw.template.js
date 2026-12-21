/* Ojo service worker. Generated at build time by vite.config.ts (precache list + version). */
const VERSION = "__VERSION__";
const SHELL = `ojo-shell-${VERSION}`;
const API = "ojo-api-v1";
const IMG = "ojo-img-v1";
const PRECACHE = __PRECACHE__;
// Read-only answers kept for offline use. Scans, menu checks and anything that sends data are never cached.
const API_CACHEABLE = [/^\/api\/alerts\/aesan$/, /^\/api\/explore(\/categories)?$/, /^\/api\/priors$/, /^\/api\/demo$/, /^\/api\/eval\/latest$/, /^\/api\/health$/];
const IMG_HOSTS = ["images.openfoodfacts.org", "static.openfoodfacts.org"];
const IMG_MAX = 300;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("ojo-shell-") && k !== SHELL).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function networkFirst(req, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(fallbackUrl ?? req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(fallbackUrl ?? req);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === "opaque") {
    cache.put(req, res.clone());
    if (cacheName === IMG) cache.keys().then((ks) => ks.length > IMG_MAX && cache.delete(ks[0]));
  }
  return res;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (req.mode === "navigate") { e.respondWith(networkFirst(req, SHELL, "/index.html")); return; }
    if (url.pathname.startsWith("/api/")) {
      if (API_CACHEABLE.some((r) => r.test(url.pathname))) e.respondWith(networkFirst(req, API));
      return;
    }
    e.respondWith(cacheFirst(req, SHELL));
    return;
  }
  if (IMG_HOSTS.includes(url.hostname)) e.respondWith(cacheFirst(req, IMG));
});
