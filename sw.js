// Service Worker: 应用外壳网络优先, 词书/索引缓存优先(内容不可变)
const SHELL = "yugan-shell-v1";
const DATA = "yugan-data-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== DATA).map((k) => caches.delete(k)))),
  ]));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  const isData = url.pathname.includes("/books/") || url.pathname.endsWith("search.json");
  const cacheName = isData ? DATA : SHELL;
  if (isData) {
    e.respondWith(
      caches.match(e.request).then((hit) => hit || fetch(e.request, { cache: "no-store" }).then((r) => {
        const copy = r.clone();
        caches.open(cacheName).then((c) => c.put(e.request, copy)).catch(() => {});
        return r;
      }).catch(() => caches.match("./index.html")))
    );
    return;
  }
  e.respondWith(
    fetch(e.request, { cache: "no-store" }).then((r) => {
      const copy = r.clone();
      caches.open(SHELL).then((c) => c.put(e.request, copy)).catch(() => {});
      return r;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match("./index.html")))
  );
});
