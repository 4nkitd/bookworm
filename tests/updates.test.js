import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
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

test("precache includes public shell assets only", async () => {
  const build = await Bun.file(new URL("../precache.js", import.meta.url)).text();
  const outputs = {};
  runInNewContext(build.replace(/^import [^;]+;/gm, ""), {
    languages: {},
    createHash,
    readFileSync: (path) => (path === "dist/books.json" ? "[]" : ""),
    writeFileSync: (path, value) => (outputs[path] = value),
    readdirSync: (path) =>
      path === "dist/assets"
        ? ["index-a.js", "index-b.css", "font.woff2", "books.json", "audio.mp3"]
        : ["books.json", "intro/a.json", "gita/b.mp3"],
  });
  const { version, files } = runInNewContext(
    outputs["dist/sw.js"] + "\n({ version, files })",
  );
  expect(version).toStartWith("bookworm-shell-");
  expect([...files]).toEqual([
    "/", "/privacy", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png",
    "/worm.svg", "/riverside.svg", "/push.js", "/assets/index-a.js",
    "/assets/index-b.css", "/assets/font.woff2",
  ]);
});

async function worker(keys) {
  const source = await Bun.file(new URL("../sw.js", import.meta.url)).text();
  const origin = "https://example.org";
  const version = "bookworm-shell-new";
  const stores = new Set(keys);
  const actions = [];
  const caches = {
    keys: async () => [...stores],
    delete: (key) => stores.delete(key),
    open: async (key) => {
      stores.add(key);
      return {
        async addAll(requests) {
          actions.push(...requests.map((r) => new URL(r.url).pathname));
        },
      };
    },
  };
  const handlers = {};
  const self = {
    addEventListener: (name, handler) => {
      handlers[name] = handler;
    },
    clients: {
      claim: () => actions.push("claim"),
      matchAll: async () =>
        ["/#read", "/index.html", "/privacy", "/other", "https://other.org/"].map(
          (path) => ({
            url: new URL(path, origin).href,
            navigate: async (to) => actions.push(`${path} -> ${to}`),
          }),
        ),
    },
    skipWaiting: () => actions.push("skip"),
  };
  runInNewContext(source, {
    importScripts() {},
    caches,
    location: { origin },
    self,
    version,
    files: ["/", "/privacy"],
    URL,
    Request,
  });
  const event = { waitUntil: (promise) => promise };
  await handlers.install(event);
  return { handlers, event, stores, actions };
}

test("guest caches trigger one automatic migration of Bookworm windows", async () => {
  for (const keys of [["bookworm-audio"], ["bookworm-old", "bookworm-audio"], ["bookworm-old"]]) {
    const { handlers, event, stores, actions } = await worker([...keys, "other"]);
    expect(actions).toEqual(["/", "/privacy", "skip"]);
    await handlers.activate(event);
    expect([...stores]).toEqual(["other", "bookworm-shell-new"]);
    expect(actions.slice(3)).toEqual([
      "claim",
      "/#read -> https://example.org/",
      "/index.html -> https://example.org/",
    ]);
    await handlers.activate(event);
    expect(actions.slice(6)).toEqual(["claim"]);
  }
});

test("login shell upgrades wait for consent and never navigate clients", async () => {
  const { handlers, event, actions, stores } = await worker(["bookworm-shell-old"]);
  expect(actions).toEqual(["/", "/privacy"]);
  handlers.message({ ...event, data: { type: "SKIP_WAITING" } });
  await handlers.activate(event);
  expect(actions).toEqual(["/", "/privacy", "skip", "claim"]);
  expect([...stores]).toEqual(["bookworm-shell-new"]);
});
