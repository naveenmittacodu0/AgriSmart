# AgriSmart mobile

The Android foundation uses React Native, TypeScript and Expo Router with Expo SDK 58. Use Node.js 22.16.0 or a compatible newer LTS runtime. Windows PowerShell can select the repository's existing portable Node for the current shell.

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

Connect the phone and laptop to the same local network. In Expo Go on Android, tap **Scan QR code** and scan the code from Metro. The screen shows the AgriSmart title, a rice-terrace photograph and the backend setup card. Keep Metro running while you test. For an SDK mismatch, select the SDK 58 Android build on the [Expo Go download page](https://expo.dev/go).

## API settings

Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_BASE_URL` when connecting FastAPI. Use the laptop's LAN address and backend port when testing from a physical phone. Restart Metro after changing the variable. The welcome screen reads the configuration without making a network request. Expo public variables are bundled into the app. Keep credentials in the backend environment.

## Checks

```powershell
npx.cmd expo install --check
npx.cmd expo-doctor
npm.cmd run typecheck
npm.cmd run lint
npx.cmd expo export --platform android
```

## Project files

| Path | Responsibility |
| --- | --- |
| `package.json`, `package-lock.json` | Dependencies, local commands, Router entry point and exact npm resolutions |
| `app.json` | Expo display name, scheme and Router plugin |
| `tsconfig.json`, `eslint.config.js` | TypeScript and ESLint configuration |
| `.gitignore`, `.env.example` | Local and generated file exclusions, and the public API URL template |
| `src/app/_layout.tsx` | Root stack and status bar |
| `src/app/index.tsx` | Welcome route |
| `src/components/screen.tsx`, `src/components/status-card.tsx` | Reusable safe-area page shell and status card |
| `src/constants/theme.ts` | Shared colors, spacing and corner radii |
| `src/config/api.ts` | Validates and normalizes the public FastAPI base URL |
| `assets/images/rice-terraces.jpg` | Bundled welcome image |
| `LICENSE`, `README.md` | Expo template license and mobile setup guide |

Rice-terrace photograph by Hariyono Suwardi, released under CC0. [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Framed_by_a_view_of_terraced_rice_fields,.jpg)
