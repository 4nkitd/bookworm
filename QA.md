# Bookworm issue catalog · 25 December 2026

**Current access policy (26 December):** Guest reading and offline playback described in the historical checks below have been retired. Sign-in now precedes all library access. New checks cover direct links, authenticated playback, logout across tabs, and removal of older guest caches.

Baseline: `e558bcd`. Scope: user journeys, content consistency, browser accessibility, performance, persistence, PWA lifecycle, imports, Cloudflare bindings and API integration. Tests use Edge on Windows, emulated mobile viewports, local Wrangler, Miniflare and simulated external services. See [TESTING.md](TESTING.md) for repeatable commands.

## Pass 1: functional and accessibility fixes

| ID | Symptom | Change and verification |
| --- | --- | --- |
| 01 | Opening a deleted upload or bad lesson silently selected the Gita and rewrote Resume. | Explicit unavailable screens preserve the previous position. `review.py` checks both URLs. |
| 02 | A malformed guest record froze startup. | Guard parsing and normalize missing fields. Verified a damaged record loads onboarding. |
| 03 | A theme change in tab B erased tab A’s narrator preference. | Conditional D1 writes and merge on conflict. Tested independent changes to voices, theme, marks, reflections and completed lessons. |
| 04 | A failed save gave no recovery path and logout could discard the change. | Retry on reconnect or in Profile; warn before discarding. Simulated 503 followed by a successful retry. |
| 05 | A private shelf load failure disappeared on render, presenting an empty library. | Show a persistent retry control. Verified failed load then successful restore. |
| 06 | Entering a reader that was already open saved unchanged progress again. | Skip redundant position writes, save language changes explicitly. Reviewed reader load and preference restoration. |
| 07 | Hindi and Haryanvi readers received English quizzes. | Added 30 translated questions and 90 choices, preserving answer order. `catalog.test.js` and `review.py` cover keys, sources and language switching. |
| 08 | Mute selected before first playback was ignored. | Initialize audio with the selected mute state. `reader.py` covers real browser playback using a silent WAV. |
| 09 | Returning from a quiz left stale elapsed time and seek controls active. | Clear the seek state on stop and clamp jumps. Verified quiz close and replay. |
| 10 | A slow audio request blocked controls and could not be cancelled. | Cancel pending narration or preview and support retry. Simulated pending and failed requests. |
| 11 | Preview announced Pause while the visible action said Stop. | Synchronize the accessible name and button text. Verified preview changes and completion. |
| 12 | Dictation bypassed character limits. | Preserve the draft and show the transcript separately when it does not fit. Tested both fields with near-limit text. |
| 13 | Switching between typed and multiple-choice answers left contradictory feedback. | Clear obsolete feedback and handle reopened dialogs. Verified both answer paths. |
| 14 | Markdown code comments split chapters and closing hashes appeared in headings. | Track code fences and clean heading markers. Verified chapter count and code text. |
| 15 | EPUB preformatted text lost indentation and line breaks. | Preserve preformatted blocks. Tested ordered chapters, inline markup and metadata. |
| 16 | TXT continuation titles repeated the section number. | Number each untitled passage once. Verified a Hindi grapheme at the split boundary. |
| 17 | Imports with too many lessons reached the server; a previous error persisted after file selection. | Reject over 3,000 lessons before upload and clear old errors. Verified replacement with a valid file. |
| 18 | Search lost queries when switching filters, ignored author names and had no clear action. | Retain the query, search normalized metadata and reset by toggling search. Verified all four upload formats and filters. |
| 19 | Switching books did not identify the current selection. | Mark the active book and offer a continuation shortcut on longer paths. Verified after reload. |
| 20 | Sign-in dialogs lacked names and lost focus when switching forms. | Label dialog titles and restore focus on replacement. Tested keyboard navigation, Escape and focus return. |
| 21 | Selected languages, filters and navigation were not announced; focus moved to the page body. | Added ARIA states and restored selected-button focus. Verified via keyboard and `review.py`. |
| 22 | Night Light hero copy had low contrast over the artwork. | Adjusted the illustration mask and text colours; local sampled minimum improved from 3.55:1 to 5.45:1. Reviewed inputs and dialog errors as well. |
| 23 | The first tab lacked offline access and `/index.html` missed the cached shell. | Claim clients on activation and normalize the root URL. Repeated service worker tests and offline navigation. |
| 24 | Reminder settings could report failure during first install. | Wait up to ten seconds for service worker readiness. Retested mocked enrollment and opt-out. |
| 25 | Reminder clicks failed when an existing window could not navigate or focus. | Open a new resume window as fallback. Verified both outcomes and daylight-saving duplicate suppression. |
| 26 | Late install prompts did not update an open Profile. | Update the button on browser install events. Simulated both lifecycle events. |

