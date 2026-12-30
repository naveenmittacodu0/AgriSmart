# Phase 4D soil, fertilizer and irrigation advisory

## Architecture

At the Phase 4C baseline, the mobile app showed placeholders for these workflows. The React/Vite app already called the modular FastAPI advisory router. Its fertilizer and irrigation services evaluate fixed rules independently of Random Forest and MobileNetV2. The mobile weather provider already shared confirmed location, the latest forecast and its freshness across screens.

Phase 4D connects Home and Crops to two hidden Expo Router screens. Soil analysis and Fertilizer open the same form. Irrigation opens a separate form with optional weather review. The shared form validates input, manages submission and renders advisory cards. The typed API adapters use the existing fetch client and validate successful responses before rendering. Irrigation reads the existing weather store and sends only the crop plus the four field measurements required by FastAPI. The five bottom tabs continue to provide Home, Crops, Scan, Assistant and Profile.

## Existing API contracts

| Route | Request | Success response |
| --- | --- | --- |
| `GET /crops` | None | `crops`, the array of 22 canonical Random Forest class labels. The bundled mobile catalog matched the live list. |
| `POST /fertilizer-advice` | Required `crop` (string, length 1–50), `nitrogen`, `phosphorus`, `potassium` (numbers ≥ 0, expected in kg/ha), `ph` (number from 0 to 14, dimensionless) | `success`, `crop`, `npk_unit`, `nutrient_status` (keyed by `Nitrogen`, `Phosphorus`, `Potassium`), `deficiencies`, `soil_ph`, `soil_ph_status`, `fertilizer_suggestions`, `note` |
| `POST /irrigation-advice` | Required `crop` (string, length 1–50), `temperature` (−50 to 70 °C), `humidity` (0–100% relative humidity), `rainfall_mm_7d` (0–2,000 mm), `soil_moisture` (0–100%) | `success`, `crop`, `status`, `recommendation`, `note` |

Both POST routes accept arbitrary crop strings within the schema bounds. Mobile limits selection to the verified catalog, sends the canonical ID, and localizes its display name. The crop is echoed for context. FastAPI returns HTTP 422 for schema errors. The shared mobile client translates the HTTP status and exposes a parsed `Retry-After` delay if present. Requests have the existing 10-second timeout. These endpoints accept every listed measurement as required. Weather import is optional. Neither endpoint accepts soil type, growth stage, measurement method, or other field inputs.

## Fertilizer rule audit

For each nutrient `i`, the server evaluates `value[i] < threshold[i]`, where `threshold = (280, 22, 140)` in the assumed N, P and K units. Equality gives the `Adequate` branch. The server collects nutrients below the cutoffs, generates source-selection prompts, and labels pH `< 5.5` as `Acidic`, `5.5 ≤ pH ≤ 7.5` as `Near neutral`, and `pH > 7.5` as `Alkaline`. Crop and pH do not change the NPK cutoffs or select a fertilizer dose. The server has no application-rate formula.

