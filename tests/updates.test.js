import { expect, test } from "bun:test";
import { runInNewContext } from "node:vm";

const page = (
  await Bun.file(new URL("../src/updates.js", import.meta.url)).text()
)
  .replace(/^import .*;$/gm, "")
  .replace("export async", "async");

async function tab(registration, offline = false) {
  const workers = Object.assign(new EventTarget(), {
    controller: registration.active,
    register: async () => registration,
  });
  const navigator = { serviceWorker: workers, onLine: !offline };
  const banners = [];
  const document = {
    body: {
      prepend(node) {
        node.isConnected = true;
        banners.push(node);
      },
    },
    createElement: () => ({
      append(...children) {
        this.children = children;
      },
      remove() {
        this.isConnected = false;
      },
      setAttribute(name, value) {
        this[name] = value;
      },
    }),
    querySelector: () => null,
  };
  let expired;
  const location = {
    hash: "#home",
    reloads: 0,
    reload() {
      this.reloads++;
    },
  };
  await runInNewContext(`${page}\nregisterUpdates()`, {
    navigator,
    document,
    location,
    setTimeout: (fn) => {
      expired = fn;
    },
    clearTimeout: () => {
      expired = null;
    },
  });
  return {
    banners,
    navigator,
    location,
    expire: () => expired(),
    change(worker) {
      workers.controller = worker;
      workers.dispatchEvent(new Event("controllerchange"));
    },
  };
}

test("first install stays quiet; only the accepting tab reloads once", async () => {
  const reg = new EventTarget();
  reg.installing = new EventTarget();
  const first = await tab(reg);
  reg.waiting = reg.installing;
  reg.waiting.dispatchEvent(new Event("statechange"));
  reg.active = reg.waiting;
  reg.waiting = null;
  first.change(reg.active);
  expect(first.banners).toHaveLength(0);
  const update = (reg.installing = new EventTarget());
  const messages = [];
  update.postMessage = (data) => messages.push(data.type);
  reg.dispatchEvent(new Event("updatefound"));
  reg.waiting = update;
  update.dispatchEvent(new Event("statechange"));
  const second = await tab(reg);
  const [status, apply] = first.banners[0].children;
  expect(status.role).toBe("status");
  expect(status.textContent).toBe("Update available");
  expect(messages).toEqual([]);
  apply.onclick();
  expect(messages).toEqual(["SKIP_WAITING"]);
  expect(first.location.reloads).toBe(0);
  first.change(update);
  first.change(update);
  second.change(update);
  expect(first.location.reloads).toBe(1);
  expect(second.location.reloads).toBe(0);
});

test("offline, timeout, dismissal and navigation while activating never force a reload", async () => {
  const update = { postMessage() {} };
  const reg = Object.assign(new EventTarget(), { active: {}, waiting: update });
  const t = await tab(reg, true);
  const [status, apply, later] = t.banners[0].children;
  apply.onclick();
  expect(status.textContent).toContain("offline");
  t.navigator.onLine = true;
  apply.onclick();
  t.expire();
  expect(apply.disabled).toBe(false);
  t.change(update);
  expect(t.location.reloads).toBe(0);
  later.onclick();
  expect(t.banners[0].isConnected).toBe(false);
  for (const hash of ["#read/book/1", "#gita", "#resume"]) {
    const reader = await tab(reg);
    reader.banners[0].children[1].onclick();
    reader.location.hash = hash;
    reader.change(update);
    expect(reader.location.reloads).toBe(0);
  }
});

test("activation preserves public narration even if migration exceeds quota", async () => {
  const source = await Bun.file(new URL("../sw.js", import.meta.url)).text();
  const origin = "https://example.org";
  const version = "bookworm-new";
  const stores = new Map([
    [
      "bookworm-old",
      new Map([
        ["/intro/a.mp3", "a"],
        ["/gita/b.mp3", "b"],
        ["/", "old"],
      ]),
    ],
  ]);
  const caches = {
    keys: async () => [...stores.keys()],
    delete: (key) => stores.delete(key),
    match: (path, { cacheName }) => stores.get(cacheName).get(path),
    open: async (key) => {
      if (!stores.has(key)) stores.set(key, new Map());
      const store = stores.get(key);
      return {
        keys: () =>
          [...store.keys()].map((path) => ({
            url: origin + path,
            pathname: path,
          })),
        match: (req) => store.get(req.pathname ?? req),
        delete: (req) => store.delete(req.pathname),
        put(req, value) {
          if (value === "b") throw Error("quota");
          store.set(req.pathname, value);
        },
      };
    },
  };
  let skips = 0;
  const handlers = {};
  const self = {
    addEventListener: (name, handler) => {
      handlers[name] = handler;
    },
    clients: { claim() {} },
    skipWaiting: () => ++skips,
  };
  runInNewContext(source, {
    importScripts() {},
    caches,
    location: { origin },
    self,
    version,
    URL,
  });
  const waitUntil = (promise) => promise;
  await handlers.activate({ waitUntil });
  expect(skips).toBe(0);
  handlers.message({ data: { type: "SKIP_WAITING" }, waitUntil });
  expect(skips).toBe(1);
  expect([...stores.get("bookworm-audio")]).toEqual([["/intro/a.mp3", "a"]]);
  for (const path of ["/intro/a.mp3", "/gita/b.mp3"]) {
    let result;
    handlers.fetch({
      request: new Request(origin + path),
      respondWith: (p) => {
        result = p;
      },
    });
    expect(await result).toBe(path.at(-5));
  }
});