## Pass 2: combined build and scale

| ID | Symptom | Change and verification |
| --- | --- | --- |
| 27 | A 3,000-lesson journey rendered 15,081 elements and reported completion with one lesson remaining. | Page 30 lessons around the first unread one, use set membership and floor the percentage. The same fixture renders 243 elements and reports 99%. One local sample took 157 ms before and 32 ms after; timings vary. |
| 28 | Finishing the final lesson out of order could strand earlier unfinished lessons. | Next lesson skips completed entries and wraps to unfinished work. Completion depends on the whole book. |
| 29 | Selecting an untranslated language hid the original upload behind a paid action. | Keep the labeled source passage visible until translation is requested. `browser.py` checks text before and after translation. |
| 30 | A cached older client could fail its second save after progress versioning was introduced. | Accept the previous snapshot format and increment its revision on the server. Worker tests exercise consecutive legacy writes. |
| 31 | Local registration failed after changing the D1 binding ID. | The new local emulator database had no tables. Reapplied both local schemas with Node and reran registration and sign-in successfully. |

## Verification boundaries

The Google sign-in addition has separate browser and Worker tests using simulated callbacks and a local test identity provider. Live sign-in requires the Google OAuth web client ID. Paid Sarvam calls, natural speech quality, physical microphones, native OS push, iOS/Safari, and independent linguistic review remain unverified. Concurrent edits to the same field use the last submitted value. Offline account changes must sync before closing the tab. The test suite does not constitute a full accessibility certification.

## Bookshelf and Journey review · 26 December 2026

Baseline `08f18df`, reviewed using Agent Browser CLI with the installed Microsoft Edge browser.

| ID | Symptom | Change and check |
| --- | --- | --- |
| 32 | The full Gita audiobook was a separate banner, while its shelf cover opened a five-lesson sample. | One cover opens a book page with direct playback of the 18 chapters and a separate guided lesson path. Old book-specific Journey links still work. |
| 33 | Curated titles all said 0% without explaining scope. | The shelf identifies a full Hindi audiobook, previews and private books. The Gita study progress is separate from listening. |
| 34 | Journey showed a single book’s lessons, even for a new reader. | Added empty state, chronological first-start records, dates, latest activity and per-book resume links. Earlier records are shown without fabricated dates. |
| 35 | The player could report completion after skipping to the end. | Merge unique time ranges actually played, including across tabs. Seeking and repeated listening do not earn extra credit. Tested a skip to the final passage. |
| 36 | Back from a book could loop back into its lesson. | Return to the previous book entry where possible. Verified lesson → book → browser Back returns to the shelf. |
| 37 | Importing as a guest unexpectedly opened a password form, and authentication always sent readers to Profile. | Explained account requirements, made both account actions visible and restored the initiating flow, including Import. |
| 38 | A slow deletion could redirect a reader after leaving the book. | Guard the pending operation, disable repeat submissions and refresh the currently visible collection. |

## Launch review · 26 December 2026

Baseline `e5c4e3e`. Checked the entry experience, link sharing, privacy and updates using Microsoft Edge.

| ID | Finding | Release check |
| --- | --- | --- |
| 39 | The Hindi audiobook action ended at 817 px on a 375 × 740 screen. | A compact language chooser leaves both free entry points visible at six tested sizes from 320 × 660 to 1366 × 768. |
| 40 | First load waited for the catalog before requesting account state. The offline shell also fetched the PDF parser for every visitor. | Load both requests in parallel, preload the illustration and catalog, and load PDF parsing code only for imports. PDF import and offline reading passed. |
| 41 | Existing readers had no indication a new release was waiting. Cached public audio disappeared on upgrade. | A real browser service worker upgrade test verified the prompt stays hidden in a lesson, accepts on the book page and preserves played audio offline. |
| 42 | Visitors lacked a single explanation of what is stored and what costs credits. | Linked `/privacy` from the welcome screen, account form and Profile. Added a confirmed guest progress reset. |
| 43 | Shared URLs had no preview artwork or public book share action. | Added a 1200 × 630 preview, canonical and social metadata, and a public book share action with a copy fallback. Tested the share payload and verified private uploads do not show it. |

Google SSO was subsequently configured with a production OAuth web client. The live Google button and sign-in prompt were verified. Email recovery, self-service account removal, third-party social card appearance and native iOS behavior remain outside these checks. The privacy page describes the current retention limitations.
