# Platform notes (input for the docs agent)

Raw notes from the Platform workstream. Turn these into proper DevOps/release docs.

## Identifiers

- App ID / bundle identifier: `org.mailtrace.app` (Tauri and Capacitor).
- Product name: MailTrace. Version source of truth: `package.json`.

## Workflows (`.github/workflows/`)

| File | Triggers | What it does | Artifacts |
|---|---|---|---|
| `verify.yml` | `workflow_call` only | npm ci, lint, typecheck, unit tests, `version:check`; on `v*` tags checks tag == `v<package.json version>` | — |
| `ci.yml` | push to `main`, pull_request, manual | lint, typecheck, test, `version:check`, `npm audit --omit=dev --audit-level=high`, build; Playwright (chromium) e2e | `mailtrace-web-dist` (7 days), `playwright-report` |
| `deploy-pages.yml` | push to `main`, manual | verify → build → deploy to GitHub Pages | Pages artifact |
| `build-windows.yml` | tags `v*`, push/PR to `main` touching app paths, manual | verify → tauri-action (windows-2025) MSI + NSIS | `mailtrace-windows-x64-installers` |
| `build-macos.yml` | same | verify → tauri-action (macos-15), matrix `aarch64-apple-darwin`, `x86_64-apple-darwin`, DMG | `mailtrace-macos-aarch64-dmg`, `mailtrace-macos-x86_64-dmg` |
| `build-linux.yml` | same | verify → tauri-action (ubuntu-22.04) deb, rpm, AppImage | `mailtrace-linux-x64-packages` |
| `build-android.yml` | same | verify → gradle wrapper validation, JDK 21, Android SDK, web build, `cap sync android`, `assembleDebug`; signed `assembleRelease` only if keystore secrets exist | `mailtrace-android-debug-apk`, `mailtrace-android-release-apk` (signed only) |

- All third-party actions are pinned to full commit SHAs with version comments. Dependabot (`.github/dependabot.yml`) updates npm, github-actions, cargo (`/src-tauri`) and gradle (`/android`) weekly.
- Each job has least-privilege `permissions`, `timeout-minutes`, and concurrency groups.
- Only the release jobs on `v*` tags get `contents: write`. They run `.github/scripts/attach-to-draft-release.sh`, which creates or reuses a **draft** release and attaches files. Nothing is published automatically. It refuses to modify an already published release.
- Ordinary pushes/PRs never create releases.

## Repository settings required

- Settings → Pages → Source: **GitHub Actions** (uses environment `github-pages`).
- Settings → Actions → General → Workflow permissions: jobs declare their own permissions; the release jobs need `contents: write` to be allowed.
- After the first commit, ensure `android/gradlew` is executable in git: `git update-index --chmod=+x android/gradlew` (workflows also run `chmod +x`).

## Secrets (all optional)

Without signing secrets, builds are **unsigned** (macOS ad-hoc signed). Unsigned builds trigger SmartScreen/Gatekeeper warnings and are not equivalent to signed/notarised builds.

| Secret | Used by | Purpose |
|---|---|---|
| `WINDOWS_CERTIFICATE` | build-windows | Base64 `.pfx` code-signing certificate |
| `WINDOWS_CERTIFICATE_PASSWORD` | build-windows | Password of the `.pfx` |
| `APPLE_CERTIFICATE` | build-macos | Base64 `.p12` Developer ID Application certificate |
| `APPLE_CERTIFICATE_PASSWORD` | build-macos | `.p12` password |
| `APPLE_SIGNING_IDENTITY` | build-macos | e.g. `Developer ID Application: Name (TEAMID)` |
| `APPLE_ID` | build-macos | Apple ID for notarisation |
| `APPLE_PASSWORD` | build-macos | App-specific password for notarisation |
| `APPLE_TEAM_ID` | build-macos | Team ID |
| `ANDROID_KEYSTORE_BASE64` | build-android | Base64 of release keystore (`.jks`) |
| `ANDROID_KEYSTORE_PASSWORD` | build-android | Keystore password |
| `ANDROID_KEY_ALIAS` | build-android | Key alias |
| `ANDROID_KEY_PASSWORD` | build-android | Key password |

