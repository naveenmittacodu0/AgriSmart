# Phase 4F voice farmer assistant

AgriSmart’s Assistant accepts typed questions and recorded English, Telugu, or Hindi questions. The voice workflow uses Expo Audio to capture and preview a clip, FastAPI and Groq Whisper to transcribe it, the existing GPT-OSS assistant to answer the edited question, and Expo Speech to read the result. The user initiates each recording, each upload, and each send.

## Setup and architecture

Phase 4E was merged by PR #12 at `7df8621`. A fast-forward-only pull reported that `main` was current. Phase 4F work is local on `feature/phase4f-voice-assistant`.

| Component | Behavior |
| --- | --- |
| Expo Audio 58.0.12 | Records mono AAC to an M4A file in the application cache. The timer ends at about 30 seconds, with a small allowance for AAC framing below the backend’s hard limit. The farmer can stop, cancel, preview, or delete and record again. |
| FastAPI | Applies request-body limits and an upload deadline before decoding. PyAV decodes the audio and FastAPI sends a freshly written mono 16 kHz WAV to Groq. The upload and normalized clip are used only for this request. |
| Groq Whisper | Uses `whisper-large-v3-turbo` by default and the chosen `en`, `te`, or `hi` language hint. The result opens in an editable review field. The original recording remains available for preview until confirmation, deletion, or leaving the tab. |
| GPT-OSS 120B | The configured backend uses `openai/gpt-oss-120b`. The explicit confirmation sends the edited question and selected answer language to the existing assistant. The in-memory transcript, structured formatting, agricultural guidance rules, manual retry, and cancellation follow Phase 4E. |
| Expo Speech 58.0.4 | Looks up installed voices for the answer’s language, preferring `en-IN`, `te-IN`, and `hi-IN` when available. It uses identifiers returned by the device. Structured headings, list text, link labels, and warnings become readable speech in sequential chunks. The answer stays visible if speech fails. Automatic playback is off by default and resets when the app restarts. |

