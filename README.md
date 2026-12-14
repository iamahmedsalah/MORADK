# MORADK

See the [backend sprint tracker](docs/backend-sprints.md) for delivered work, verification status, and upcoming milestones.

Arabic-first wholesale marketplace for Egyptian businesses. The first release increment covers supplier-confirmed catalog offers, single-supplier checkout in EGP, cash-on-delivery orders, supplier fulfillment, and admin review.

## Windows PowerShell setup

Install Node.js 24.15 or later on the 24.x release line. From the MORADK root, run `pnpm --version` and check that it matches `packageManager` in `package.json`. If PowerShell blocks an npm-generated `pnpm.ps1` script, use `pnpm.cmd`. The workspace also provides `.\pnpmw.cmd` as a Corepack fallback for broken or missing pnpm installations. [pnpm installation](https://pnpm.io/installation) · [Corepack setup](https://github.com/nodejs/corepack#how-to-install)

To use `pnpm.cmd` directly for multiple commands in one terminal, set up the temporary shim on PATH.

```powershell
$pnpmBin = Join-Path $env:TEMP 'moradk-pnpm-shim'
New-Item -ItemType Directory -Force -Path $pnpmBin | Out-Null
corepack.cmd enable --install-directory $pnpmBin pnpm
$env:Path = "$pnpmBin;$env:Path"
pnpm.cmd --version
```

Install the workspace packages on Windows before running the API, portal dev server, or mobile preview locally. The workspace installs Expo under `apps/mobile`.

```powershell
pnpm install --frozen-lockfile
```

## Run locally with Docker

Use Docker Compose from this directory. The PostgreSQL migration runs before the API and worker start. Seeding creates fictional demo accounts and products.

```powershell
docker compose up -d --build
docker compose run --rm migrate pnpm run seed
docker compose ps
```

- Portal at [localhost:8080](http://127.0.0.1:8080)
- API health at [localhost:8080/api/v1/health](http://127.0.0.1:8080/api/v1/health)
- Swagger UI at [localhost:8080/api/v1/docs](http://127.0.0.1:8080/api/v1/docs)
- API contract at [localhost:8080/api/v1/openapi.json](http://127.0.0.1:8080/api/v1/openapi.json)

The compose port is bound to loopback. The Docker setup and the accounts below are for local evaluation.

## Run with an existing PostgreSQL instance

Complete the [Windows PowerShell setup](#windows-powershell-setup). Create a PostgreSQL 17 database and an owner role for local development. Copy the example environment file if needed, then edit `DATABASE_URL` in `.env` to match your database.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

After saving `.env`, build and initialize the local database.

```powershell
pnpm.cmd run build:api
pnpm.cmd run migrate
pnpm.cmd run seed
```

From the root, run `pnpm dev` to validate configuration and start the API, worker and portal together. On backend source saves, the development watcher rebuilds the API and regenerates OpenAPI and the TypeScript client. It runs lint, format and type checks and tests the generated build after source edits. Rapid saves are grouped, and a failed check is reported in the same terminal. `pnpm dev:phone` starts the same watcher.

Use `pnpm check:watch` in a separate terminal if you run services individually. The API listens at `http://127.0.0.1:4000/api/v1` and the portal at `http://127.0.0.1:3000`. With `APP_ENV=local`, open [Swagger UI](http://127.0.0.1:4000/api/v1/docs). A portal targeting a different API can set the server-side `API_INTERNAL_URL` before starting Next.js.

The root `.env` defines the development database for `pnpm dev`. Use `pnpm dev:check` to see whether its configured URL uses a loopback or network host. A shared development database, a deployed Live Test environment and disposable integration databases can be set up using the [database environment guide](docs/operations.md#development-and-live-test-databases).

## Demo accounts

Each account uses the local password `MoradkLocal!2026`. Sign in with both the email and the organization slug.

| Role | Email | Organization |
| --- | --- | --- |
| Buyer in Dokki | `buyer@moradk.test` | `dokki-market` |
| Buyer in Giza | `buyer2@moradk.test` | `giza-market` |
| Nile supplier | `supplier@moradk.test` | `nile-wholesale` |
| Delta supplier | `supplier2@moradk.test` | `delta-wholesale` |
| Admin | `admin@moradk.test` | `moradk-admin` |
| Buyer awaiting approval | `pending@moradk.test` | `pending-market` |

Try two cartons of **زيت عباد الشمس** from **النيل للجملة** with the Dokki buyer’s seeded address. The first tier lists at EGP 1,140 per carton. The checkout shows EGP 2,000 merchandise before tax, EGP 280 included tax, EGP 45 delivery, and EGP 2,325 payable. In the supplier portal, accept the order and progress it through delivery. The buyer’s order history shows the new state and an unpaid COD balance. The admin portal can review the pending business and inspect worker activity.

Seeded availability expires in seven days. The supplier can refresh it by saving the offer's availability in the portal. Re-running the seed preserves existing offer updates, accounts, and decisions.

For one-tap mobile sign-in, set `EXPO_PUBLIC_DEMO_ACCOUNTS=true` in `apps/mobile/.env` or in the PowerShell terminal before running `pnpm mobile:preview`. The sign-in screen then offers the Dokki, Giza and pending buyers and the Nile supplier when Metro targets a local API. Seed the local database first. Platform administration is available from the portal.

Set `EXPO_PUBLIC_UI_PREVIEW=true` in the same mobile environment to open **Screen preview** from Welcome or Account. The preview uses sample data and works with the API off. [Soft Glass screen coverage and checks](docs/design/mobile-screen-coverage.md)

## Buyer app preview

### Android emulator on Windows

1. Install Android Studio with **Android Virtual Device** selected. On first launch, choose the **Standard** setup. [Android Studio download](https://developer.android.com/studio)
2. Open **More Actions → SDK Manager**. In **SDK Tools**, install **Android SDK Platform-Tools** and **Android Emulator**. If you plan to compile a local native build, also install **Android SDK Platform 37** from **SDK Platforms** and **Android SDK Build-Tools** from **SDK Tools**. [Expo SDK 58 build requirements](https://docs.expo.dev/versions/v58.0.0/#support-for-android-and-ios-versions)
3. Open **Edit environment variables for your account** in Windows. Set the user variable `ANDROID_HOME` to the **Android SDK Location** shown in SDK Manager. The default is `%LOCALAPPDATA%\Android\Sdk`. Add `%ANDROID_HOME%\platform-tools` and `%ANDROID_HOME%\emulator` to your user `Path`, then reopen VS Code or PowerShell. [Expo Android Studio setup](https://docs.expo.dev/workflow/android-studio-emulator/)
4. In Android Studio, open **More Actions → Virtual Device Manager**, create a Pixel device with a Google Play system image, and start it. In PowerShell, run `adb devices` and check that the emulator shows up as `device`. [Android virtual device setup](https://developer.android.com/studio/run/managing-avds)

Complete the [Windows PowerShell setup](#windows-powershell-setup) and run the backend using either the [host PostgreSQL setup](#run-with-an-existing-postgresql-instance) or [Docker Compose](#run-locally-with-docker). In another PowerShell terminal at the workspace root, start the quick UI preview.

```powershell
Invoke-RestMethod http://127.0.0.1:4000/api/v1/health
$env:EXPO_PUBLIC_API_URL = 'http://10.0.2.2:4000/api/v1'
pnpm run mobile:android
```

The command starts Metro and opens the app in Expo Go on the Android emulator. Use `pnpm run mobile:android --port 8082` if another Metro server is already using `8081`. With Docker Compose, use port `8080` in the two API URLs. The emulator's `10.0.2.2` address points to Windows loopback. Sign in with the Dokki buyer in the table above. Set the API URL again in a new terminal or save it in `apps/mobile/.env`. [Android emulator networking](https://developer.android.com/studio/run/emulator-networking-address)

For a native development build, use JDK 17 and set `JAVA_HOME`. In Android Studio, enable **Show Package Details** in **SDK Tools** and select Build-Tools **37.0.0** and NDK (Side by side) **27.1.12297006**, the versions in the workspace's React Native Gradle catalog. Choose an SDK location without spaces for Windows native builds. Install a particular CMake version if Gradle requests it. Keep the same API URL and run `pnpm --filter @moradk/mobile run android` to build, install, and start Metro. For subsequent sessions, run `pnpm mobile --android`. Rebuild after Expo SDK, native module, or config plugin changes. Append `--device` to the Android build command to target a USB-connected, authorized phone. [Expo local builds](https://docs.expo.dev/guides/local-app-development/) · [Android SDK Tools](https://developer.android.com/studio/projects/install-ndk)

### Physical phone on Wi-Fi

Connect the computer and phone to the same private Wi-Fi. Set `APP_ENV=local` and use the local database in the root `.env`. Stop any older development sessions, then run this from the workspace root.

```powershell
pnpm dev:phone
```

The command starts the API, worker, and portal and waits for the API to respond on the LAN before launching the Expo Go QR code. Scan it to open the app. The demo sign-in buttons are enabled by default for this command. Open Sign in and select a test account, or choose Use another account for the regular form. Signing out returns to the test account picker during local demo development. It reuses your running PostgreSQL instance and can start the workspace-managed Windows instance when configured. For an independently installed PostgreSQL instance, start its service first. Initialize and seed a fresh database using the local PostgreSQL setup above.

Use `Ctrl+C` to stop Expo and the backend. For separate backend and mobile terminals, start the backend with the following command.

```powershell
pnpm dev:lan
```

In a second terminal, check reachability and start Expo Go. The app uses Metro's private IPv4 address for the API by default. An explicit `EXPO_PUBLIC_API_URL` in the shell or mobile environment takes precedence. If Windows Firewall prompts you, allow access on the private network.

On a physical iPhone, sign in to Expo Go and run `pnpm --filter @moradk/mobile exec expo login` from the workspace root to sign in to the same Expo account in the CLI. [Expo Go sign-in on iPhone](https://docs.expo.dev/troubleshooting/expo-go-sign-in-required/)

```powershell
pnpm dev:probe --lan
$env:EXPO_PUBLIC_DEMO_ACCOUNTS = 'true'
pnpm mobile:preview
```

Scan the QR code in Expo Go. For an end-to-end connection check, open `http://<windows-wifi-ip>:4000/api/v1/health` on the phone, using the IPv4 shown by `ipconfig` and the configured API port. A passing probe on Windows confirms the host listener. The phone's browser checks the Wi-Fi path and firewall.

Choose **العربية** or **English** on the sign-in screen or in **My account** to preview both directions. For the launcher icon and native direction, test a newly installed development build. [Mobile design guide](docs/design/moradk-mobile.md)

### iOS simulator on macOS

1. On a Mac, install Xcode from the Mac App Store and open it once to finish setup. For native builds, Expo SDK 58 requires Xcode 26.4 or later. [Apple Xcode downloads and macOS requirements](https://developer.apple.com/xcode/system-requirements)
2. In Xcode, select the installed Xcode version under **Settings → Locations → Command Line Tools**. Download an iOS simulator runtime under **Settings → Components**. [Expo iOS Simulator setup](https://docs.expo.dev/workflow/ios-simulator/)
3. After installing workspace dependencies, run `xcrun simctl list devices available` to check that an iPhone simulator is available. From the workspace root, run `pnpm run mobile:ios` to start Metro and open the app in Expo Go. Use `http://127.0.0.1:4000/api/v1` for the host-run API or port `8080` for Docker Compose.

For native features, run `pnpm --filter @moradk/mobile run ios` once to install a development build. For subsequent sessions, run `pnpm run mobile --ios`. From Windows, use a signed Expo cloud development build on a real iPhone to verify native features such as Face ID. Release builds require an HTTPS API URL. [Expo cloud builds for iPhone](https://docs.expo.dev/tutorial/eas/ios-development-build-for-devices/)

## Checks

Run `pnpm check` for type-aware lint, formatting, workspace type checks, and the API's local tests. Run `pnpm format` to apply Oxfmt to handwritten application files.

```powershell
pnpm check
pnpm run generate:api
pnpm run build:portal
pnpm --filter @moradk/mobile exec expo install --check
pnpm --dir apps/mobile dlx expo-doctor@1.21.9
pnpm audit
docker compose config --quiet
```

Create a fresh, disposable PostgreSQL database named `moradk_test` or `moradk_test_*` with the suffix restricted to letters, digits, and underscores. The integration suite applies migrations and fixture data itself. Set `TEST_DATABASE_URL` to that database and run `pnpm run test:integration`. Use a fresh database for each run.

Phase A was exercised against PostgreSQL 17.12 on Windows. The Chrome smoke test used a desktop and a 390 px viewport for the portal. Expo exported bundles for both platforms. Native Android and iOS device testing and Docker service startup remain unverified.

See the [backend sprint and phase checklist](docs/backend-sprints.md), [API examples](docs/api.md), the [architecture decision](docs/adr/0001-first-purchase.md), and the [operations notes](docs/operations.md).

### Mobile authentication in development

After updating the workspace, run `pnpm.cmd run build:api` and `pnpm.cmd run migrate` before restarting the API. New password hashes use Argon2id. During an incremental production rollout, set `ARGON2ID_PASSWORD_WRITES=false` until every instance can verify both Argon2id and existing scrypt hashes. Enable writes after that deployment. Keep the dual verifier available if you roll back writes.

For Google, set the API's `GOOGLE_CLIENT_ID` and the buyer app's `EXPO_PUBLIC_GOOGLE_CLIENT_ID` to the same Google web OAuth client ID. Register the Android package and the actual debug or release certificate fingerprint. On iOS, set the separate `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` in the mobile environment before building. Expo's native configuration derives the Google redirect scheme from this ID. Build a fresh development client. The account registration switch `GOOGLE_REGISTRATION_ENABLED` defaults to off. Keep it off outside development until account recovery and deletion are ready. iOS Google sign-in is limited to development builds until a compliant store sign-in option ships.

Account recovery and deletion use the API and worker together. Configure `ACCOUNT_ACTION_SECRET`, `ACCOUNT_EMAIL_FROM`, and `RESEND_API_KEY` before trying delivery. The local portal exposes `/password-recovery` and `/account-deletion`. See the [account operations runbook](docs/operations.md#account-recovery-and-deletion) for staging checks and configuration.

On a Face ID or Touch ID-enabled iPhone, sign in and open **Account → Sign-in and security** to enable biometric unlock. Restart the app to exercise the locked-session screen, then test cancellation and interactive sign-in. Use a signed native development build to test Google callbacks or biometric session storage. [Expo Google authentication](https://docs.expo.dev/guides/google-authentication/) · [Expo LocalAuthentication](https://docs.expo.dev/versions/v58.0.0/sdk/local-authentication/)

Use the [buyer entry and device guide](docs/operations.md#buyer-entry-and-registration) to test the swipeable introduction, email signup and Google on both devices. See the [mobile sign-in plan](docs/mobile-sign-in-plan.md) for provider and release checks.

Use the [Sprint 5 verification runbook](docs/operations.md#sprint-5-verification) to test recovery, deletion, Google sign-in, iPhone biometrics and pilot release requirements.

### Local code navigation

The generated `graphify-out/` index and Graphify's locally installed `.agents/skills/graphify/` are ignored by Git. Run `graphify install --project --platform agents` once from the workspace root to install the local skill, then generate the index and refresh it after source changes. The SQL parser is available through the `graphifyy[sql]` extra.

```powershell
$env:GRAPHIFY_BACKEND = 'none'
graphify extract . --code-only
graphify query 'Identity login and password verification'
pnpm graphify:update
```

Keep `pnpm graphify:watch` running in a separate terminal to refresh the code index after saves. Watch mode requires `watchdog` in the same Python environment as Graphify. Run `pnpm graphify:update` to refresh code on demand, including after edits made while the watcher was stopped. The watcher flags Markdown and image edits for a separate semantic refresh.

## Dependency compatibility

- Expo SDK 58 selects React 19.3.0. The portal uses the same React and React DOM pair so the workspaces resolve a single React runtime.
- The buyer app uses stack navigation. The workspace declares Expo Router's Drawer gesture and animation peers as optional, so its dependency tree matches the features the app uses.
- The API, mobile app, and portal use TypeScript 6.0.3. The API client declares TypeScript 5.9.3 for its OpenAPI generator. Node types track the project's Node 24 runtime.
- The lockfile overrides `minimatch` for `@expo/fingerprint@0.22.0` to address its audit advisory. Recheck the override when Expo updates that dependency. [minimatch advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249)
