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

Profile checks `GET /health` when its connection card mounts. Use **Check connection again** or **Retry connection** to refresh the result. A healthy response can report `disease_model: "not_loaded"` because that model loads on its first scan. If the crop model is unavailable, the card still shows that FastAPI is reachable. Weather, camera access, uploads, predictions and assistant replies are planned for later integration.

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

## Android smoke test

1. Open Home, Crops, Scan, Assistant and Profile. Use Crop Recommendation, Fertilizer Advisory, Historical Crop Yield and the records shortcuts from Home. The related service or record is highlighted on its destination tab.
2. Use the language button in the Home header or Radio choices in Profile to switch among English, Telugu and Hindi. Read the tab labels, headings, buttons and statuses in each language. Fully close the project and reopen it to check that the last language is restored. Repeat the check with a larger Android system font.
3. On Assistant, pick a suggested question, edit the draft and hide the keyboard with Android Back. Sending is disabled. On Scan, capture and upload are disabled and the analysis displays an unavailable state. Weather and prediction records should also show their pending states.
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

The mobile tests mock `fetch` with Node's built-in test runner and do not contact provider APIs. The active mobile contract is `HealthResponse` in `src/api/health.ts`. `src/api/client.ts` provides typed decoding for GET, JSON POST and FormData POST, a 10-second default timeout that endpoints can override, and cancellation. It preserves HTTP status and `Retry-After` while discarding backend error text. The Profile health check uses five seconds and retries on user action only. The full set of 14 server routes is described in the [backend API reference](../documentation/BACKEND_API_DOCUMENTATION.md).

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
| `assets/images/rice-terraces.jpg` | Bundled welcome image |
| `LICENSE`, `README.md` | Expo template license and mobile setup guide |

Rice-terrace photograph by Hariyono Suwardi, released under CC0. [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Framed_by_a_view_of_terraced_rice_fields,.jpg)
