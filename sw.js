importScripts("/push.js");
function legacy(key) {
  return key.startsWith("bookworm-") && !key.startsWith("bookworm-shell-");
}

async function install() {
  const cache = await caches.open(version);
  await cache.addAll(
    files.map((path) => new Request(location.origin + path, { cache: "reload" })),
  );
  if ((await caches.keys()).some(legacy)) await self.skipWaiting();
}

async function activate() {
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => key.startsWith("bookworm-") && key !== version)
      .map((key) => caches.delete(key)),
  );
  await self.clients.claim();
  if (!keys.some(legacy)) return;
  for (const client of await self.clients.matchAll({ type: "window" })) {
    const url = new URL(client.url);
    if (
      url.origin !== location.origin ||
      !["/", "/index.html"].includes(url.pathname)
    )
      continue;
    client.navigate(location.origin + "/").catch(() => {});
  }
}

self.addEventListener("message", (e) => {
  if (e.data?.type === "SKIP_WAITING") e.waitUntil(self.skipWaiting());
});
self.addEventListener("install", (e) => e.waitUntil(install()));
self.addEventListener("activate", (e) => e.waitUntil(activate()));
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
