import { test, expect } from 'bun:test';
import { Database } from 'bun:sqlite';
import { runInNewContext } from 'node:vm';
import { reminders, scheduled } from '../reminders.js';

async function pair() {
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return {
    publicKey: Buffer.from(await crypto.subtle.exportKey('raw', keys.publicKey)).toString('base64url'),
    privateKey: (await crypto.subtle.exportKey('jwk', keys.privateKey)).d
  };
}

test('reading push: local timing, opt-in, daily claims, completed days, cleanup', async () => {
  const db = new Database(':memory:');
  db.exec(await Bun.file(new URL('../schema.sql', import.meta.url)).text());
  db.exec(await Bun.file(new URL('../reminders.sql', import.meta.url)).text());
  db.exec("INSERT INTO accounts (id,email,salt,password_hash,iterations) VALUES (1,'a','s','h',1),(2,'b','s','h',1)");
  const vapid = await pair();
  const env = {
    VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: 'mailto:reader@example.org',
    DB: {
      prepare: sql => ({ bind: (...params) => {
        const s = db.query(sql);
        return {
          run: () => s.run(...params), all: () => ({ results: s.all(...params) }),
          first: key => key ? s.get(...params)?.[key] : s.get(...params)
        };
      } }),
      batch: statements => statements.map(s => s.run())
    }
  };
  const endpoint = 'https://fcm.googleapis.com/fcm/send/example';
  const data = { zone: 'Asia/Kolkata', start: 6, end: 10, subscription: {
    endpoint, keys: { p256dh: (await pair()).publicKey, auth: Buffer.alloc(16).toString('base64url') }
  } };
  const api = (method, input, id = 1) => reminders(new Request('https://example.org/api/reminders', {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input)
  }), env, id);
  const tick = time => scheduled({ scheduledTime: Date.parse(`2026-01-${time}:00Z`) }, env);
  const original = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, payload) => {
    sent.push({ url, payload });
    return new Response(null, { status: sent.length === 2 ? 410 : 201 });
  };
  try {
    expect((await api('PUT', 'x'.repeat(8192))).status).toBe(413);
    expect((await api('PUT', { ...data, zone: 'invalid' })).status).toBe(400);
    expect((await api('PUT', { ...data, subscription: { ...data.subscription, endpoint: 'https://example.org/' } })).status).toBe(400);
    await tick('01T03:30');
    expect(sent).toHaveLength(0);
    expect((await api('PUT', data)).ok).toBe(true);
    const progress = { days: ['2026-01-02'], activity: [{ day: '2025-12-31', hour: 9 }], last: { book: 'gita', index: 5 } };
    db.query('UPDATE accounts SET progress = ? WHERE id = 1').run(JSON.stringify(progress));
    await tick('01T02:30');
    expect(sent).toHaveLength(0);
    await Promise.all([tick('01T03:30'), tick('01T03:30')]);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe(endpoint);
    expect(sent[0].payload.headers['content-encoding']).toBe('aes128gcm');
    await api('DELETE');
    expect((await (await api('GET')).json()).enabled).toBe(false);
    await api('PUT', data);
    await tick('01T03:45');
    await tick('02T03:30');
    await tick('03T04:30');
    expect(sent).toHaveLength(1);
    await api('PUT', { ...data, start: 22, end: 2 }, 2);
    expect((await (await api('GET')).json()).enabled).toBe(false);
    await tick('03T18:30');
    expect(sent).toHaveLength(2);
    expect((await (await api('GET', undefined, 2)).json()).enabled).toBe(false);
    await api('PUT', { ...data, zone: 'America/New_York', start: 1, end: 3 }, 2);
    db.query('UPDATE accounts SET progress = ? WHERE id = 2').run(JSON.stringify({
      activity: [{ day: '2026-10-31', hour: 1 }]
    }));
    for (const time of ['04:45', '05:00', '06:00', '08:00']) {
      await scheduled({ scheduledTime: Date.parse(`2026-11-01T${time}:00Z`) }, env);
      expect(sent).toHaveLength(time === '04:45' ? 2 : 3);
    }
  } finally {
    globalThis.fetch = original;
    db.close();
  }
});

async function workerHandlers(self, context = {}) {
  const handlers = {};
  self.addEventListener = (name, handler) => { handlers[name] = handler; };
  const source = await Bun.file(new URL('../sw.js', import.meta.url)).text();
  const push = await Bun.file(new URL('../public/push.js', import.meta.url)).text();
  runInNewContext(source, { self, URL, importScripts: () => runInNewContext(push, { self, URL }), ...context });
  return handlers;
}

test('activation claims the first tab and serves only the offline shell and privacy page', async () => {
  const origin = 'http://127.0.0.1:8787';
  const actions = [];
  const handlers = await workerHandlers({ clients: { claim: () => actions.push('claim') } }, {
    version: 'bookworm-shell-new', files: ['/', '/privacy'], location: { origin },
    caches: {
      keys: async () => ['bookworm-shell-old', 'bookworm-shell-new', 'other'],
      delete: key => actions.push(key),
      open: async key => ({ match: path => key + path })
    }
  });
  await handlers.activate({ waitUntil: promise => promise });
  expect(actions).toEqual(['bookworm-shell-old', 'claim']);
  const request = (url, method = 'GET') => {
    let response;
    handlers.fetch({ request: { url: new URL(url, origin).href, method }, respondWith: p => { response = p; } });
    return response;
  };
  expect(await request('/index.html#resume')).toBe('bookworm-shell-new/');
  expect(await request('/privacy')).toBe('bookworm-shell-new/privacy');
  for (const path of ['/books.json?v=1', '/intro/a.mp3', '/gita/b.mp3', '/api/me', '/api/books', '/api/audio']) {
    expect(request(path)).toBeUndefined();
  }
  expect(request('/', 'POST')).toBeUndefined();
  expect(request('https://example.org/')).toBeUndefined();
});

test('reminder notifications localize text and resume in an existing or new window', async () => {
  const origin = 'http://127.0.0.1:8787';
  const windows = [];
  const actions = [];
  const handlers = await workerHandlers({
    location: { origin },
    registration: { showNotification: async (_, options) => actions.push(options.body) },
    clients: { matchAll: async () => windows, openWindow: url => actions.push('open ' + url) }
  });
  let pending;
  const waitUntil = promise => { pending = promise; };
  handlers.push({ waitUntil, data: { json: () => ({ lang: 'hi', resume: true, variant: 0 }) } });
  await pending;
  expect(actions.pop()).toContain('जहाँ');
  const click = () => {
    handlers.notificationclick({ waitUntil, notification: { tag: 'reading-reminder', close() {} } });
    return pending;
  };
  windows.push({ url: origin + '/' });
  await click();
  windows[0] = { url: origin + '/index.html', navigate: async url => ({ focus: () => actions.push('focus ' + url) }) };
  await click();
  windows[0].navigate = async () => { throw new Error('closed'); };
  await click();
  expect(actions).toEqual([`open ${origin}/#resume`, `focus ${origin}/#resume`, `open ${origin}/#resume`]);
});