The implementation documents kg/ha and illustrative cutoffs. The repository supplies no supporting local calibration, extraction methods, sampling depth, or elemental-versus-oxide convention for phosphorus and potassium. The crop-training CSV documents no usable NPK unit convention for this advisory, the yield CSV contains historical yields, and the disease artifacts contain model data and labels. None of those artifacts support the cutoffs. The mobile workflow requires the report to explicitly list kg/ha for all three nutrients and passes the numbers as entered. A matching unit alone cannot establish comparability between soil-test methods. The result shows the submitted values, pH, general pH context and the API limitations note. Suppressed data includes the unvalidated NPK classes, gap flags, suggestions and server pH band. Lab-based fertilizer guidance for a particular crop requires a documented test method and local agronomic calibration. [Backend fertilizer service](../backend/services/fertilizer_advisor.py) [University of Delaware soil-test interpretation](https://www.udel.edu/academics/colleges/canr/cooperative-extension/fact-sheets/interpreting-soil-phosphorus-and-potassium-tests/) [LSU AgCenter soil testing and interpretation](https://www.lsuagcenter.com/~/media/system/4/b/a/d/4bad81ca0f97f86899ddacee691317fb/p3934%20soil%20sampling%20recommendation_ag724pdf.pdf)

## Irrigation rule audit

Let `M` be the reported soil moisture percent, `R` the total recorded rain in mm for the preceding seven days, `T` the temperature in °C and `H` the relative humidity percent. The server evaluates these branches in order.

| Condition | Backend status |
| --- | --- |
| `M < 25` and `R < 10` | `Consider irrigation` |
| Otherwise, `M < 40` and `R < 20` | `Monitor` |
| Otherwise | `No immediate signal` |

If `T ≥ 35` and `H ≤ 35`, the server adds a heat and low-humidity message. This modifier does not change the status. The mobile card shows the returned status, recommendation and limitations note in English and shows the four submitted factors. The server documents neither a moisture measurement basis, such as volumetric versus gravimetric, nor calibration for field capacity, crop root depth, soil texture, growth stage or location. It computes neither an irrigation quantity nor a duration. Mobile asks for a measured root-zone percentage and explains that irrigation screening requires it. The result is preliminary field-check guidance. [Backend irrigation service](../backend/services/irrigation_advisor.py) [University of Minnesota Extension irrigation scheduling](https://extension.umn.edu/natural-resources/conservation/agricultural-soil-and-water/basics-of-irrigation-scheduling)

### Weather context

Irrigation offers temperature and relative humidity only from a fresh Phase 4C snapshot with explicit `°C` and `%` units, valid readings and a confirmed location. The preview includes the saved place and provider-local time. The user explicitly copies the values or enters field readings manually. The existing 15-minute freshness window uses `now − updated_at < 15 minutes`. A failed refresh, server-stale response, or device-restored forecast requires a refresh before copying. A changed or expired import requires reconfirming fresh values or clearing the copied values. The provider's daily precipitation series is a forecast in this app and is unsuitable as the past seven days of observed rain. Enter recorded rainfall manually. [Weather service](../backend/services/weather_service.py) [Open-Meteo forecast API](https://open-meteo.com/en/docs)

## Files

| File | Change |
| --- | --- |
| `mobile/src/app/_layout.tsx` | Registers the two hidden advisory routes. |
| `mobile/src/app/index.tsx` | Adds a Home soil shortcut and makes both fertilizer and irrigation shortcuts open their forms. |
| `mobile/src/app/crops.tsx` | Connects Soil and Fertilizer rows to the shared route and Irrigation to its route. |
| `mobile/src/app/soil-advisory.tsx` | Connects the shared soil workflow, fertilizer adapter and soil result. |
| `mobile/src/app/irrigation-advisory.tsx` | Connects the irrigation workflow, existing weather state, adapter and result. |
| `mobile/src/api/field-advisory.ts` | Defines the request and response types, response checks, endpoints and the safe fertilizer display projection. |
| `mobile/src/components/choice-field.tsx` | Extracts the accessible expandable choice control for advisory workflows. |
| `mobile/src/components/decimal-input.ts` | Extracts localized decimal parsing and numeric range validation. |
| `mobile/src/features/crop-recommendation/form.ts` | Uses the shared decimal parser for the existing crop form. |
| `mobile/src/features/weather/advisory.tsx` | Uses the common choice control for its existing crop and growth-stage options. |
| `mobile/src/features/field-advisory/form.ts` | Defines the two field sets and checks every numeric value, crop choice and required NPK unit. |
| `mobile/src/features/field-advisory/submission.ts` | Manages one request per workflow with cancellation, safe errors and a manual retry cooldown. |
| `mobile/src/features/field-advisory/weather-context.ts` | Validates weather freshness, source units and copied-value provenance. |
| `mobile/src/features/field-advisory/workflow.tsx` | Builds the shared keyboard-aware form, weather preview, validation feedback and request states. |
| `mobile/src/features/field-advisory/results.tsx` | Displays soil readings, fertilizer limitations and the server's irrigation result with submitted factors. |
| `mobile/src/i18n/en.ts`, `te.ts`, `hi.ts` | Add complete interface copy in English, Telugu and Hindi. |
| `mobile/src/i18n/crop-names.ts` | Adds Telugu labels for jute and moth beans while preserving the canonical IDs. |
| `mobile/tests/crop-recommendation.test.mjs` | Updates the assertions for the two newly localized crop labels. |
| `mobile/tests/field-advisory.test.mjs` | Covers inputs, units, response validation, suppressed fertilizer fields, weather eligibility, cancellation, duplicates, errors and retry. |
| `mobile/package.json` | Runs every mobile test file with the existing Node test runner. |
| `mobile/README.md` | Updates navigation instructions and links the Android checklist. |
| `documentation/PHASE_4D_REPORT.md` | Records architecture, rules, verification and review materials. |

Ask fluent Telugu and Hindi speakers to review regional crop names, especially jute and moth beans in Telugu, and check the wording for NPK, acidity, alkalinity, lab interpretation, root-zone moisture, relative humidity, and preliminary irrigation screening. The result cards label server prose as English-only.

## Verification

| Check | Result |
| --- | --- |
| Phase 4C merge and branch | PR #10 merged at `49cc4ca`. A fast-forward-only pull confirmed that main was current. The feature branch starts at that commit. |
| Mobile tests | 65 passed, including all 52 baseline tests and 13 new tests. |
| Backend tests | 61 passed using the existing backend environment and `python -m unittest discover -v`. |
| React/Vite tests | 3 passed via `node --test src/assistantErrors.test.js`. |
| TypeScript and ESLint | Mobile type checking passed. ESLint passed in mobile and web. |
| Expo dependency compatibility | Passed using `expo install --check`. |
| Expo Doctor | 20 of 20 checks passed. |
| Android bundle export | Passed. Local output is `mobile/.expo/phase4d-android`. |
| LAN development services | FastAPI health reported `ready`. The Expo Android manifest and its development bundle both returned HTTP 200 from Metro. |
| Git whitespace | Passed. |
| Artifact integrity | Eight of eight working-tree artifacts matched their Git blobs at `49cc4ca`. SHA‑256 matched the pre-edit measurements below. |
| Physical Android | The user confirmed that Phase 4D passed on a physical Android device in Expo Go on December 31, 2026. |

The laptop compared the mobile adapters' decoded JSON with direct HTTP JSON from FastAPI using identical validated inputs. Every comparison matched. The fertilizer display projection retained the real echoed pH and limitations note. A live forecast for Vijayawada provided verified temperature and humidity units and produced a usable preview. These checks verify software behavior. Scientific validation of the thresholds would require method-specific lab results and suitably calibrated local field data.

| Endpoint | `rice` input | Direct and mobile adapter output |
| --- | --- | --- |
| Fertilizer | N 100, P 10, K 80, pH 6.5 | Backend classifies all three as `Low`. Mobile displays the measured values, pH and limitations. |
| Fertilizer | N 280, P 22, K 140, pH 7.5 | Backend classifies all three as `Adequate`. Mobile displays the measured values, pH and limitations. |
| Irrigation | M 15%, R 2 mm, T 36 °C, H 30% | `Consider irrigation`, with heat and low-humidity message. |
| Irrigation | M 25%, R 10 mm, T 35 °C, H 36% | `Monitor`. |
| Irrigation | M 40%, R 20 mm, T 27 °C, H 60% | `No immediate signal`. |

| Artifact | SHA‑256 |
| --- | --- |
| `datasets/Crop_recommendation.csv` | `54A5A6E5408668E668667EFC50DE2FC867C1B875E0431B4F54DD331B0A109A4E` |
| `datasets/PlantVillage/splits/color_test.txt` | `7DBCD2AD10577180D7C6B880AC20E95BA19D065E409E4957A7ADAD833A1C455A` |
| `datasets/PlantVillage/splits/color_train.txt` | `C6A0B8594F40310CBDFF8F1325979D0DE39E6C4CFC24C6CBFA1522C2C54CC5DC` |
| `datasets/india_crop_yield_faostat.csv` | `FFDCD587033323B3006B60307492794F9A25A7F5EC27C6549BB8F51143D5594C` |
| `ml_models/crop_model.joblib` | `542BB6124F0AA40FAD4C15D0A7D367D1066C19285F488746193BB7964D5B51A5` |
| `ml_models/plant_disease_classes.txt` | `14C46D9D16B9D773D0183AE0B08C474947BA660D87F83760579B0EDE139B2EBA` |
| `ml_models/plant_disease_model.keras` | `22425277F3AF18A0BA8A7245695FA7E5281C2EECE50E1DDACE46CAA97BBCA5B7` |
| `ml_models/plant_disease_model_v2.keras` | `B0BAE1886C8C662682D816FCB304FB14DD9261AD2261170EF2B6E58A79ADF3CB` |

## Performance and security

The advisory screens use small JSON requests and the bundled crop list. An open form can reuse the in-memory weather snapshot without a fetch. Identical taps during an active POST share the one-request guard. The client aborts on cancellation or navigation and discards late responses. A request already received by FastAPI can finish. An HTTP cooldown blocks resubmission until the deadline and requires a user action to retry. Existing weather caching, backend resource limits, artifacts, dependencies and the React/Vite frontend remain in place.

Runtime checks treat response JSON as untrusted. Forms enforce finite numbers, supported ranges and explicitly selected units. The new requests send the crop ID and its readings only. They use no credentials, new device permissions or extra persisted data. The app leaves service secrets in the backend and shows translated errors without echoing server error details.

## Physical Android checklist

The user's confirmation covers Phase 4D physical Android testing. The confirmation did not specify the handset model, Android version, or individual checklist outcomes. Scientific validation of the advisory thresholds and fluent-speaker localization review remain separate.

To repeat the test, start FastAPI and Metro with the LAN commands, connect the phone to the laptop's Wi‑Fi, and open the project in Expo Go. [Mobile setup](../mobile/README.md)

1. Open **Soil analysis** from Home and Crops. Open **Fertilizer advisory** from both and confirm it reaches the same form. Enter a value and confirm navigating between the shortcuts returns to the shared form. Try Android Back and confirm the five existing tabs are available.
2. Choose Rice and select `kg/ha`. Enter N `100`, P `10`, K `80`, and pH `6.5`. Verify the field labels, pH help, soft keyboard scrolling and submitted values.
3. Submit the soil test. Check the fertilizer limitations card and English note. Confirm the app shows no nutrient rating, deficiency, product or application rate for this case. Reset the form, confirm it clears, and try cancelling a request if it stays pending long enough.
4. Open **Irrigation advisory** from both entry points. Use Rice, soil moisture `15`, past seven-day rain `2`, temperature `36` and humidity `30`. Verify `Consider irrigation`, the heat and low-humidity message, the limitations and submitted values.
5. In Weather, confirm a location and refresh. Return to irrigation and review the place, timestamp and estimates. Confirm the copy, then check temperature and humidity and enter recorded rain yourself. Try clearing the imported values. Reopen with a device-saved or expired forecast and check the refresh/manual path.
6. Run irrigation with manually entered weather and no saved location. All API measurements are required. Leave moisture blank and check the measurement explanation. Enter `0` for recorded rain when there was none.
7. Try an unknown NPK unit, negative N, nonnumeric P, pH `15`, moisture `101`, rain `2001`, and temperature `71`. Check field-specific errors and confirm that valid edits can be resubmitted.
8. With Expo Go already open, stop FastAPI briefly while leaving Metro running. Submit to see the network error, restart FastAPI and press **Retry**. If a request lasts long enough, tap submit quickly twice and try **Cancel** before resubmitting.
9. Select English, Telugu and Hindi in Profile. Verify both forms, crop labels, error messages and result cards. Check the English-only label on the backend text. Repeat at a larger Android font size.
10. Run the existing crop recommendation flow and verify its inputs and ranked crop result.
11. Run Scan with a known supported leaf image and verify its plant disease result.
12. Verify Weather search, GPS preview and confirmation, saved location, forecast refresh and the Phase 4C farming advisory.

## Viva questions

1. **Why require confirmation of kg/ha?** The fertilizer service assumes that unit, and a report may use a different basis. Confirmation prevents accidental submission of incompatible inputs.
2. **Why show pH and withhold nutrient ratings?** pH is a submitted measurement with general agronomic context. The NPK classes depend on undocumented methods and locally uncalibrated cutoffs.
3. **Is fertilizer advice produced by machine learning?** The service uses fixed thresholds and rule-based messages. Random Forest handles the separate crop recommendation feature.
4. **What changes the irrigation status?** Soil moisture and past seven-day rainfall select the branch. Temperature and humidity can append a caution.
5. **What would scientific validation require?** Identify the soil test and moisture measurement methods, calibrate against local crop and soil data, and evaluate recommendations using independent field results.

## Software interview questions

1. **Why validate a response after TypeScript compilation?** TypeScript cannot guarantee the shape of incoming JSON. Runtime checks reject bad responses before a card reads them.
2. **How are duplicate requests avoided?** The request controller registers the active request synchronously before awaiting the network. Further submissions return while it is active.
3. **How does cancellation handle a late response?** The client aborts the fetch and the controller checks that the request is still current before publishing state.
4. **How is `Retry-After` handled?** The client parses supported seconds or HTTP-date values. The workflow respects the deadline before accepting a manual retry.
5. **How do localized crop names stay compatible with FastAPI?** The dropdown stores the canonical ID and uses the selected language only to render its label.

## Release branch

Phase 4D is based on `49cc4ca` and is published from `feature/phase4d-soil-fertilizer-irrigation` for review against `main`. The comprehensive UI/UX redesign is deferred until the major features are implemented.

Commit subject is `feat: add mobile soil, fertilizer, and irrigation advisory`.
