# AgriSmart mobile

The Android app uses React Native, TypeScript and Expo Router with Expo SDK 58. Use Node.js 22.16.0 or a compatible newer LTS runtime. Windows PowerShell can select the repository's existing portable Node for the current shell.

Run from the repository root:

```powershell
$mobileNode = Join-Path (Get-Location) '.venv/agrismart-tools/node-v22.16.0-win-x64'
if (Test-Path (Join-Path $mobileNode 'node.exe')) {
    $env:Path = "$mobileNode;$env:Path"
}
node --version
Set-Location mobile
npm.cmd ci
npm.cmd start
```

Connect the phone and laptop to the same local network. In Expo Go on Android, tap **Scan QR code** and scan the code from Metro. Keep Metro running while you test. For an SDK mismatch, select the SDK 58 Android build on the [Expo Go download page](https://expo.dev/go).

## API settings

Copy `.env.example` to `mobile/.env` and set `EXPO_PUBLIC_API_BASE_URL` to `http://<laptop-wifi-ip>:8000` for local development or to the API's HTTPS URL for a deployment. The app accepts IPv4 addresses and DNS hostnames, with an optional path prefix. `mobile/.env` is ignored by Git. Restart Metro after changing the URL. Expo bundles `EXPO_PUBLIC_` variables into the app. Keep keys such as `GROQ_API_KEY` in the backend environment.

Profile checks `GET /health` when its connection card mounts. Use **Check connection again** or **Retry connection** to refresh the result. A healthy response can report `disease_model: "not_loaded"` because that model loads on its first scan. If the crop model is unavailable, the card still shows that FastAPI is reachable. Assistant replies also require a valid server-side Groq key.

## Phase 3C Android connectivity test

Connect the phone and laptop to the same trusted Wi-Fi or personal hotspot. In PowerShell, run `ipconfig` and find the active Wi-Fi adapter's IPv4 address. On the phone, `localhost` refers to the phone itself. The laptop's Wi-Fi address tells the phone where FastAPI actually runs.

From the repository root, start one FastAPI worker bound to the Wi-Fi IPv4 address. Save the same address and port in `mobile/.env`.

```powershell
$backendIp = Read-Host 'Enter the laptop Wi-Fi IPv4 address from ipconfig'
.\backend\.venv\Scripts\python.exe -m uvicorn main:app --app-dir backend --host $backendIp --port 8000 --workers 1
```

In a second PowerShell window, start Metro on the LAN from the repository root. The setup section above configures the same Node runtime and installs dependencies when needed.

```powershell
$mobileNode = (Resolve-Path '.venv/agrismart-tools/node-v22.16.0-win-x64').Path
$env:Path = "$mobileNode;$env:Path"
Set-Location mobile
npm.cmd start -- --port 8081
```

1. On the laptop, open `http://<laptop-wifi-ip>:8000/health` or use `Invoke-RestMethod` with that URL. Expect JSON with `status`, `crop_model` and `disease_model`.
2. Open the same URL in the Android browser. If the laptop works and the phone cannot reach it, check Wi-Fi membership, hotspot client isolation and existing Windows Firewall rules. Keep Windows Firewall enabled and get approval before changing any rules.
3. Open Expo Go and scan Metro's QR code. Open **Profile** and confirm it shows that the server is connected.
4. In the FastAPI window, press **Ctrl+C** and leave Metro running. In Profile, tap **Check connection again**. Expect a connection error or timeout.
5. Run the same Uvicorn command in the FastAPI window. In Profile, tap **Retry connection**. Expect the app to show that the server is connected again.
6. In Profile, switch to Telugu and Hindi and repeat the connection check with FastAPI running and stopped. Check the status, error message and retry label in each language. Put FastAPI back online after the test.

Keep both Metro and FastAPI running during normal Expo Go testing. Keep the LAN services on the trusted network and avoid router port forwarding.

Expo Go runs on the phone. Metro runs in a Node.js process that serves the development bundle, and FastAPI runs in a separate Python/Uvicorn process that handles API calls. Closing VS Code leaves both services available if you started them in standalone PowerShell windows or they are otherwise still running. Closing the terminal that owns either process, pressing **Ctrl+C**, or putting the laptop to sleep can interrupt that connection. Start the two commands above in separate PowerShell windows for testing with the editor closed. [Expo development server documentation](https://docs.expo.dev/troubleshooting/development-server-connection/)

## Phase 4A crop recommendation

Open **Crop recommendation** from Home or Crops. The form sends seven JSON numbers to `POST /recommend-crop`. The backend reads the original Random Forest artifact and returns the recommended crop ID, a confidence percentage and ranked crop IDs with their percentages. The mobile result records the exact submitted values and localizes crop labels separately from those IDs.

- `N`, `P`, `K` and `rainfall` must be at least zero. `temperature` accepts −50 to 70, `humidity` 0 to 100 and `ph` 0 to 14. All seven fields are required.
- Temperature and humidity use the existing web form's °C and percent labels. The repository's crop training files leave NPK units, the rainfall unit and the rainfall measurement period unspecified. Use inputs comparable to the dataset. The app sends the entered values directly to the backend.
- The form accepts decimal dots or commas and Telugu, Devanagari or ASCII digits. Enter values without thousands separators. **Reset form** clears the values and result. A pending request can be cancelled or abandoned by leaving the screen. A cancelled request may already have reached the server.
- The displayed model score describes the forest's output for the submitted row. It cannot establish correct predictions, field suitability or expected yield. The smoke-test example checks app and API agreement on an existing dataset row. Measuring accuracy requires independent data.

### Android crop smoke test

1. With both services running, open the form from Home and confirm the same screen also opens from Crops.
2. Use the first rice row from `datasets/Crop_recommendation.csv`, rounded to two decimal places for entry. Enter N `90`, P `42`, K `43`, temperature `20.88`, humidity `82`, pH `6.5`, and rainfall `202.94`. Submit and compare the displayed result and submitted values to the direct endpoint response.

   ```powershell
   $backendIp = Read-Host 'Enter the laptop Wi-Fi IPv4 address from ipconfig'
   $inputJson = '{"N":90,"P":42,"K":43,"temperature":20.88,"humidity":82,"ph":6.5,"rainfall":202.94}'
   Invoke-RestMethod -Method Post -Uri "http://${backendIp}:8000/recommend-crop" -ContentType 'application/json' -Body $inputJson |
       ConvertTo-Json -Depth 4
   ```

   The existing artifact returned rice `93.5%`, jute `6.5%`, and watermelon `0%` for those exact values.
3. Enter pH `15` or clear a required field and submit. Check that the form marks the field and keeps the other values. Restore pH `6.5` and submit again.
4. With Metro still running, stop FastAPI briefly and submit the valid values. Expect a network error or timeout. Restart FastAPI and submit again to confirm recovery.
5. In Profile, switch to Telugu and Hindi. Check field labels, validation messages, crop labels and confidence text. The Telugu and Hindi agricultural wording and crop names warrant fluent-speaker review. Unknown crop IDs use the API value as their display fallback.

## Phase 4B leaf scan

Scan uses SDK 58's `expo-image-picker` for camera capture and the system photo picker. Camera capture requests permission. Gallery selection grants access to the chosen photo through the system picker. Both flows show a preview before uploading. You can select a different photo, remove it, cancel an active analysis or clear a result to start another scan.

The app checks the image header, file size and dimensions. Use a single-frame JPEG, PNG or WebP no larger than 10 MiB, 8,000 pixels on either side and 24 million pixels total. On Android, the picker copies the original supported photo with editing off and maximum quality. The app passes a file-backed part with a byte reader, filename and MIME type to Expo SDK 58's `fetch` under the field `file`. Expo reads the part when it builds the multipart body and generates the boundary. FastAPI verifies the full file and applies its configured security limits. The original file can include camera metadata, so select a photo you are comfortable sending to the configured backend.

`POST /detect-disease` returns `success`, `predicted_disease`, `confidence` and `top_predictions`, where each ranked entry contains `disease` and `confidence`. The client allows 90 seconds for upload and inference to account for cold CPU model loading. Cancel stops the app waiting. A server job already running can finish, and a subsequent request can get a busy response. The app honors `Retry-After` before enabling a manual retry.

### Expo Go upload fix

Expo SDK 58 installs Expo's `fetch` as the native global by default. The earlier Scan implementation appended a React Native `{ uri, name, type }` object to `FormData`. Expo's multipart serializer rejected that URI object with `Unsupported FormDataPart implementation` before making an HTTP request. The shared client converted the exception to its network-error state, so the phone showed a connectivity message and FastAPI had no upload to log.

The corrected part provides a lazy `bytes()` reader from Expo FileSystem, with a filename and MIME type derived from the validated photo. Expo reads the original bytes and generates the multipart boundary. The server still receives exactly one field named `file`. A cached photo that becomes unreadable now shows a photo-specific error. The [Expo SDK fetch reference](https://docs.expo.dev/versions/latest/sdk/expo/#expofetch-api) covers which fetch implementation Expo installs.

The confidence score describes the classifier's preference among its 38 trained labels. A plant-health specialist needs additional evidence to diagnose a disease or assess its severity. The result keeps the original class ID alongside the localized label. The Telugu and Hindi scan instructions and crop and disease names warrant fluent-speaker review. Specialized disease terms without a reliable translation use standardized English display names. The Scan screen lists segmentation, severity, Grad-CAM and treatment as planned features.

### Android verification status

On a physical Android device in Expo Go, the corrected upload displayed a real model prediction and its confidence. FastAPI logged two mobile `POST /detect-disease` requests with HTTP 200. The laptop integration check also sent the same licensed JPEG bytes through Expo's multipart serializer and directly to FastAPI, with identical responses.

The device checklist still includes camera capture, permission denial, changing or removing a preview, cancelling the pickers or an analysis, a byte-for-byte phone-to-direct comparison, backend downtime and recovery, language rendering, and Android navigation during analysis. The verified sample predictions check integration. Independent accuracy requires a separate evaluation.

### Physical Android checklist

1. Start or keep running FastAPI and Metro using the LAN commands above. Reload the project in Expo Go and open **Scan** using both the bottom tab and the Home shortcut.
2. Tap **Take photo**, grant camera permission, and photograph one clear leaf. Verify the preview and the **Remove photo** action.
3. Tap **Choose image**, select a supported photo, verify the preview and tap **Analyze leaf**. Check the crop, predicted condition, confidence, two ranked alternatives and selected image. Use **Analyze another image** to reset the screen.
4. For a byte-matched comparison, use the original, unedited image on both devices. The local test used Dwight Sipler's *Early blight on tomato leaves* under [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/). Download **Original file** from [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Early_blight_on_tomato_leaves_(7871930010).jpg) or copy `mobile/.expo/phase4b-leaf.jpg` to the phone as a file. Select that file from the gallery. The verified original is 3,591,091 bytes with SHA-256 `F356736FC8203EF031BF6FFEA824E2C68B6D91EDF6E385D92A99F5E7B3544DB8`.

   ```powershell
   $backendIp = Read-Host 'Enter the laptop Wi-Fi IPv4 address from ipconfig'
   curl.exe --fail --show-error -F 'file=@mobile/.expo/phase4b-leaf.jpg;type=image/jpeg' "http://${backendIp}:8000/detect-disease"
   ```

   The saved model returned `Tomato___Late_blight` at `83.48%`, `Tomato___Early_blight` at `4.26%`, and `Pepper,_bell___Bacterial_spot` at `2.85%`. The source title and top model class differ. This comparison verifies the upload and display path.
5. Deny the camera permission in Expo Go or in Android settings. Verify the explanation and gallery fallback. Open the camera and gallery again and cancel each; the existing selection should stay intact.
6. With Expo Go already open and Metro still running, stop FastAPI briefly and analyze a valid leaf image. Expect a network error or timeout. Restart FastAPI, resubmit, and try cancelling an active analysis if it takes long enough.
7. Switch between English, Telugu and Hindi in Profile. Return to Scan to check the instructions, buttons, labels and result. Check Android Back in the picker, and switch tabs during analysis to confirm that returning to Scan gives a usable state.

## Phase 4C mobile weather and farming advisory

Open **Local weather** from Home or **Weather advisory** under Crops. Search by village, town, or city and tap a result to review it. The search waits 450 ms after typing and shows region and country when available. Entries with the same place name, region, and country include coordinates to help distinguish them. **Confirm Location** saves the preview. Use the search field or **Change location** to correct either kind of preview.

**Find my approximate location** asks for foreground permission. The app stops its position request after the first fix, after 12 seconds, or when you leave the screen. It rounds the fix to 0.001° and sends it through FastAPI to the existing OpenStreetMap Nominatim lookup before confirmation. The preview shows the best available place and address components, with an **Approximate location** label. If the lookup fails or returns no place name, the app offers the approximate coordinates and manual search. Confirmation is required before updating the saved location or requesting its forecast. The app keeps the confirmed location and its last successful forecast in AsyncStorage. **Clear saved location and weather** removes both. [Nominatim reverse lookup documentation](https://nominatim.org/release-docs/latest/api/Reverse/)

Home and the full Weather screen share one state provider. A new location selection requests its forecast once. On reopening, a saved forecast appears immediately with a **Saved on this device** label. Use **Refresh weather** to request an update. The app distinguishes a response from the provider, the server cache, and older data. Look at the data timestamp and last successful update before using a saved forecast. Current conditions are weather-model estimates, and the daily cards are forecasts. Temperature, humidity, precipitation, and wind use the backend unit metadata when available. Hourly rain chance appears when the response has a value for the displayed hour.

### FastAPI contracts

| Endpoint | Request | Response |
| --- | --- | --- |
| `GET /weather/geocode` | `q` with 2–100 characters | `results` with up to five places and their coordinates, region, country, and provider metadata |
| `GET /weather` | Latitude `−90` to `90`, longitude `−180` to `180` | `current`, `hourly`, `daily`, `units`, `timezone`, `updated_at`, `source`, and `cache` (`live`, `fresh`, or `stale`) |
| `POST /weather-advisory` | Coordinates and optional location label, crop, growth stage, soil moisture (`0–100%`), and pH (`0–14`) | Location, the associated forecast, and `advisory` with alerts, tips, broad stress counts, and soil context |
| `GET /weather/reverse-geocode` | Latitude and longitude | Best available `name`, available village, town, locality, city, district, state and country, source and `lookup_status`. When a name is unavailable, the response still returns coordinates. |

Only FastAPI contacts upstream providers. A failed API transport can indicate a device connectivity problem or an unreachable backend. FastAPI `502` means the upstream weather service was unavailable to the server. That status can also include upstream throttling, so the mobile app cannot identify the precise cause from the status alone. FastAPI `429` and other responses with `Retry-After` delay manual requests across search, forecast, and advice. When the laptop and phone can reach each other over the LAN, crop recommendation and disease detection can run without external internet. Fetching new weather requires the laptop to reach the provider.

### Physical Android verification

Phase 4C was confirmed on a physical Android phone in Expo Go. The device check confirmed forecast loading and the Home weather summary, GPS place preview and confirmation, manual location correction, and farming advisory submission and results. Crop recommendation and leaf detection continued working during the regression check.

### Advisory and Android checklist

After confirming a location, open **Farming advisory**. The optional crop and growth-stage selectors provide context. Choose **Enter another crop** for a crop outside the list. Enter soil moisture or pH if you have a measurement. Soil moisture can change the irrigation guidance, and soil pH provides context. **Get farming advice** sends a JSON request to `POST /weather-advisory`, which uses the confirmed coordinates and the same forecast service as the Weather tab. The app shows loading, success and connection or data errors. A successful result shows the backend's weather alerts, field recommendations, stress counts and any entered soil details. The result identifies server-provided text as English only. Navigation, selectors and statuses use the selected app language. Use the advice alongside a field check and local agricultural expertise. The Telugu and Hindi agricultural wording warrants fluent-speaker review. [Weather-rule reference](../documentation/WEATHER_ADVISORY_RULES.md)

1. With FastAPI and Metro running, open Weather from Home and from Crops. Search for a village, town, or city. Tap a result, review the place, and back out before confirming. Check that Home still shows the previous state. Repeat, confirm the result and verify the new Home summary.
2. Verify the current estimate, daily forecast, units, timestamps, and **Refresh weather**. Open **Farming advisory** and submit with optional fields blank, then with a crop, growth stage and measured soil moisture. Check loading and the result cards. Enter an out-of-range number and check that the form blocks it.
3. Try **Find my approximate location**. Check that the preview names the nearby village, town or broader area when available and marks it approximate. Correct the preview with manual search, then confirm. Deny foreground permission or turn off location services and verify manual search. With FastAPI stopped, use GPS to check the coordinate fallback and confirm that an unconfirmed preview leaves saved weather intact.
4. Reopen Expo Go and verify that the saved location and forecast restore with the device-cache label. Leave Metro running, briefly stop FastAPI, then refresh and submit an advisory. Verify both errors and the saved forecast. Restart FastAPI and repeat both actions to check recovery. Try clearing the saved location and weather.
5. Repeat the display checks in English, Telugu, and Hindi. Verify that advisory messages are labeled English. Confirm that crop recommendation and disease detection still work, and check Android Back from Weather.

For a demo, the laptop's local check used the public search term **Vijayawada**. It returned matching places and seven days of forecast data. An advisory for the selected result reused that forecast's timestamp from the FastAPI cache. Choose this or any intended location during the phone test.

## Phase 4D soil, fertilizer and irrigation

Open **Soil analysis** or **Fertilizer advisory** from Home or Crops to enter one set of lab readings. The form requires explicit confirmation that all three nutrients use kg/ha. Review the readings, pH guidance and the limits of the API's illustrative nutrient screening. Open **Irrigation advisory** to enter measured root-zone soil moisture and seven days of recorded rainfall. Current temperature and humidity can be entered manually or reviewed and copied from fresh weather for your confirmed location. The server's preliminary irrigation result and supporting inputs appear together. Server guidance is labeled English-only. [Phase 4D report and Android checklist](../documentation/PHASE_4D_REPORT.md)

The user confirmed that Phase 4D passed physical Android testing in Expo Go on December 31, 2026. The report records the scope and limitations of that confirmation. [Verification record](../documentation/PHASE_4D_REPORT.md#verification)

## Phase 4E farm assistant

Open **Assistant**, type a farming question or choose a suggestion, and press **Send**. The app sends the question and preferred answer language to FastAPI, which requests a reply from Groq. Earlier exchanges are visible in the current app session as a transcript. **New conversation** clears the transcript, **Cancel request** stops the app waiting, **Retry question** resends the latest failed or cancelled question on demand, and **Copy response** copies the displayed answer.

Replies are branded **AgriSmart AI Assistant**. Find models and providers in **Profile → About AgriSmart → AI Technologies**. The answer supports headings, bold, lists and HTTPS links. Tables appear as stacked fields, and copied text preserves the structure and safe link destinations. [Assistant verification report](../documentation/PHASE_4F_REPORT.md)

For local Groq replies, set the key in the ignored `backend/.env` file. Start or restart Uvicorn with `--env-file backend/.env` from the repository root. Use the Wi-Fi address configured in `mobile/.env` as `$backendIp` and start Metro with the LAN command above.

```powershell
.\backend\.venv\Scripts\python.exe -m uvicorn main:app --app-dir backend --env-file backend/.env --host $backendIp --port 8000 --workers 1
```

Use the Phase 4E checklist for the Expo Go test and review the known limits before relying on generated guidance. [Phase 4E report and Android checklist](../documentation/PHASE_4E_REPORT.md)

## Phase 4F voice questions

On Android or iOS, open **Assistant** and choose **Record a question**. Stop and preview the recording, then choose **Transcribe recording** to send it to GroqCloud. Review and edit the recognized text before choosing **Confirm and send question**. Select English, Telugu, or Hindi in Profile before recording. The recording retains that language through transcription and answer generation. Text questions remain available in the same tab.

Select **Listen to answer** beneath a reply to use your device’s text-to-speech engine. Install a voice for the answer’s language in the system text-to-speech settings if prompted. **Automatically read new answers** starts off and applies for the current app session.

Use the SDK 58 build of Expo Go. Install the current mobile dependencies with `npm ci` and update the existing Python 3.12 backend environment with `python -m pip install -r backend/requirements.txt` using that environment’s Python. In the ignored `backend/.env`, use the existing Free-tier Groq key and `GROQ_MODEL=openai/gpt-oss-120b`. The default `GROQ_TRANSCRIPTION_MODEL` is `whisper-large-v3-turbo`. Start the FastAPI and Metro LAN services using the existing commands. [Phase 4F report and device checklist](../documentation/PHASE_4F_REPORT.md)

## Android smoke test

1. Open Home, Crops, Scan, Assistant and Profile. Verify that Crop Recommendation, Soil, Fertilizer and Irrigation open their forms directly. Use Historical Crop Yield and the records shortcuts from Home and confirm that each highlights the related entry on its destination tab.
2. Use the language button in the Home header or Radio choices in Profile to switch among English, Telugu and Hindi. Read the tab labels, headings, buttons and statuses in each language. Fully close the project and reopen it to check that the last language is restored. Repeat the check with a larger Android system font.
3. On Assistant, pick a suggested question, edit the draft and hide the keyboard with Android Back. Follow the Phase 4E checklist to verify sending and recovery, and the Phase 4B and Phase 4C checklists for Scan and Weather. Prediction records should show their pending states.
4. From Home, visit Crops and then Scan. Press Android Back to return to Crops and then Home.

Language preferences use AsyncStorage with English as the default and fallback. Telugu and Hindi are draft interface translations awaiting fluent-speaker review, including the new connection and retry copy, the distinction between network and server errors, and existing agricultural terms. Assistant responses are outside this translation scope.

## Checks

```powershell
npx.cmd expo install --check
npx.cmd expo-doctor
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npx.cmd expo export --platform android
```

The mobile tests mock `fetch` with Node's built-in test runner and do not contact provider APIs. `src/api/health.ts` defines `HealthResponse`, and `src/api/crop-recommendation.ts` defines the crop request and response contracts. `src/api/client.ts` provides typed decoding for GET, JSON POST and FormData POST, a 10-second default timeout and cancellation. It preserves HTTP status and `Retry-After` while discarding backend error text. The Profile health check uses five seconds and the crop request uses the default ten seconds. Both repeat on user action. The full set of 14 server routes is described in the [backend API reference](../documentation/BACKEND_API_DOCUMENTATION.md).

## npm audit notes

The Phase 3A and Phase 3B lockfiles both report three moderate findings. npm counts the two upstream `minimatch` advisories under the affected package and also flags the two packages that depend on it.

| Affected package | Potential impact |
| --- | --- |
| `minimatch@10.2.6` | Glob matching can consume excessive CPU. Literal escaping can also produce incorrect matches in tools that use it to choose, exclude, or control access to files. [Availability advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249) · [Escaping advisory](https://github.com/advisories/GHSA-c859-jr93-m5j4) |
| `@expo/fingerprint@0.22.0` | Depends on the affected `minimatch` version for file matching. Potential effects include slow fingerprint generation and incorrect file selection if the affected behavior is reached. |
| `expo@58.1.5` | Inherits the finding through `@expo/fingerprint`. The dependency path is in Expo's fingerprint tooling. AgriSmart's mobile screens do not pass user input to either package's affected functions. |

The versions in this chain are retained for Phase 3B. Any remediation should be reviewed against the Expo SDK version and verified with the Android build and Expo Go.

## Project files

| Path | Responsibility |
| --- | --- |
| `package.json`, `package-lock.json` | Dependencies, local commands, Router entry point and exact npm resolutions |
| `app.json` | Expo display name, scheme and Router plugin |
| `tsconfig.json`, `eslint.config.js` | TypeScript and ESLint configuration |
| `.gitignore`, `.env.example` | Local and generated file exclusions, and the public API URL template |
| `src/app/_layout.tsx` | Localized bottom tabs, status bar and Android Back behavior |
| `src/app/index.tsx`, `crops.tsx`, `scan.tsx`, `assistant.tsx`, `profile.tsx` | Dashboard, crop services, disease scanner, assistant composer and settings |
| `src/components/screen.tsx`, `status-card.tsx`, `ui.tsx`, `icon.tsx` | Safe-area and keyboard-aware page shell, status messages, reusable controls and platform symbols |
| `src/constants/theme.ts`, `services.ts` | Design tokens and shared crop-service definitions |
| `src/i18n/en.ts`, `te.ts`, `hi.ts`, `language.tsx` | Typed interface dictionaries, English fallback and persisted language state |
| `src/config/api.ts` | Validates and normalizes the public FastAPI base URL |
| `src/api/client.ts`, `health.ts`, `error-message.ts` | Fetch transport, typed health check and safe error translation keys |
| `src/components/backend-connection.tsx` | Profile connection status and manual check action |
| `tests/api.test.mjs` | Mocked client and connection contract tests |
| `src/app/crop-recommendation.tsx`, `src/features/crop-recommendation/` | Input screen, form validation, request lifecycle and prediction presentation |
| `src/api/crop-recommendation.ts`, `src/i18n/crop-names.ts` | Crop endpoint contracts and localized crop display labels |
| `tests/crop-recommendation.test.mjs` | Form, transport, result contract, concurrency and localization tests |
| `src/app/scan.tsx`, `src/features/disease-detection/` | Capture and selection, validation, analysis state, and result display |
| `src/api/disease-detection.ts`, `src/i18n/disease-names.ts` | Disease upload contract and class display labels |
| `tests/disease-detection.test.mjs` | Image validation, multipart, timeout, cancellation, HTTP errors, and localization tests |
| `src/app/weather.tsx`, `src/features/weather/` | Location selection, shared weather and device cache state, forecasts, and advisory form |
| `src/api/weather.ts`, `tests/weather.test.mjs` | Weather endpoint contracts, validation, and mocked regression tests |
| `src/app/assistant.tsx`, `src/features/assistant/`, `src/api/assistant.ts`, `tests/assistant.test.mjs` | Assistant conversation, clipboard, request contract, and deterministic tests |
| `assets/images/rice-terraces.jpg` | Bundled welcome image |
| `LICENSE`, `README.md` | Expo template license and mobile setup guide |

Rice-terrace photograph by Hariyono Suwardi, released under CC0. [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Framed_by_a_view_of_terraced_rice_fields,.jpg)
