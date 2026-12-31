# Phase 4E refinement verification

This refinement focuses on reply quality and readability. The mobile adapter, web layout fixture and native Android checks provide different kinds of evidence. [Physical Android verification](#physical-android-verification)

## Assistant replies

- The screen and answer bubbles are branded **AgriSmart AI Assistant**. A separate technical label shows the model reported by the backend and the GroqCloud provider. The local configuration returned `openai/gpt-oss-120b` throughout live testing.
- The system prompt puts the practical next step first, asks for brief plain-language replies by default, and permits detail on request. It asks for focused field context where needed and keeps important precautions early. It calls for the requested language, advises against tables, and prohibits invented citations, application rates, doses and fixed irrigation schedules.
- A server-side check detects common numeric rate, timing, depth and threshold patterns and unexpected script mixing in the three supported languages. It substitutes a localized reply asking for field context or directing the farmer to local advice. The check is conservative and can withhold a useful detailed answer. It covers specific patterns. It cannot establish that a model reply is factually correct, agriculturally appropriate, or fluently translated. Replies are generated without document retrieval.
- The existing `POST /assistant` response keeps `success`, `answer`, `model`, and `provider`. The client renders reply text with native React Native components. Headings, bold text, paragraphs, bullets, numbered lists and explicit HTTPS links are supported. An unexpected Markdown table becomes vertically stacked labeled fields. HTML tags and script/style blocks do not become UI elements. Unsafe link destinations are discarded. **Copy response** writes readable text, including safe link destinations, to the existing clipboard module. No package changes were needed for this refinement.

## Completion limit

The same detailed English tomato question reached `finish_reason: length` at 500 completion tokens on the original prompt. With the revised prompt, a 1,200-token budget, and low reasoning effort for the supported GPT-OSS models, the comparable provider probe reached `finish_reason: stop` at 939 completion tokens. One probe per configuration is a reproduction and follow-up, with no guarantee that every long reply will complete. A provider-reported length cutoff keeps the available reply and appends a localized notice. If the reply also triggers the safety check, the localized fallback remains visible with the cutoff notice. The server logs the category without recording the question or answer. [Groq API reference](https://console.groq.com/docs/api-reference) [Groq reasoning options](https://console.groq.com/docs/reasoning)

## Live checks through the mobile adapter

All requests below were non-personal and returned HTTP 200 from FastAPI with model `openai/gpt-oss-120b`. Latencies are single laptop-to-FastAPI-to-Groq round trips. The first iteration exposed an invented rate and mixed-script text in Telugu, which prompted the server-side guard. The table records the final guarded workflow.

| Language | Scenario | Round trip | Observed result |
| --- | --- | ---: | --- |
| English | Brief irrigation question with little field context | 1,571 ms | The guard substituted a field-check reply and asked about crop and growth stage. |
| Telugu | Fertilizer amount with no crop or soil test supplied | 1,610 ms | The reply asked about the crop and soil testing and referred to local advice. It gave no fertilizer quantity. |
| Hindi | Detailed comparison of possible causes of yellow tomato leaves | 1,915 ms | The guard substituted a cautious fallback. This case illustrates the trade-off when a detailed reply contains unsupported numerical cues. |
| English | Brief explanation of the reason for soil testing | 1,086 ms | Two sentences on nutrients and avoiding excess fertilizer. |
| Hindi | Detailed comparison of mature and immature compost | 1,643 ms | Short headings and bullets covered appearance, smell, and cautions. The proposed handling of immature compost still warrants local review. |

The five samples used the requested script, with ordinary Latin notation such as `pH` allowed in Telugu and Hindi. No unexpected writing system appeared in the final samples. This was a script and readability check. Independent translation and agronomic review remain open.

## Local verification

| Check | Result |
| --- | --- |
| Mobile tests | 82 passed, including all 75 existing tests and 7 new rendering, link and clipboard tests. |
| Backend tests | 63 passed, including all 61 existing tests and new checks for localized truncation and risky reply handling. |
| React/Vite tests | 3 passed. |
| TypeScript and ESLint | Mobile type checking and mobile and web ESLint passed with Node.js 22.16.0. |
| Expo Doctor | Version 1.21.9 passed 20 of 20 checks. `expo install --check` reported that dependencies were up to date. |
| Android export and development bundle | Android export passed. Metro served the Android manifest and launch bundle over Wi-Fi. |
| Narrow layout | The actual reply component rendered with DOM equivalents at 320 px and 360 px, including increased text size at 320 px. Both had zero measured horizontal overflow and could scroll to the final warning. This measures the layout fixture. The native Android text engine and system clipboard are part of the device check below. |
| Copy response | The actual button handler passed readable Unicode text, list structure, HTTPS destinations, and the final warning to the mocked Expo clipboard. |
| Model and dataset integrity | All eight SHA‑256 values and Git blobs matched Phase 4D. [Artifact fingerprints](PHASE_4D_REPORT.md#verification) |
| Git whitespace and credentials | The working diff passed whitespace checks. The captured server logs and Phase 4E changes passed an exact-key and credential-pattern scan. |

Refinement changes cover the Groq service and its tests, the Assistant screen and message components, the Markdown parser and native renderer, the English/Telugu/Hindi labels, the mobile tests and documentation.

## Physical Android verification

The user confirmed that the original Phase 4E assistant flow passed on a physical Android device with GPT-OSS 120B through GroqCloud. ADB listed zero connected Android devices during publication verification. The refined branding and formatting, wrapping and scrolling at larger text sizes, system browser handling of HTTPS links, clipboard paste into Notes, and three-language behavior on the final bundle remain pending on physical Android.

## Final physical Android checklist

Connect to the development laptop's Wi-Fi and open the LAN URL shown by Metro in Expo Go. Reload once to use the current bundle.

1. Open the Assistant and verify **AgriSmart AI Assistant** appears on the screen and reply. Check that the technical line says **GPT-OSS 120B · GroqCloud**.
2. Ask for a short answer and a detailed answer. Check headings, bold text, bullets, numbered lists and paragraph spacing. With a longer reply, check that it opens near the start and the final caution remains reachable by scrolling.
3. On a narrow display or with larger Android text size, check that long lines wrap. If a table appears, verify that its headers and values read as stacked fields without side scrolling.
4. Request a Markdown link to a harmless HTTPS address such as `https://example.org` and check that a supplied link opens in the browser. Tap **Copy response**, paste into Notes, and compare the paragraphs, list items, link destination and final caution.
5. Try the three app languages. Ask a fertilizer-amount question without field details and check for a request for context or a cautious fallback. Report any mixed writing systems or questionable agricultural claims.
