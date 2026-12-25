import { buildPushPayload } from '@block65/webcrypto-web-push';

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function vapid(env) {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = env;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

function clock(timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'
  });
}

const hour = n => Number.isInteger(n) && n >= 0 && n < 24;
const disable = 'UPDATE reminders SET endpoint = NULL, keys = NULL';

async function valid({ zone, start, end, subscription }) {
  if (!hour(start) || !hour(end) || start === end || typeof zone !== 'string' || zone.length > 80) return false;
  try {
    clock(zone);
    const { endpoint, keys } = subscription;
    if (typeof endpoint !== 'string' || endpoint.length > 2048) return false;
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || url.href !== endpoint) return false;
    if (!/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(url.hostname)) return false;
    if (typeof keys.auth !== 'string' || !/^[\w-]{22}$/.test(keys.auth) ||
        typeof keys.p256dh !== 'string' || !/^[\w-]{87}$/.test(keys.p256dh)) return false;
    const point = Uint8Array.from(atob(keys.p256dh.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
    await crypto.subtle.importKey('raw', point, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    return true;
  } catch {
    return false;
  }
}

export async function reminders(request, env, accountId) {
  const db = env.DB;
  const config = vapid(env);
  if (request.method === 'GET') {
    const row = await db.prepare(`SELECT endpoint, zone, start_hour AS start, end_hour AS end
      FROM reminders WHERE account_id = ?`).bind(accountId).first();
    const device = row?.endpoint ? btoa(String.fromCharCode(...new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(row.endpoint))))) : null;
    return json({ zone: row?.zone, start: row?.start, end: row?.end, device, enabled: !!device, publicKey: config?.publicKey ?? null });
  }
  if (request.method === 'DELETE') {
    await db.prepare(`${disable} WHERE account_id = ?`).bind(accountId).run();
    return json({ ok: true });
  }
  if (request.method !== 'PUT') return json({ error: 'Method not allowed' }, 405);
  if (!config) return json({ error: 'Push reminders are unavailable.' }, 503);
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return json({ error: 'Expected JSON' }, 415);
  }
  const bytes = new Uint8Array(8192);
  let size = 0;
  for await (const chunk of request.body ?? []) {
    if (size + chunk.length > bytes.length) return json({ error: 'Request too large' }, 413);
    bytes.set(chunk, size);
    size += chunk.length;
  }
  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(bytes.subarray(0, size)));
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }
  if (!data || !await valid(data)) return json({ error: 'Invalid reminder window, time zone or subscription.' }, 400);
  const { zone, start, end, subscription: { endpoint, keys: { auth, p256dh } } } = data;
  await db.batch([
    db.prepare(`${disable} WHERE endpoint = ? AND account_id != ?`).bind(endpoint, accountId),
    db.prepare(`INSERT INTO reminders (account_id, endpoint, keys, zone, start_hour, end_hour)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET
      endpoint = excluded.endpoint, keys = excluded.keys, zone = excluded.zone,
      start_hour = excluded.start_hour, end_hour = excluded.end_hour`)
      .bind(accountId, endpoint, JSON.stringify({ auth, p256dh }), zone, start, end)
  ]);
  return json({ ok: true });
}

function preferredHour(activity, start, length) {
  const counts = Array.from({ length }, () => new Set());
  if (Array.isArray(activity)) {
    for (const item of activity.slice(-100)) {
      if (!hour(item?.hour) || typeof item.day !== 'string') continue;
      counts[(item.hour - start + 24) % 24]?.add(item.day);
    }
  }
  let best = Math.floor(length / 2);
  for (let i = 0; i < length; i++) {
    if (counts[i].size > counts[best].size) best = i;
  }
  return best;
}

async function deliver(db, config, row, now) {
  const { account_id: id, endpoint, start_hour: start, end_hour: end, zone } = row;
  const local = Object.fromEntries(clock(zone).formatToParts(now).map(p => [p.type, p.value]));
  const day = `${local.year}-${local.month}-${local.day}`;
  const offset = (Number(local.hour) - start + 24) % 24;
  const length = (end - start + 24) % 24;
  if (row.last_day >= day || offset >= length) return;
  const progress = await db.prepare('SELECT progress FROM accounts WHERE id = ?').bind(id).first('progress');
  const state = JSON.parse(progress);
  if (Array.isArray(state?.days) && state.days.includes(day)) return;
  const target = preferredHour(state?.activity, start, length);
  if (offset < target || (Number(local.hour) < start && start + target < 24)) return;
  const lang = ['en','hi','hr'].includes(state?.lang) ? state.lang : 'en';
  const data = JSON.stringify({lang, resume: Boolean(state?.last), variant: Number(local.day) % 2});
  const payload = await buildPushPayload({ data, options: { ttl: 600, topic: 'reading' } },
    { endpoint, keys: JSON.parse(row.keys) }, config);
  const claimed = await db.prepare(`UPDATE reminders SET last_day = ? WHERE account_id = ? AND endpoint = ?
    AND zone = ? AND start_hour = ? AND end_hour = ? AND (last_day IS NULL OR last_day < ?)
    AND NOT EXISTS (SELECT 1 FROM accounts, json_each(accounts.progress, '$.days') AS d
      WHERE accounts.id = ? AND d.value = ?) RETURNING account_id`)
    .bind(day, id, endpoint, zone, start, end, day, id, day).first();
  if (!claimed) return;
  const response = await fetch(endpoint, { ...payload, redirect: 'error' });
  if (response.status === 404 || response.status === 410) {
    await db.prepare(`${disable} WHERE account_id = ? AND endpoint = ?`).bind(id, endpoint).run();
  } else if (!response.ok) {
    console.warn('Reading push rejected', response.status);
  }
}

export async function scheduled(event, env, ctx) {
  const config = vapid(env);
  if (!config) return;
  let after = 0;
  while (true) {
    const { results } = await env.DB.prepare(`SELECT * FROM reminders WHERE endpoint IS NOT NULL
      AND account_id > ? ORDER BY account_id LIMIT 24`).bind(after).all();
    for (let i = 0; i < results.length; i += 4) {
      await Promise.all(results.slice(i, i + 4).map(row =>
        deliver(env.DB, config, row, event.scheduledTime).catch(() => console.warn('Reading reminder failed'))));
    }
    if (results.length < 24) return;
    after = results.at(-1).account_id;
  }
}
