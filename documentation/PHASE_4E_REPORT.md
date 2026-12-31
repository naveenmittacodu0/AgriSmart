# Phase 4E mobile AI farmer assistant

## Architecture

At the Phase 4D baseline, the mobile Assistant tab could draft a question. FastAPI and the React/Vite client already supported assistant requests through the Groq service. Phase 4E connects the mobile composer to that route using the shared API client. The Assistant renders a transcript with up to 16 question-and-answer exchanges in memory, including pending, failed, and cancelled requests. Users can choose a suggestion, start a new conversation, retry the latest failed or cancelled question, and copy an answer. The five-tab navigation and light theme continue to use the existing app components.

The adapter sends the current question with a plain-language instruction to answer in English, Telugu, or Hindi. FastAPI supplies one system message and the current user message to Groq. An earlier question can remain visible after navigation within the app session. Each new model request receives only the current question and language preference. The existing API has no structured fields for crop predictions, scan results, soil tests, weather, or location. Users may include relevant non-identifying farm details in the question they review and send. The app does not read those other features' state for a submission.

## Existing API contract

| Operation | Wire contract |
| --- | --- |
| `POST /assistant` request | JSON `{"question":"..."}`. The backend allows 3–2,000 Unicode characters and requires at least three characters after trimming surrounding whitespace. Mobile reserves room in the 2,000-character budget for the language instruction. |
| Success | HTTP 200 with `success: true`, nonempty `answer`, nonempty `model`, and `provider: "Groq"`. The app validates the response before rendering its supported Markdown subset. |
| Invalid body | FastAPI returns HTTP 422. The client validates before sending and maps server validation failures to localized text. |
| FastAPI rate limit | HTTP 429 with `Retry-After`. The default limit is 12 assistant requests per client address over 60 seconds. The app enforces the delay across retry, new messages, and conversation clears. |
| Groq or configuration failure | FastAPI returns HTTP 503 for a missing key or upstream throttling, and HTTP 502 for upstream rejection, connection failure, timeout, or empty output. The backend logs the safe upstream category and status. The client receives the public status only. An upstream authentication rejection therefore appears as the localized provider error. The adapter also maps a 401 or 403 from the app's HTTP endpoint to an access error. |

The Groq SDK timeout is set to 25 seconds with automatic retries disabled. The mobile adapter allows 32 seconds for the complete request, including reading the response. The app respects a valid `Retry-After` header when supplied. The current backend path for an upstream Groq 429 returns 503 without forwarding a delay. Cancellation stops the app waiting and prevents late replies from appearing after a reset or navigation. A request already received by the backend can still complete upstream. [Assistant router](../backend/routers/advisory.py) [Groq service](../backend/services/groq_assistant.py)

## Model, prompts, and tokens

The local backend is configured for `openai/gpt-oss-120b` through GroqCloud's OpenAI-compatible chat completions endpoint. The code defaults to `openai/gpt-oss-20b` when the environment does not specify a model. Groq documents GPT‑OSS 120B as a text-in, text-out mixture-of-experts model with a 131,072-token context window. The app runs inference on GroqCloud infrastructure. The refined backend caps completions at 1,200 tokens and adds a visible notice when the provider reports a length cutoff. [Groq model reference](https://console.groq.com/docs/model/openai/gpt-oss-120b)

Tokens are the pieces of text the model reads and generates. The input contains the server's fixed instructions, the preferred answer language, and the submitted question. The context window limits the total sequence the model can process. The app's 2,000-character request limit and the server's 1,200-token completion budget are separate constraints. Similar character counts in different languages can tokenize differently.

The system prompt asks for relevant, plain-language farming guidance, practical field checks, and explicit uncertainty. It instructs the model to avoid invented citations, unverified fertilizer and pesticide rates, definitive diagnoses, and yield guarantees. It points farmers toward applicable labels and local agricultural extension for high-risk decisions. The model can still produce inaccurate, overly confident, off-topic, or wrong-language answers. Use lab guidance, local expertise, and product labels for consequential decisions. The translated UI and generated language quality await fluent-speaker review.

This assistant generates replies from the prompt and the model's learned parameters. It receives no verified documents or retrieval results. A future retrieval-augmented generation workflow would select relevant passages from a trusted corpus, include those passages in the prompt, and preserve sources for the user to verify. This phase supplies neither document search nor model tools. All replies remain text in the app.

