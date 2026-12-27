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

Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_BASE_URL` when connecting FastAPI in Phase 3C. Use the laptop's LAN address and backend port on a physical phone. Restart Metro after changing the variable. Profile validates the setting locally. Live API calls, weather, camera access, uploads, predictions and assistant replies await later integration. Expo public variables are bundled into the app. Keep credentials in the backend environment.

## Android smoke test

1. Open Home, Crops, Scan, Assistant and Profile. Use Crop Recommendation, Fertilizer Advisory, Historical Crop Yield and the records shortcuts from Home. The related service or record is highlighted on its destination tab.
2. Use the language button in the Home header or Radio choices in Profile to switch among English, Telugu and Hindi. Read the tab labels, headings, buttons and statuses in each language. Fully close the project and reopen it to check that the last language is restored. Repeat the check with a larger Android system font.
3. On Assistant, pick a suggested question, edit the draft and hide the keyboard with Android Back. Sending is disabled. On Scan, capture and upload are disabled and the analysis displays an unavailable state. Weather and prediction records should also show their pending states.
4. From Home, visit Crops and then Scan. Press Android Back to return to Crops and then Home.

Language preferences use AsyncStorage with English as the default and fallback. Telugu and Hindi are draft interface translations awaiting fluent-speaker review, especially agricultural terms. Assistant responses are outside this translation scope.

## Checks

```powershell
npx.cmd expo install --check
npx.cmd expo-doctor
npm.cmd run typecheck
npm.cmd run lint
npx.cmd expo export --platform android
```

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
| `assets/images/rice-terraces.jpg` | Bundled welcome image |
| `LICENSE`, `README.md` | Expo template license and mobile setup guide |

Rice-terrace photograph by Hariyono Suwardi, released under CC0. [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Framed_by_a_view_of_terraced_rice_fields,.jpg)
