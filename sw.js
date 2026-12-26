importScripts("/push.js");
const audioCache = "bookworm-audio";
function publicAudio(url) {
  return (
    url.origin === location.origin &&
    (url.pathname.startsWith("/intro/") || url.pathname.startsWith("/gita/")) &&
    url.pathname.endsWith(".mp3")
  );
}

function oldShell(key) {
  return key.startsWith("bookworm-") && key !== version && key !== audioCache;
}

async function retire(key) {
  const old = await caches.open(key);
  for (const request of (await old.keys?.()) ?? []) {
    if (!publicAudio(new URL(request.url))) continue;
    const audio = await caches.open(audioCache);
    if (!(await audio.match(request))) {
      const response = await old.match(request);
      if (response) await audio.put(request, response);
    }
    await old.delete(request);
  }
  await caches.delete(key);
}

self.addEventListener("message", (e) => {
  if (e.data?.type === "SKIP_WAITING") e.waitUntil(self.skipWaiting());
});
self.addEventListener("install", (e) =>
  e.waitUntil(caches.open(version).then((c) => c.addAll(files))),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.allSettled(keys.filter(oldShell).map(retire)))
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const path = url.pathname === "/index.html" ? "/" : url.pathname;
  if (
    e.request.method === "GET" &&
    publicAudio(url) &&
    !e.request.headers.has("range")
  ) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(audioCache);
        const found = await cache.match(path);
        if (found) return found;
        for (const key of (await caches.keys()).filter(oldShell)) {
          const legacy = await caches.match(path, { cacheName: key });
          if (legacy) return legacy;
        }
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
