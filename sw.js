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
