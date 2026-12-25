# Reading reminders

## Wiring

1. Install `@block65/webcrypto-web-push` v2. Apply `schema.sql` before `reminders.sql`. For a local D1 database: `bunx wrangler d1 execute bookworm --local --file=reminders.sql`.
2. Import `{ reminders, scheduled }` from `./reminders.js` in the Worker. Allow `GET`, `PUT`, and `DELETE` on `/api/reminders` through the existing authentication and origin checks. Return `reminders(request, env, account.id)` before reading the body. Expose `scheduled` on the default Worker export and add `"triggers": { "crons": ["*/15 * * * *"] }` to Wrangler configuration.
3. Configure a stable VAPID P-256 key pair: `VAPID_PUBLIC_KEY` (base64url uncompressed point), `VAPID_PRIVATE_KEY` (base64url private scalar, Worker secret), `VAPID_SUBJECT` (monitored `mailto:` address or HTTPS contact URL). Keep local credentials in an untracked `.dev.vars`. Never include the private key in browser assets. Missing configuration disables enrollment and sending; opt-out remains available.
4. In the site's classic service worker, include `importScripts('/push.js')`. Register the worker at root scope over HTTPS or localhost. Handle `/#resume` on startup and hash changes. When signed in, call `mountReminders(element)` from `src/reminders.js` with a dedicated container outside other forms. Remove it on logout. On iOS/iPadOS 16.4+, use a Home Screen installation.

## Behavior

`GET` returns availability via `publicKey`, `enabled`, an endpoint digest (`device`) and saved settings when present. `PUT` accepts `{ subscription, zone, start, end }` with a browser PushSubscription, IANA time zone and distinct integer hours 0–23. It replaces the account's previous device and detaches that browser from any previous account. `DELETE` clears the endpoint and keys. Signing out alone leaves the opted-in reminder active. Time zone changes take effect on save.

Each tick checks the inclusive start and exclusive end in local time, including overnight windows. Among the last 100 activity entries, the hour with the most distinct reading dates wins. The middle hour is the fallback. A missed tick can catch up later in the same window and local day. A D1 conditional update rechecks synced `progress.days` and claims the day before sending. Failed delivery consumes that day's attempt to prevent duplicates. HTTP 404 and 410 clear the subscription. Offline progress must sync before the claim to suppress delivery.

The encrypted payload selects a template by reading language and first or returning visit, with a ten-minute TTL. The service worker opens `/#resume`. No book, position or account details appear in the notification. Protect D1 subscription data like other private account data. Supported push hosts are Google FCM, Mozilla, Apple Web Push and Windows Notify. Each run scans enabled accounts in pages and is subject to Worker subrequest and CPU limits.

## Local checks

Run `bun test tests/reminders.test.js` for SQLite and Web Crypto checks with mocked HTTP delivery. For browser testing, enable reminders on a test account, use the browser's service worker push simulator and click the notification. Confirm the reader resumes and turning reminders off clears the account subscription. Simulated push bypasses scheduling and VAPID delivery.