- If `APPLE_CERTIFICATE` is set, all six Apple secrets are required (the job fails otherwise). Same for the four Android secrets when `ANDROID_KEYSTORE_BASE64` is set.
- `TAURI_SIGNING_PRIVATE_KEY` is **not** used: no updater is configured (intentional, offline-first app).
- Secrets are never echoed. The Android keystore is decoded to `$RUNNER_TEMP` and deleted at job end.

### Creating an Android keystore

```sh
keytool -genkeypair -v -keystore mailtrace-release.jks -alias mailtrace -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 mailtrace-release.jks > keystore.b64
# PowerShell: [Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\mailtrace-release.jks"))
```

Never commit the keystore (`android/.gitignore` excludes `*.jks`, `*.keystore`, `*.p12`, `*.pem`, `keystore.properties`).

Local signed build: set `MAILTRACE_KEYSTORE_PATH`, `MAILTRACE_KEYSTORE_PASSWORD`, `MAILTRACE_KEY_ALIAS`, `MAILTRACE_KEY_PASSWORD`, then `cd android; ./gradlew assembleRelease`. Optional overrides: `MAILTRACE_VERSION_NAME`, `MAILTRACE_VERSION_CODE` (defaults in `android/app/build.gradle` are kept in sync by `version:sync`).

## Release process

1. Bump `version` in `package.json`.
2. `npm run version:sync` (updates `src-tauri/Cargo.toml` and Android `versionName`/`versionCode`; versionCode = major×10000 + minor×100 + patch). `npm run version:check` verifies (also run in CI).
3. Commit, tag `vX.Y.Z` (must equal the package.json version), push the tag.
4. The four build workflows attach artifacts to a single draft release. Review, then publish manually.

## Local commands

On this dev machine the global npm/npx shims are broken; use `& 'C:\Program Files\nodejs\npm.cmd' run <script>`.

- `npm run dev` / `npm run build`: web app.
- `npm run tauri dev` / `npm run tauri build`: desktop (needs Rust stable + OS prerequisites).
- `npm run build`, `npm run cap:sync`, then `cd android; ./gradlew assembleDebug`: Android (needs JDK 21 + Android SDK; compileSdk/targetSdk 37, minSdk 26).
- `npm run icons`: regenerates all desktop and Android icons from code (`scripts/generate-icons.mjs`, about one minute).
- `npm run version:sync` / `npm run version:check`.

Linux runtime deps of the desktop app: WebKitGTK 4.1, appindicator, librsvg2. The deb/rpm declare them; AppImage bundles most.

## Security / platform behaviour

- Desktop CSP: `default-src 'self'`; `connect-src` allows only `'self'`, IPC, `https://cloudflare-dns.com`, `https://dns.google`. **Custom DoH endpoints are blocked on desktop** unless added to the CSP (see `src-tauri/README.md`).
- Tauri: only `core:default` permission, no plugins, no backend commands. `dragDropEnabled: false` so HTML5 drag & drop of email files works.
- Android: only the `INTERNET` permission (needed for optional online DoH verification). `allowBackup="false"`, cloud backup/device transfer excluded, cleartext traffic disabled, `androidScheme: 'https'`, mixed content disabled. File import uses `<input type="file">`, handled by Capacitor's `BridgeWebChromeClient` (system file picker).

## Executed locally vs. not

Executed:
- `capacitor add android` (Capacitor CLI 9.2): generated `android/`.
- `scripts/generate-icons.mjs` and `tauri icon`: generated all icons.
- `scripts/sync-version.mjs`: tested in write and `--check` modes, including drift detection.
- actionlint 1.7.12 with shellcheck 0.12.0 on all workflows: no findings. shellcheck on `attach-to-draft-release.sh`: clean. oxlint on `scripts/` and `capacitor.config.ts`: clean.

Not executed (tools unavailable): `cargo`/`tauri build`, Gradle builds, any GitHub workflow run. These are untested until CI runs. No `Cargo.lock` exists yet; commit it after the first build.

## Known limitations

- `ci.yml` runs `npm audit --audit-level=high`; new advisories in production deps fail CI on purpose.
- Draft-release de-duplication between parallel build workflows is best-effort.
- macOS builds are separate arm64 and x64 DMGs (no universal binary).