## Privacy, security, and performance

- Uvicorn loads the existing ignored `backend/.env` file explicitly. The key's presence was checked without displaying it, and the mobile environment contains no Groq setting. FastAPI alone contacts Groq.
- The composer explains where the current question goes and asks users to omit identifying information and exact locations. The app never attaches GPS coordinates, photos, stored predictions, or earlier messages automatically. The in-memory limit bounds transcript size, and clearing resets it locally. **Copy response** writes only the selected answer to the clipboard on demand.
- The backend keeps its rate limits and logs provider status, duration, and a sanitized request ID where available. Provider error bodies, conversation text and credentials are absent from app errors. Assistant requests supply messages without callable tools. The UI renders formatted native text and makes validated HTTPS links tappable.
- The app prevents duplicate submissions while one request is active. Retry is manual. The only new dependency is `expo-clipboard` 58.0.4, which ships in Expo Go. This phase uses the existing cloud model and adds no local inference workload. [Expo Clipboard](https://docs.expo.dev/versions/latest/sdk/clipboard/)

## Files

| File | Change |
| --- | --- |
| `backend/services/groq_assistant.py` | Refines the system prompt, guards risky reply patterns, and handles provider truncation within the existing response contract. |
| `backend/test_api.py` | Verifies the FastAPI route with a mocked Groq SDK response and asserts the message roles, prompt guidance, and completion limit. |
| `mobile/src/api/assistant.ts` | Defines and validates the contract, adds the language preference within the question budget, and maps safe HTTP errors. |
| `mobile/src/features/assistant/conversation.ts` | Keeps short-term transcript state, enforces one request at a time, and supports cancellation, cooldown, retry, and clearing. |
| `mobile/src/features/assistant/message.tsx` | Renders message bubbles, result states, retry and cancel controls, and the clipboard action. |
| `mobile/src/app/assistant.tsx` | Connects the Assistant tab, suggested questions, composer, conversation scrolling and session actions to the new workflow. |
| `mobile/src/i18n/en.ts`, `te.ts`, `hi.ts` | Localize the interface, privacy notice, status messages, and failure handling. |
| `mobile/package.json`, `mobile/package-lock.json` | Declare and pin the SDK-compatible clipboard module. The existing test glob picks up the new assistant suite. |
| `mobile/tests/assistant.test.mjs` | Covers requests, response validation, length limits, network failure, timeout, cancellation, cooldown, duplicate prevention, state, reset, and translations. |
| `mobile/README.md`, `documentation/PHASE_4E_REPORT.md` | Document local startup, the feature, its limits, and verification. |

## Baseline verification

| Check | Result |
| --- | --- |
| Phase 4D prerequisite | PR #11 is merged at `7fd1b76`. Local `main` was current after a fast-forward-only pull. The existing `feature/phase4e-ai-farmer-assistant` branch starts at that commit. |
| Mobile tests | 75 passed, including all 65 baseline tests and 10 new assistant tests. |
| Backend tests | 61 passed, including the FastAPI assistant route with mocked Groq completion and existing security and provider-failure coverage. |
| React/Vite tests | 3 passed. |
| TypeScript and ESLint | Mobile type checking passed. ESLint passed in mobile and web. |
| Expo | Dependency compatibility passed. Expo Doctor passed 20 of 20 checks. Android bundle export passed to `mobile/.expo/phase4e-android`. |
| LAN development services | FastAPI health reported `ready`. Metro served the Android manifest and development bundle over Wi-Fi with HTTP 200. |
| Git whitespace | Passed for tracked changes and newly added Phase 4E files. |
| Artifact integrity | All eight model, dataset, and label SHA‑256 values matched the Phase 4D report, and all eight Git blobs matched `7fd1b76`. [Recorded hashes](PHASE_4D_REPORT.md#verification) |
| Physical Android | The user confirmed the original Phase 4E assistant flow on a physical Android device with GPT‑OSS 120B through GroqCloud. The confirmation covers the original flow as a whole. [Refinement verification record](PHASE_4E_REFINEMENT.md#physical-android-verification) |

### Live provider verification

The initial credential produced Groq HTTP 401 and FastAPI HTTP 502. After the user updated `backend/.env`, FastAPI was restarted with that file. All three subsequent non-personal questions returned valid Groq responses from `openai/gpt-oss-120b`, confirming authentication and model access. The measurements below cover the mobile conversation store and API client through the local FastAPI service, including the Groq call and response decoding.

| Answer language | Topic | FastAPI HTTP | Round trip | Response quality |
| --- | --- | --- | --- | --- |
| English | Two checks for root-zone moisture before irrigation | 200 | 1,722 ms | Suggested probing and checking soil by feel. The answer exceeded the requested brevity and presented fixed sampling depths and moisture cues too broadly. |
| Telugu | What to examine before interpreting leaf spots | 200 | 1,207 ms | Suggested checking spot patterns and recent field conditions before drawing conclusions. A stray Chinese phrase interrupted the Telugu text. |
| Hindi | Why test soil before sowing | 200 | 747 ms | Connected soil testing with nutrient planning and pH. It also overclaimed what a soil test says about pest and disease risk and crop output. |

The mobile integration check verified the exact single-question payload, duplicate blocking while pending, decoded replies, and clearing the in-memory transcript. The FastAPI access log confirmed all three HTTP 200 responses. An exact-key and credential-pattern scan found no matches in the captured FastAPI log or working-tree changes. Both environment files are ignored. These are sample observations of relevance and language, with agronomic and fluent-speaker validation still pending.

## Physical Android checklist

Start FastAPI and Metro on the development laptop. On a phone connected to the same Wi-Fi, open the LAN URL shown by Metro in Expo Go. Check FastAPI at `http://<laptop-wifi-ip>:8000/health`. Use the `--env-file backend/.env` startup command after updating credentials or restarting FastAPI. [Mobile development setup](../mobile/README.md#phase-4e-farm-assistant)

1. Open **Assistant** from the bottom tab and Home shortcut. Check the empty transcript and the question field.
2. Tap a suggested question, edit it independently, and confirm that it stays in the draft until you press **Send**.
3. Send a short agricultural question. Confirm that the question appears, the loading indicator displays, and repeated taps produce a single exchange. Try a blank and a very long draft to check validation.
4. After the backend key is valid, verify a real Groq reply appears. Read the on-screen guidance and check that the reply is treated as general assistance.
5. Select English, Telugu, and Hindi in Profile, then send a non-personal question in each. Check interface labels and reply language.
6. Send two independent questions. Check that previous exchanges remain visible for reference. Select **New conversation** and confirm the transcript and draft clear.
7. On a successful reply, tap **Copy response**. Paste into a local notes app and compare with the displayed text.
8. Stop FastAPI while leaving Metro running. Send a question and verify the localized network error. Restart FastAPI with the environment file and retry the same question.
9. During a request, tap **Cancel request**, verify the cancelled state and retry manually. Try switching tabs or starting a new conversation during a request and check that late responses stay out of the transcript.
10. Run the crop recommendation, leaf scan, and weather/location flows to check for regressions.

## Viva questions

1. **Where does the model run?** Groq runs inference. FastAPI sends the prompt and returns the answer. The mobile app handles interaction and display.
2. **What is a token?** A token is a piece of text the model represents internally. A word may split into several tokens, and the split can differ across languages.
3. **Why use a system message?** It gives the model instructions about agricultural scope, response language, uncertainty, and cautious guidance before it reads the user's question.
4. **What does the context window measure?** It limits the amount of tokenized input and generated output the model can consider within a request. AgriSmart supplies only two messages for each answer.
5. **How would RAG improve this feature?** Retrieval could supply vetted local guidance or other relevant sources to the model and show users where the information came from.

## Software interview questions

1. **Why use runtime response validation with TypeScript?** Types describe expected data at compile time. Incoming JSON must be checked before application code uses it.
2. **How does the app avoid double sends?** The conversation store records the active request before waiting on the network. Further submissions return while that request is active.
3. **How are late replies handled after cancel or reset?** The app aborts the request and clears the active controller. A completed operation can change state only if its controller is still active.
4. **How does the app respect rate limits?** It reads the server's `Retry-After`, disables sends and retry for that interval, and waits for a deliberate retry action.
5. **Why route provider calls through FastAPI?** FastAPI protects credentials, applies request validation and rate limits, and maps upstream failures to safe app responses.

## Publication branch

Phase 4E is published from `feature/phase4e-ai-farmer-assistant` with the commit message `feat: integrate multilingual AI farmer assistant`.