The project uses Expo SDK 58.1.5 with Expo Audio and Expo Speech included in the SDK 58 version of Expo Go. The app config declares microphone access and disables background audio capabilities. The React/Vite frontend continues to use the original text endpoint. PyAV 19.1.0 is the only new direct backend dependency and is installed from a binary wheel in the existing Python 3.12 environment. The mobile manifest declares the existing `expo-asset` 58.0.21 package directly, as Expo Doctor requires for Expo Audio’s peer dependency. [Expo Audio](https://docs.expo.dev/versions/v58.0.0/sdk/audio/) [Expo Speech](https://docs.expo.dev/versions/v58.0.0/sdk/speech/) [PyAV](https://pypi.org/project/av/)

The conversation uses **AgriSmart AI Assistant** branding and simple English, Telugu, and Hindi progress messages. **Profile → About AgriSmart → AI Technologies** shows the demo setup before first use and the latest model reported by each successful backend operation during the app session. It also identifies GroqCloud for recognition and answer generation and Expo Speech for device playback. The upload and question privacy notices still identify the external service.

## API contracts

### `POST /assistant/transcribe`

Send `multipart/form-data` with one `file` and one `language` field. The supported language values are `en`, `te`, and `hi`. Supported file content is single-track AAC in M4A or 16-bit PCM WAV, at 8–48 kHz with one or two channels. The content determines the format. The file limit is 2 MiB and the multipart body limit is 2 MiB plus 16 KiB. The server checks the decoded duration from 0.3 through 30 seconds and rejects clips with no usable signal.

A successful response returns HTTP 200 with the same language hint, a nonblank transcript, and provider metadata.

```json
{
  "success": true,
  "text": "How do I check soil moisture?",
  "language": "en",
  "model": "whisper-large-v3-turbo",
  "provider": "Groq"
}
```

| HTTP status | Meaning |
| --- | --- |
| 400 | Malformed multipart, empty file, or audio that could not be decoded. |
| 408 | Upload body exceeded the configured receive deadline. |
| 413 | File or request body exceeded its byte limit. |
| 415 | Unsupported container, codec, sample rate, channels, or number of tracks. |
| 422 | Missing or invalid fields, audio outside the permitted duration, unusable sound, or no usable transcript. |
| 429 | Per-client rate limit, local demo budget, or upstream quota. A valid `Retry-After` is forwarded when available. |
| 502 | Upstream rejection, invalid upstream response, or provider connection failure. |
| 503 | Transcription admission is full or the Groq setup is unavailable. Busy admission includes `Retry-After: 1`. |
| 504 | Groq did not complete within the upstream deadline. |

The default upload receive deadline is 15 seconds, the provider deadline is 20 seconds, and the mobile request deadline is 40 seconds. The app allows a manual retry and honors any returned retry delay. Cancellation ignores late results and aborts the app’s HTTP request. A provider call already reached by the request can still finish and count toward the quota.

### `POST /assistant`

The existing route receives JSON with one `question` string. The mobile adapter prefixes the selected answer language and validates the total 2,000-character budget. A successful response contains `success`, `answer`, `model`, and `provider`. It receives the confirmed text only. The recording and earlier exchanges are outside the request. [Phase 4E API details](PHASE_4E_REPORT.md#existing-api-contract)

## Privacy, resource limits, and cost

- The app requests microphone access on an explicit tap. It cancels active capture when the app backgrounds or leaves the Assistant tab. Clearing, deleting, confirming a question, or leaving the tab drops the local clip and transcript. An abrupt process termination can leave a temporary file for the operating system to clear from the cache.
- The recording stays local until **Transcribe recording**. The upload notice names GroqCloud and advises against including identifying details. Temporary multipart spools are closed, the provider receives a freshly generated WAV with a neutral filename, and application logs contain safe status categories without audio, transcripts, or credentials. The Groq key stays in the backend environment. Groq’s own processing and retention are subject to its service settings. [Groq data controls](https://console.groq.com/docs/your-data)
- FastAPI checks declared and streamed body size, limits multipart parts to one file and one language field, and bounds admitted transcription jobs separately from leaf inference. The decoder accepts a small set of audio formats and discards container metadata. It stops at the decoded duration limit and checks an elapsed-time budget between packets.
- The existing Groq organization’s Free plan was confirmed by the account owner. Groq publishes Whisper Turbo Free plan defaults of 10 requests per minute, 100 requests per day, 1,800 audio seconds per hour, and 7,200 per day. The model metadata request confirmed account access and returned no quota counters. Organization and project overrides can make the account’s effective limits differ. Groq counts at least 10 seconds of audio per transcription for usage billing purposes. [Groq rate limits](https://console.groq.com/docs/rate-limits) [Groq speech-to-text](https://console.groq.com/docs/speech-to-text)
- The app uses the existing provider, sends one transcription per deliberate tap, and disables automatic provider retries. Defaults are four transcription requests per client per 60-second API window, two concurrent admissions, and 30 provider attempts per rolling first-request 24-hour window per FastAPI process. Invalid audio does not spend the local provider-attempt budget. The budget resets on process restart. On a single worker, 30 full clips account for at most 900 audio seconds in one local budget window, with other applications on the Groq organization sharing the provider quota. Configuration is documented in [the backend environment example](../backend/.env.example).
- Devices use their configured system speech engine. A language voice may require a download from the operating system or speech engine provider. Missing voices leave the text usable and do not initiate a cloud TTS call from AgriSmart.

## Recognition and speech fundamentals

Automatic speech recognition estimates a sequence of written tokens from an audio signal. Whisper resamples the waveform and extracts a time–frequency representation. Its Transformer encoder converts acoustic features into a sequence of contextual representations. An autoregressive decoder cross-attends to those representations and predicts text tokens using a language and task context. Large-v3 Turbo retains the large-v3 encoder and reduces the decoder from 32 layers to four. The large-v3 family uses 128 Mel frequency bins. [Whisper paper](https://cdn.openai.com/papers/whisper.pdf) [Large-v3 Turbo model card](https://huggingface.co/openai/whisper-large-v3-turbo) [Large-v3 model card](https://huggingface.co/openai/whisper-large-v3)

For a sampled waveform `x[n]`, multiply overlapping frames by a Hann window `w[n]` and compute a short-time Fourier transform.

```text
X[t,k] = sum_n x[tH+n] w[n] exp(-2π i kn / N)
P[t,k] = |X[t,k]|²
E[t,m] = sum_k M[m,k] P[t,k]
L[t,m] = log(max(ε, E[t,m]))
```

`H` is the hop size, `N` the transform size, and `M[m,k]` the Mel filter-bank weight of bin `k` in band `m`. Mel filters aggregate spectral power on a perceptual frequency scale. The log compresses the dynamic range, and the floor `ε` handles zero energy. The equations show the feature construction before model-specific normalization.

Word error rate (WER) is `(S + D + I) / N`, where `S`, `D`, and `I` count substitutions, deletions, and insertions against a reference of `N` words. Character error rate (CER) applies the same calculation to characters. Normalization and tokenization affect both measures, especially in scripts with combining marks. For the checks below, text was case-folded and NFC-normalized. Punctuation was removed, WER used whitespace-delimited words, and CER counted Unicode code points after removing whitespace.

Text-to-speech performs the reverse transformation in the interface. AgriSmart passes readable text and a selected voice to the system TTS engine, which handles pronunciation and acoustic synthesis. The app splits long text within the engine’s documented input limit, stops speech before microphone capture or preview, and stops preview before speaking an answer.

## Live verification

FastAPI received one synthetic, non-personal AAC clip per language. The WAV canonicalization and Whisper request were included in each measured HTTP round trip. eSpeak NG ran locally as a test fixture generator. The smartphone microphone, accent coverage, and native TTS output are outside this measurement.

| Language | Clip | FastAPI | Round trip | WER edits / words | CER edits / code points | Observation |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| English | 1.91 s | 200 | 1,820 ms | 0 / 6 | 0 / 23 | Matched the reference question about soil moisture. |
| Telugu | 2.74 s | 200 | 1,668 ms | 4 / 4 | 24 / 27 | Output was unusable for the reference question. It needs replacement or a new recording before sending. |
| Hindi | 2.12 s | 200 | 875 ms | 2 / 5 | 2 / 21 | Recognizable soil-moisture question with spelling and nasalization differences. |

The reviewed English transcript was sent separately to `POST /assistant` and returned a nonempty answer from `openai/gpt-oss-120b` in 1,550 ms. Background noise, speech quality, local vocabulary, dialect, and the quality of the device microphone can change recognition accuracy. Rural-speaker accuracy remains unmeasured. User review remains mandatory. The app can flag digital silence and some no-speech responses. A fluent-looking result can still be inaccurate.

## Verification and file inventory

| Check | Result |
| --- | --- |
| Mobile | 93 passed, including all 82 existing tests, 10 new voice tests, and the Profile attribution test. |
| Backend | 72 passed, including all 63 existing tests and 9 new transcription tests. |
| React/Vite | All 3 existing tests passed. |
| TypeScript and ESLint | Mobile TypeScript and the mobile and web lint scripts passed with Node.js 22.16.0. |
| Expo | Dependency compatibility and Expo Doctor 20/20 passed. Android app config declared microphone permission. The final Android export passed to the ignored `mobile/.expo/phase4f-publication-android` directory. |
| Local services | Before the UI refinement, FastAPI health, the SDK 58 Android manifest, and the Android launch bundle each returned HTTP 200 on the Wi-Fi address. |
| Artifact integrity | All eight working-tree SHA-256 hashes and Git blobs matched Phase 4D. [Artifact fingerprints](PHASE_4D_REPORT.md#verification) |
| Git whitespace | Tracked changes and new Phase 4F files passed the whitespace check. |
| Physical Android | The user confirmed the Phase 4F voice assistant worked on physical Android on January 1, 2027. [Confirmation scope](#physical-android-verification) |

| Files | Work |
| --- | --- |
| `backend/.env.example`, `backend/config.py`, `backend/main.py`, `backend/request_limits.py` | Voice model and limits, application wiring, concurrency admission, and streaming validation. |
| `backend/routers/transcription.py`, `backend/services/voice_audio.py`, `backend/services/groq_transcription.py`, `backend/requirements.txt` | Typed API, content decoding, safe provider request and errors, and pinned audio dependency. |
| `backend/test_transcription.py`, `mobile/tests/assistant-voice.test.mjs` | Voice contract, state transitions, format, quotas, cancellation, speech, and cleanup tests. |
| `mobile/package.json`, `mobile/package-lock.json`, `mobile/app.json` | SDK-matched Expo packages and microphone configuration. |
| `mobile/src/api/transcription.ts`, `mobile/src/features/assistant/voice-recording.ts`, `mobile/src/features/assistant/voice-controls.tsx` | File-backed upload, recorder and preview controls, and transcript review. |
| `mobile/src/features/assistant/speech.ts`, `mobile/src/features/assistant/markdown.ts`, `mobile/src/features/assistant/message.tsx`, `mobile/src/features/assistant/conversation.ts`, `mobile/src/app/assistant.tsx` | Device speech control, readable speech formatting, turn language, and Assistant integration. |
| `mobile/src/components/icon.tsx`, `mobile/src/i18n/en.ts`, `mobile/src/i18n/te.ts`, `mobile/src/i18n/hi.ts` | Accessible microphone and speaker actions and localized messages. |
| `mobile/src/app/profile.tsx`, `mobile/src/api/assistant-technologies.ts`, `mobile/src/api/assistant.ts`, `mobile/tests/assistant-markdown.test.mjs`, `mobile/tests/assistant.test.mjs` | Profile attribution with in-session metadata from assistant and voice API responses and regression checks for the branded reply and Profile section. |
| `mobile/README.md`, `documentation/PHASE_4F_REPORT.md` | Setup, report, and device verification checklist. |

## Physical Android verification

On January 1, 2027, the user confirmed that Phase 4F worked on a physical Android device. This is confirmation of the voice workflow as a whole and predates the publication UI refinement. Individual checklist outcomes, device model, operating-system version, language-specific results, error-path results, and the final Profile layout remain unrecorded on hardware. The synthetic probes above measure recognition on three samples, independently of the device confirmation.

### Repeatable checklist

Open the development laptop’s Metro LAN URL using the SDK 58 build of Expo Go. The phone and laptop need to be on the same Wi-Fi.

1. On **Assistant**, tap **Record a question**. Deny microphone access, check the localized message, and send a typed question. Grant access and return to Assistant.
2. Record, check the timer, stop, and play the preview. Delete the clip and record again. Let a clip reach the automatic limit.
3. In English, record and transcribe “How do I check soil moisture?” Check the transcript and preview the original.
4. Select Telugu in Profile and record a Telugu question. Review the transcript carefully and note any recognition errors.
5. Select Hindi and repeat. Confirm the recording language remains selected through transcript review.
6. Edit a word in the review field. Clear the text to verify that sending is blocked, then restore a valid question. Check that transcription and preview leave the conversation untouched until you confirm.
7. Confirm the question and verify that the formatted answer appears under **AgriSmart AI Assistant**. Open **Profile → About AgriSmart → AI Technologies** to check the answer model, transcription model, and playback technology.
8. Listen to the answer, stop partway through, and replay it. Turn on automatic playback, then send a new question. Start recording during speech and check that speech stops first.
9. Try a language with an unavailable device voice. Check the instructions and read the text response. Add the corresponding system voice if desired and retry.
10. Cancel during recording and during transcription. Switch tabs or background the app during a recording and verify the recording is discarded.
11. Turn off Wi-Fi with a finished recording, try to transcribe, then reconnect and retry. For quota or busy behavior, use a test configuration or simulated 429 response and check the delay and typing fallback.
12. Recheck the existing text assistant, crop recommendation, leaf scan, weather, soil, fertilizer, and irrigation flows.

## Viva questions

1. **Why does Whisper use a spectrogram?** It provides information about how speech frequencies change over time, which the encoder can use to distinguish sounds.
2. **What does the encoder learn?** It maps acoustic features to contextual representations that the decoder can attend to when predicting tokens.
3. **Why supply the chosen language?** A language hint helps the decoder interpret similar sounds in the intended language. The user still reviews the result.
4. **How do WER and CER differ?** WER counts word edits, while CER counts character edits. A small spelling error can count as a full word substitution.
5. **What is synthesized locally?** The reply text is read by the operating system’s speech engine using a device voice. The app performs the cloud recognition step through the backend.

## Software interview questions

1. **Why validate decoded duration?** A user-supplied duration or container header can disagree with the actual audio. Counting decoded samples measures what will be sent upstream.
2. **Why use both per-client rate limits and concurrent admission?** A rate limit controls repeated requests over time. Admission caps simultaneous decoding and provider work before the server reads large bodies.
3. **How does a cancelled request avoid stale UI?** The app aborts the active transport, clears its controller, and checks controller identity before recording a result.
4. **Why preserve `Retry-After`?** It gives the client a server-supplied retry delay or date so it can gate retries during a quota or capacity window.
5. **Why keep speech recognition separate from answer generation?** Recognition can produce plausible but incorrect text. The intermediate review gives the farmer control over what becomes the question.

## Publication branch

Phase 4F uses `feature/phase4f-voice-assistant` with the commit message `feat: add multilingual voice farmer assistant`.
