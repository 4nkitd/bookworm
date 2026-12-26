# Browser smoke test

## Repeat the review

Build with `npm run build` and initialize the local server as described below. After changing the D1 binding, run `npm run local` again. The review uses Node 22 for Wrangler and Miniflare, Bun for unit tests and Playwright for browser workflows.

```sh
bun test tests
node --test worker.test.mjs google.test.mjs
python tests/browser.py
python tests/review.py
python tests/imports.py
python tests/reader.py
python tests/google.py
python tests/intro.py
python tests/gita.py
python tests/edge_journey.py
python tests/launch.py
python tests/share-journey.py
python tests/community.py
```

`review.py` exercises guest recovery, routing, preferences, localization, install events and pagination. `imports.py` and `reader.py` serve the local `dist/` files through Playwright and use fixture APIs. `google.py` replaces Google Identity Services and the callback API locally. `google.test.mjs` verifies the Worker against a test signing key. `intro.py` checks guest playback, offline replay and decoding of all starter MP3s. Its optional `--live` flag reads the deployed public assets (~26 MB) instead of localhost. None require third-party credentials.

Run from the project root with Python 3.10+, Node 22.16+, Bun and a **local** Wrangler instance. The script accepts only a port on `127.0.0.1`. Use local D1 and R2 bindings; never use remote bindings or a proxy to production.

`python tests/gita.py` checks signed-out playback, seeking, automatic track and chapter transitions, saved position, replay, verse coverage and decoding of all 146 Hindi audiobook clips. Use `--live` for a read-only check against production (~49 MB). These checks do not evaluate pronunciation or the fidelity of the spoken words.

`python tests/edge_journey.py` uses the Agent Browser CLI and installed Microsoft Edge on Windows. It checks the empty Journey, book selection, Gita playback, preview completion, back navigation and chronological history across reloads. Use `--live` for a guest-only walkthrough on Cloudflare.

`python tests/launch.py` serves the built files on a temporary loopback port, checks both free entry points at six viewport sizes, and simulates a second deployment with a real browser service worker. It verifies that the update stays hidden during a lesson and that a previously played clip and `/privacy` are available offline after upgrading. The native share action is simulated so the test can inspect the outgoing public URL.

## Setup

Install the dependencies once:

```sh
bun install --frozen-lockfile
python -m pip install playwright
```

Windows uses installed Microsoft Edge. For Linux CI, install Playwright's Chromium and its system dependencies:

```sh
python -m playwright install --with-deps chromium
```

The key-storage check needs a local `SARVAM_ENCRYPTION_KEY` in `.dev.vars` as described in [BACKEND.md](BACKEND.md#local-setup). If missing, generate a disposable value with the following command and add the printed line to `.dev.vars` before starting Wrangler. Keep existing settings intact. No Sarvam API key is needed.

```sh
python -c "import base64, secrets; print('SARVAM_ENCRYPTION_KEY=' + base64.b64encode(secrets.token_bytes(32)).decode())"
```

## Run

Start `npm run dev` (`npm.cmd run dev` in Windows PowerShell) and wait for `http://127.0.0.1:8787`. This builds the frontend and applies the local D1 schemas. Reuse an existing local server if the build and schemas are current. In another terminal:

```sh
python tests/browser.py
```

Use `python tests/browser.py --browser chromium --port 8788` for Chromium with a local Worker on port 8788. For disposable storage, run `npm run build`, then use these commands in place of `npm run dev`, replacing `<temp-dir>` with the same new temporary directory each time:

```sh
npx wrangler d1 execute bookworm --local --persist-to "<temp-dir>" --file=schema.sql
npx wrangler d1 execute bookworm --local --persist-to "<temp-dir>" --file=reminders.sql
npx wrangler d1 execute bookworm --local --persist-to "<temp-dir>" --file=leaderboard.sql
npx wrangler dev --ip 127.0.0.1 --port 8788 --persist-to "<temp-dir>"
```

Success prints `Bookworm browser smoke test passed`. Failures exit nonzero. Each run uses a fresh browser context and registers a unique `@example.test` account. A passing run removes the uploaded book and dummy key and signs out. The account and progress remain in local D1. Failed runs can also leave test uploads behind. With disposable storage, stop Wrangler and discard the temporary directory afterward.

## Coverage

- Guest Hindi and English reading, comparison, night mode and bookmark persistence across reload.
- Incorrect quiz answer, retry, completion, XP, guest progress carried into registration, sign-out and sign-in, saved preferences, daily goal and next lesson.
- Hindi voice preview and English narration with request payload checks and real browser playback of silent WAV data.
- Private two-lesson Markdown import, reload, reading, progress and deletion. At 390 × 844 the test checks the reader and all four navigation tabs for horizontal overflow.

Playwright mocks speech, direct translation, explanations and open-ended assessment. It blocks dialect translation, recording uploads and external browser requests, and disables service workers so they cannot bypass interception. This test does not exercise offline caching, live speech quality or physical mobile devices.
