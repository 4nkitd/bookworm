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
      ),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (
    e.request.method !== "GET" ||
    url.origin !== location.origin ||
    !files.includes(url.pathname)
  )
    return;
  e.respondWith(
    caches
      .open(version)
      .then(async (c) => (await c.match(url.pathname)) || fetch(e.request)),
  );
});
