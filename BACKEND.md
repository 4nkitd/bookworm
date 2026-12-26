# Bookworm backend

`worker.js` runs on Cloudflare Workers with D1 (`DB`), private R2 (`PRIVATE`) and static assets (`ASSETS`). Install the project dependencies and use Wrangler 4 for the commands below. Build the frontend into `./dist` before starting the Worker. Keep `assets.run_worker_first` enabled. The Worker serves the sign-in shell and privacy page publicly and requires a session for book text, recordings and rankings. Serving `dist` from a standalone static host omits this check.

## Local setup

1. Initialize the local database from the project root:

   ```sh
    wrangler d1 execute bookworm --local --file=schema.sql
     wrangler d1 execute bookworm --local --file=reminders.sql
     wrangler d1 execute bookworm --local --file=leaderboard.sql
   ```

2. To enable Sarvam, generate 32 random bytes as standard base64 with `openssl rand -base64 32`. Put the result in `.dev.vars` in the project root as `SARVAM_ENCRYPTION_KEY="<base64 value>"`. Keep `.dev.vars` and `.wrangler/` out of source control and `dist`. Without this secret, saving or decrypting a key returns 503. Key deletion remains available.
3. Run `wrangler dev --local-protocol https`. Open the printed HTTPS URL and accept the local certificate if needed. Use the same origin for the UI and API so the browser sends the secure cookie.

Wrangler emulates R2 locally. Run `node --test worker.test.mjs` on Node 22 to exercise the Worker with disposable Miniflare D1 and R2 storage and mocked outbound requests. No Sarvam key or credits are needed.

## Cloudflare setup

1. For a new account, run `wrangler login` and `wrangler d1 create bookworm`. Replace the production `database_id` in `wrangler.jsonc` with the returned UUID. Keep the binding name `DB`.
2. Run all three schema commands above with `--remote` in place of `--local`. They can be applied repeatedly. Create the bucket with `wrangler r2 bucket create bookworm-private`. Keep public access disabled, including r2.dev and custom domains. Use a separate bucket for each environment.
3. For key storage, generate a separate production secret and enter it at the `wrangler secret put SARVAM_ENCRYPTION_KEY` prompt for the `bookworm` Worker. This command can create or update a live Worker. Keep a secure backup. Replacing the secret requires re-encrypting saved values or asking users to re-enter their keys.
4. Rate limits are configured for authentication (12 attempts per IP per minute) and paid APIs plus imports (30 requests per account per minute). Cloudflare counts per location. Check the plan's CPU budget for password hashing and subrequest limit for library reads (one R2 read per book). Each account supports 20 uploads, each with at most 3,000 lessons. Email verification and recovery are not implemented.

## Google sign-in

In [Google Auth Platform](https://console.cloud.google.com/auth/clients), create a Web application client and register `https://bookworm.4nkitd.workers.dev` under Authorized JavaScript origins. Configure the consent screen and audience. For development add `http://localhost` and `http://localhost:8787`. This integration uses the JavaScript callback and needs only a client ID. Set `GOOGLE_CLIENT_ID` in `.dev.vars` locally or `wrangler secret put GOOGLE_CLIENT_ID` on the production Worker. The button stays hidden when unset. Apply `schema.sql` to create `google_identities`.

`POST /api/google/start` supplies the public client ID and a ten-minute browser nonce. `POST /api/google` verifies the Google ID token and returns the same profile and session as email login. Existing password accounts must sign in first, then explicitly connect the matching Google address in Profile. The permanent Google subject identifies returning readers.

## API

Send JSON bodies with `Content-Type: application/json` (1 MiB limit), except for multipart uploads. Errors return `{ "error": "..." }`. A profile contains `email`, `state` (initially `null`), `hasKey` (boolean), and `expiresAt` (Unix seconds).

| Request | Body | Success |
| --- | --- | --- |
| `POST /api/register` | `{email,password}` | Profile and session cookie; duplicate email returns 409 |
| `POST /api/login` | `{email,password}` | Profile and session cookie |
| `GET /api/me` | None | Profile |
| `PUT /api/state` | `{state,email,revision}` | `{ok:true,revision}`; 409 triggers client reconciliation. Legacy `{state}` writes remain last-write-wins. |
| `PUT /api/key` | `{key}` | `{ok:true,hasKey}`; an empty or whitespace-only string removes the key |
| `POST /api/logout` | None | `{ok:true}`; revokes the current session and clears its cookie |
| `POST /api/speech` | `{text,lang,voice}` | Binary `audio/mpeg`; matching language and voice in `voices.js` |
| `POST /api/translate` | `{text,lang}` | `{text}` using the experimental dialect translation route for Haryanvi |
| `GET /api/books` | None | `{books:[...]}` with titles and lesson references only |
| `GET /api/books/:id` | None | Full extracted book for the signed-in owner |
| `POST /api/books` | Multipart `file` (original) and `book` (JSON string) | `{book}` including its generated UUID |
| `DELETE /api/books/:id` | None | `{ok:true}`; removes the original and extracted book |
| `GET`, `PUT`, `DELETE /api/reminders` | Handled by `reminders.js` | Read, register or disable this account's push reminder; cron runs every 15 minutes |
| `GET /api/leaderboard?by=minutes` | `minutes` or `books` | Signed-in readers see the top 20 and their own rank if participating. Ties share a rank. |
| `PUT /api/leaderboard` | `{name}` | Explicitly join or rename. Public totals are computed from synced progress and the private library index. |
| `DELETE /api/leaderboard` | None | Remove the current user’s public ranking. |

`/api/me`, `/api/state`, and `/api/key` return 401 without a valid session. Emails are trimmed and lowercased. Passwords must be 8–1024 characters. The Worker uses PBKDF2-SHA-256 with 100,000 iterations and a random per-account salt. Sessions last 30 days, use a Secure, HttpOnly, SameSite=Lax `__Host-bookworm` cookie, and store only the token's SHA-256 digest in D1.

Use `/api/key` exclusively for Sarvam credentials. Progress is stored as plain JSON. The Worker trims keys, accepts up to 4096 characters, and stores `base64(iv).base64(ciphertext with tag)` using AES-256-GCM, a fresh 12-byte IV, and UTF-8 `sarvam:<account id>` as authenticated data. The API reports only whether a key is saved.

Speech, translation, books and reminders require a valid session. Only explicit speech and translation requests use a saved key. Both accept up to 2,500 characters. Speech sends the passage unchanged to Sarvam `bulbul:v4-flash` on a cache miss. Private R2 audio is scoped by account and a digest of text, voice, language, model and codec. Translation uses Sarvam `/v2/chat/completions` with `deepseekv4.1-flash-1214`. Translation and uncached speech may consume credits. Deleting a book or key leaves cached audio in place; configure an R2 lifecycle rule on `speech/` for expiration.

The client extracts `{title,subtitle,lessons:[{title,reference,en}]}` before upload. Use exactly one language code from `languages.js` per lesson. The original is limited to 10 MiB, the multipart request to 14 MiB, and lesson text to 500,000 characters total and 2,500 per lesson. D1 indexes book IDs and summaries by owner. Both the original and the normalized JSON live in private R2. Importing or listing books makes no Sarvam requests. Reapply schema.sql to create book_summaries for existing deployments. Legacy entries are summarized on demand.
