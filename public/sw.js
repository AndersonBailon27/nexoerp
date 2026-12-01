// Service worker de NexoERP: permite instalar la app y abrirla rápido.
// Estrategia: la página y el código se sirven desde la red y se guardan en caché como respaldo;
// los recursos pesados del lector (pdf.js, Tesseract) se sirven desde caché una vez descargados.
// Nunca se guardan en caché las llamadas a Supabase (tus datos siempre van en vivo).
const CACHE = "nexoerp-v6";
const PESADOS = /\/(pdfjs|tesseract)\//;

self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["./", "./index.html", "./manifest.webmanifest", "./icon-192.png"]).catch(() => {}))); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (PESADOS.test(url.pathname)) {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((res) => { if (res.ok) { const copia = res.clone(); caches.open(CACHE).then((c) => c.put(req, copia)); } return res; })));
    return;
  }
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copia = res.clone(); caches.open(CACHE).then((c) => c.put(req, copia)); }
    return res;
  }).catch(() => caches.match(req).then((r) => r || caches.match("./index.html"))));
});
