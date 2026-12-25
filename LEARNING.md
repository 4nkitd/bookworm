# Learning endpoints

The Worker must authenticate the account and check its saved Sarvam key before calling `learning(request, env, account, sarvam)` with the unread request. Send `FormData` directly and let fetch set its multipart boundary. These POST routes return JSON with `Cache-Control: no-store`. The module sends the submitted material to Sarvam using the account’s credits and does not persist it.

| Route | Input | Result and limits |
| --- | --- | --- |
| `/api/explain` | JSON `{text, lang}` | `{text}` from [sarvam-105b](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2). `en`, `hi`, `hr` (Haryanvi), or `sa`. Language selection is a prompt; quality may vary. |
| `/api/direct-translate` | JSON `{text, from, lang}` | `{text}` from [sarvam-translate:v1](https://docs.sarvam.ai/api-reference/text/translate-text). Explicit source `from` and destination `lang`: `hi`, `en`, `sa`. Formal translation, maximum 2,000 characters. |
| `/api/assess` | JSON `{question, expected, answer}` | `{correct, confidence}` from [Prism](https://docs.sarvam.ai/api-reference/decisions/systemone). Confidence measures decisiveness from 0 to 1 for either verdict. A high value can accompany an incorrect answer. Use for practice; model judgments can be wrong. |
| `/api/transcribe` | Multipart `file`, `lang` | `{text}` from [Saaras v4](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe), with number normalization. |
| `/api/dictate` | Multipart `file`, `lang` | `{text}` from [Dictate](https://docs.sarvam.ai/api-reference/dictate/clip), snapshot `dictate-v1-2026-11-05`, formatted as personal notes. If finishing fails, Sarvam can return the raw transcript in `text`. |

JSON bodies are limited to 64 KiB. Text fields must be nonblank and at most 2,500 UTF-16 code units each unless a smaller limit appears above. Audio requires `hi` or `en`, a nonempty `audio/*` file up to 4 MiB, and a total body up to 4 MiB plus 16 KiB. Keep clips within 30 seconds. The Worker checks bytes and declared MIME type; Sarvam handles decoding and duration validation. Empty output, including silence, returns 502.

Run `bun test tests/learning.test.js` for mocked payload and validation tests. These tests do not exercise live model availability, billing, decoding, or Worker authentication.
