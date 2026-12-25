# Bookworm

[Open Bookworm](https://bookworm.4nkitd.workers.dev/) · [Issue catalog](QA.md) · [Browser tests](TESTING.md) · [Learning APIs](LEARNING.md)

Start with a one-minute lesson from the Bhagavad Gita, Rigveda or Isha Upanishad. Compare passages, save a reflection and complete a quiz. The introductory library includes all 23 Sarvam Translate languages plus Haryanvi. Welcome audio and all 15 starter passages are available in 11 Bulbul languages without an account or key. Previously played starter recordings can be replayed offline while cached. Import EPUB, text PDF, Markdown or TXT with an account. Private books load on demand.

The production Worker uses D1, private R2, rate limits and a 15-minute reminder schedule. Deploy from the repository root with `bun run build` followed by `bun x wrangler deploy --keep-vars` after tests. Pushing to GitHub alone does not deploy. For an independent installation, create separate resources and replace the D1 ID and R2 bucket before running remote migrations.

Install Node 22.16 or later and Bun. Run `bun install --frozen-lockfile`, then `npm run dev` (`npm.cmd run dev` in Windows PowerShell). This builds the PWA, applies both local D1 schemas and serves the Worker at http://127.0.0.1:8787. Run `npm run build` after frontend changes. Close all open Bookworm tabs and reopen to activate an updated service worker.

Guest lessons and progress work locally. New accounts inherit guest progress. Existing accounts load their own saved progress. Use Profile → Sarvam & voices for an encrypted API key and alternate narrators. Custom voices and private narration require Sarvam credits. The build assembles `public/books.json` and `public/intro/` into the catalog, checking that every starter narration exists. See `public/sources.txt` for attribution and review status. The expanded language selection applies to reading, translation and narration. Quiz questions are Hindi, Haryanvi or English, and voice input remains Hindi and English.

See [backend configuration](BACKEND.md) for the required encryption secret, local Worker checks and production D1/R2 provisioning. [Reminders](REMINDERS.md) covers Web Push credentials, device limitations and tests. Use a production VAPID contact and independent production secrets. Build before `wrangler deploy`. Keep all credentials outside `public/` and `dist/`.

Offline caching covers the shell and curated reading material. Signed-in accounts need connectivity for account access and sync. Private uploads and generated content stay account-scoped. R2 caches translations and narration separately; remove expired objects using lifecycle rules on `translations/` and `speech/`. Deleting an original or removing a key does not purge those caches. The profile snapshot includes the 30 most recent translations. Independent profile edits merge on conflict. Changes to the same field are last-write-wins.
