import { test, expect } from 'bun:test';
import { Database } from 'bun:sqlite';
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
  } finally {
    globalThis.fetch = original;
    db.close();
  }
});
