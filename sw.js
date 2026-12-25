importScripts("/push.js");
self.addEventListener("install", (e) =>
  e.waitUntil(caches.open(version).then((c) => c.addAll(files))),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("bookworm-") && k !== version)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const path = url.pathname === "/index.html" ? "/" : url.pathname;
  if (
    e.request.method === "GET" &&
    url.origin === location.origin &&
    (path.startsWith("/intro/") || path.startsWith("/gita/")) &&
    path.endsWith(".mp3") &&
    !e.request.headers.has("range")
  ) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(version);
        const found = await cache.match(path);
        if (found) return found;
        const response = await fetch(e.request);
        if (
          response.status === 200 &&
          response.headers.get("content-type")?.includes("audio")
        )
          await cache.put(path, response.clone()).catch(() => {});
        return response;
      })(),
    );
    return;
  }
  if (
    e.request.method !== "GET" ||
    url.origin !== location.origin ||
    !files.includes(path)
  )
    return;
  e.respondWith(
    caches
      .open(version)
      .then(async (c) => (await c.match(path)) || fetch(e.request)),
  );
});
