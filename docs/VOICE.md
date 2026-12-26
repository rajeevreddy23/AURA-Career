# Teacher voices (English, Hindi, Telugu, Tamil)

## How it works
- The answer is split into sentences. Each is spoken as soon as it has been written.
- The language is read from the script (Telugu, Tamil, Devanagari; otherwise English), so mixed sentences use the Indian-language voice. Romanised Hindi/Telugu/Tamil is treated as English.
- Each teacher has one voice name used in every language (`src/lib/voice/config.ts`).
- Order: server voice → a device voice of the same language → text only with a message. A voice of another language is never used.
- Audio is cached in the browser (Cache Storage) and in server memory. No model runs on Vercel.

| Teacher | Voice |
|---|---|
| Madhu | Charon |
| Srihita | Laomedeia |
| Pravalika | Sulafat |
| Navya | Kore |
| Rajeev | Iapetus |

## Environment variables (Vercel → Settings → Environment Variables)
| Name | Needed | Purpose |
|---|---|---|
| `GOOGLE_TTS_API_KEY` | Recommended | Google Cloud Text-to-Speech (Chirp 3 HD). Enable the API and billing; restrict the key to this API. |
| `GEMINI_API_KEY` | Already used by the app | Backup voice provider (Gemini TTS). |
| `TTS_PROVIDERS` | Optional | Order, default `google,gemini,kokoro`. |
| `GEMINI_TTS_MODEL` | Optional | Comma-separated models, default `gemini-3.8-flash-lite-tts,gemini-3.8-flash-tts`. |
| `KOKORO_TTS_URL`, `KOKORO_TTS_API_KEY` | Optional | Your own hosted Kokoro server (English only). |

Never prefix these with `NEXT_PUBLIC_`.

## Cost and limits (check current pricing pages)
- Chirp 3 HD: first 1 million characters a month free, then about US$30 per million.
- Gemini TTS free tier has low daily request limits. One request per sentence can use them up in a short session, so do not rely on it alone.

## Engines considered
| Engine | Licence | Telugu / Tamil | Decision |
|---|---|---|---|
| Kokoro (hangry-labs/kokoroTTS) | Apache-2.0; Docker image has GPL parts | No / No | Optional, English only |
| therealtimex/onnx-tts-web | MIT | No / No | Not used (very early project) |
| coqui-ai/TTS (XTTS v2) | Code MPL-2.0; model under Coqui Public Model License | No / No | Not used (needs own server) |
| Google Chirp 3 HD / Gemini TTS | Paid API with free allowance | Yes / Yes | Used |

## Tests
`npm run test:voice` checks detection, splitting, teacher identity, provider routing, caching and failover with the providers stubbed.

## Still to check by ear, with real keys
For each teacher in English, Hindi, Telugu and Tamil (Voice settings → Preview):
- [ ] sounds like the same teacher across languages, and unlike the other four
- [ ] pronunciation and naturalness, including English terms inside Telugu/Tamil/Hindi
- [ ] delay before the first sentence
- [ ] Android Chrome and iPhone Safari: playback, pause, resume, replay
