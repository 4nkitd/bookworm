# Bookworm

**Read a passage. Hear it in your language. Explain it in your own words.**

Sign in with Google or create a free email account to open Bookworm. Shared links open the requested book or chapter after sign-in. The included content does not require a Sarvam API key.

[Try Bookworm](https://bookworm.4nkitd.workers.dev/) · [Listen to the full Gita in Hindi](https://bookworm.4nkitd.workers.dev/#gita) · [Start with Bhagavad Gita 2.47](https://bookworm.4nkitd.workers.dev/#read/gita/0) · [Privacy & data](https://bookworm.4nkitd.workers.dev/privacy) · [Run locally](#run-locally)

## 1. The idea

What changes when you hear the same thought in the language you speak at home? Bookworm turns books into short, daily lessons you can read or listen to on a phone or desktop. Switch languages without losing your place, compare meanings, then answer a question or save a reflection.

Try it with **Bhagavad Gita 2.47**, a verse about action and reward. Read the Sanskrit, listen to the [Hindi narration](https://bookworm.4nkitd.workers.dev/intro/gita-0-hi.mp3), then compare these two lines from the lesson:

| Hindi | Haryanvi |
| --- | --- |
| तुम्हारा अधिकार कर्म करने पर है। फल पर दावा मत करो। | तेरा हक करम करण पै सै। फल पै दावा मत कर। |

The meaning is familiar, but the phrasing may sound closer to someone you know. That moment of recognition is what Bookworm is built around.

- **Listen to a complete book.** The included Hindi Bhagavad Gita audiobook covers the meanings of all 700 verses across 18 chapters in about 1 hour 43 minutes. Skip to a chapter, change the speed or return to your saved position. Bhagavad Gita verse data from [readgita.com](https://readgita.com), adapted with chapter introductions and Sarvam narration under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Try a short lesson.** Explore 15 included lessons from the Bhagavad Gita, Rigveda and Isha Upanishad. Read in 24 languages or listen in 11.
- **Find a book.** The [Bookshelf](https://bookworm.4nkitd.workers.dev/#shelf) gives each title one entry. Open [Bhagavad Gita](https://bookworm.4nkitd.workers.dev/#book/gita) to play the complete Hindi audiobook or study five selected passages. Rigveda and Upanishads are five-lesson previews.
- **Choose a chapter.** Read the Hindi meanings of all 700 verses, listen from any chapter, or use five short practice exercises to compare interpretations across languages.
- **Follow your progress.** [Journey](https://bookworm.4nkitd.workers.dev/#journey) lists books in first-start order. Share an editable invitation via X, WhatsApp or the system share menu. Signed-in readers can opt into public rankings by minutes or books finished using a chosen display name. Full Gita completion counts once, even if you listen and read. Short previews never count as full books.
- **Build a habit.** Earn XP, keep a streak and opt into reminders that learn when you usually finish a lesson. Night Light gives the reader a warm evening palette.
- **Bring your own book.** Sign in to import EPUB, text-based PDF, TXT or Markdown files. Bookworm splits the text into lessons and keeps uploads private to your account. Scans and protected books are unsupported.

![Bookworm mobile design: language selection, reading, home and lesson journey](design/mobile.png)

## 2. The Sarvam technology behind Bookworm

Bookworm uses **seven Sarvam products**. Here's where each one appears in a reader's journey.

| Sarvam product | What it does in Bookworm |
| --- | --- |
| [Sarvam Translate](https://docs.sarvam.ai/api-reference/text/translate-text) | Translates passages from imported books between 23 supported languages using `sarvam-translate:v1`. |
| [Token Factory](https://docs.sarvam.ai/api/token-factory) | Runs `deepseekv4.1-flash-1214` for experimental Haryanvi adaptations, including translations to and from the dialect. |
| [Bulbul](https://docs.sarvam.ai/api-reference/text-to-speech/convert) | Narrates passages with `bulbul:v4-flash`. Readers can choose from 82 voices across 11 languages. |
| [Sarvam 105B](https://docs.sarvam.ai/api/token-factory/models/sarvam-105b) | Explains a difficult passage in simpler language. It also produced the additional regional-language versions of the starter lessons. |
| [Saaras](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe) | Transcribes a spoken quiz response with `saaras:v4` so the reader can review and edit it before submitting. |
| [Sarvam Prism](https://docs.sarvam.ai/api/token-factory/models/sarvam-prism) | Compares a free-form answer with the expected idea and returns a verdict and confidence score. |
| [Dictate](https://docs.sarvam.ai/api-reference/dictate/clip) | Turns a spoken reflection into an editable note attached to the passage. |

**Language coverage:** The [reading catalog](languages.js) covers Sarvam Translate's 23 languages plus Haryanvi. [Narration](voices.js) is available in Bengali, English, Gujarati, Hindi, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil and Telugu. Quizzes are available in English, Hindi and Haryanvi. Voice input supports Hindi and English.

The [source notes](public/sources.txt) distinguish original Sanskrit passages from AI-generated study paraphrases. The paraphrases have not had specialist review, and dialect quality varies.

## 3. Why Sarvam is essential to Bookworm

Consider a reader who listens in Tamil, wants a simpler explanation, and prefers to answer aloud in Hindi. Bookworm needs to carry the same idea through translation, narration, transcription and assessment. A word-for-word match would reject many good answers.

Sarvam lets us keep that entire interaction under **one provider and one reader-owned API key**. Bulbul reads the passage, Sarvam 105B explains it, Saaras captures the reader's answer, and Prism checks whether it conveys the expected meaning. Dictate lets the reader keep a personal takeaway in their own words.

We generated **322 included recordings**: 146 Hindi audiobook tracks, 11 welcomes and 15 lessons in each of 11 languages. Signed-in readers can play them without spending credits. The Worker checks the session before delivering each recording.

For personal books, alternate voices and interactive AI features, add a key under **Profile → Sarvam & voices**. The Worker encrypts the key before storing it. When you request an AI feature, the Worker sends the relevant text or recording to Sarvam. New requests can consume your credits. Bookworm caches generated translations and narration privately for your account.

## 4. Deployment and architecture

The [live app](https://bookworm.4nkitd.workers.dev/) runs on Cloudflare Workers. The diagram shows how a release reaches Cloudflare and where requests go after deployment.

```mermaid
flowchart TD
    Repo[GitHub: 4nkitd/bookworm] -->|Check out main| Build[Build with Vite and verify starter media]
    Build -->|Manual release| Deploy[Wrangler deploy]

    subgraph Cloudflare
        Assets[Static assets: PWA, lessons and starter audio]
        Worker[Bookworm Worker: API and rate limits]
        DB[(D1: accounts, progress and book summaries)]
        Bucket[(Private R2: uploads, extracted text and generated media)]
        Cron[Scheduled trigger every 15 minutes]
        Worker <--> DB
        Worker <--> Bucket
        Cron --> Worker
    end

    Deploy --> Assets
    Deploy --> Worker
    Worker <-->|Serve assets| Assets
    Reader[Phone or desktop PWA] <-->|Sign-in and library requests| Worker
    Reader <--> Cache[(Device cache: app shell and privacy page)]
    Worker <-->|On-demand AI requests| Sarvam[Sarvam APIs]
    Worker -->|Eligible reminders| Push[Web Push]
    Push --> Reader
```

The browser extracts text before uploading the original file and lessons. The bookshelf fetches summaries from D1; opening a private book loads its text from R2. The app requires connectivity to verify sign-in. Authentication applies to the deployed app; the starter content in this public source repository is still public.

### Run locally

Install Node.js 22.16 or later and Bun, then run:

```sh
git clone https://github.com/4nkitd/bookworm.git
cd bookworm
bun install --frozen-lockfile
npm run dev
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787). The development command builds the PWA, applies the local D1 schemas and starts Wrangler. Use `npm.cmd` if PowerShell blocks `npm.ps1`. Rebuild after frontend changes. Accept the update prompt outside the reader and audio player, or close all Bookworm tabs and reopen the app.

### Deploy your own instance

1. Follow the [Cloudflare setup guide](BACKEND.md#cloudflare-setup) to create your own D1 database and private R2 bucket. **Replace the production bindings in `wrangler.jsonc` before running remote migrations.**
2. Configure a separate `SARVAM_ENCRYPTION_KEY` for your deployment. See [Web Push setup](REMINDERS.md) and [optional Google sign-in](BACKEND.md#google-sign-in). Keep secrets out of source control and `public/`.
3. Run the [test suite](TESTING.md), then deploy manually:

```sh
bun run build
bun x wrangler deploy --keep-vars
```

Pushing to GitHub alone does not deploy. Configure R2 expiration rules for `translations/` and `speech/` if you need a retention limit. Deleting a book or removing an API key does not purge those caches.

[Backend and storage](BACKEND.md) · [Learning APIs](LEARNING.md) · [Testing](TESTING.md) · [Issue catalog](QA.md)
