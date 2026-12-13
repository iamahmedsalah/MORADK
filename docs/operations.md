# Local operations and deployment gates

The local deployment runs Caddy, Next.js, NestJS, a separate outbox worker, and PostgreSQL. Caddy forwards `/api/v1/*` to the API and all other routes to the portal. PostgreSQL is private to the Compose network. NestJS and the worker each cap their pool at ten connections and set statement and idle-in-transaction limits.

```powershell
docker compose ps
docker compose logs api worker postgres
docker compose run --rm migrate
```

Run versioned migrations using the same image as the application before updating the API and worker. Migration filenames and checksums are recorded in PostgreSQL. Choose a forward migration or a coordinated restore for recovery. A database-backed health endpoint checks connectivity. Worker logs include event IDs for failed internal deliveries. Administrators use the portal's job list to inspect pending, completed, and failed work, and to retry dead jobs while retaining prior attempts.

For a shared staging or production installation, provision dedicated migration and runtime roles, TLS, externally managed secrets, and stronger administrator authentication. Keep PostgreSQL and application ports private behind the proxy. Keep staging data and credentials separate. A single VPS remains a single point of failure. Monitor database disk growth, available connections, oldest pending jobs, job failures, and API errors. Configure restart policies, disk and memory budgets, and off-host alerting.

## Inspect pilot orders and queue health

With a platform administrator session, call `GET /api/v1/admin/operations/summary?hours=24`. The order counts group orders created during that window by current state. The outbox fields show the entire current notification queue. Compare `oldestReadyAt` with `observedAt` to measure how long the oldest ready job has been due. Check `expiredLeases` for work past its lease and `dead` for exhausted jobs. Use `GET /api/v1/admin/jobs?status=dead` to inspect a failed job and `GET /api/v1/admin/account-email` to check the separate account email queue.

Use `GET /api/v1/admin/audit-events?action=outbox.retried` to review who retried a job. Add `subjectId` for a particular job, product or business. Match an API error with its `X-Request-Id` in the service logs. Review queue thresholds, operator access and alert routing during the Live Test rehearsal.

## Development and Live Test databases

| Environment | Connection | Use |
| --- | --- | --- |
| Development | Root `.env` with `DATABASE_URL` and `APP_ENV=local` | The API and worker started by `pnpm dev` use the same development database. It may be on Windows or a shared PostgreSQL server. |
| Live Test | Deployed API and worker with their own `DATABASE_URL` and `APP_ENV=staging` | Team members test against an HTTPS API with synthetic data and designated accounts. The mobile app uses its public HTTPS API URL. |
| Automated integration | `TEST_DATABASE_URL` pointing to a fresh `moradk_test_*` database | Tests apply migrations and load their own fixtures. Create a fresh database for each run. |

To move development to hosted PostgreSQL, provision a development database and credentials, then save the provider's connection URL with certificate-verifying TLS in the root `.env`. Use a direct database connection for migrations with the appropriate migration role. After confirming the target, use the commands below, then check `/api/v1/health` on the configured API port. The banner classifies the host in the URL. The health endpoint verifies database connectivity.

```powershell
pnpm dev:check
pnpm run build:api
pnpm migrate
pnpm dev
```

`pnpm seed` and the `pnpm dev:phone` shortcut are intended for local fixtures. For a shared development database and a phone on private Wi-Fi, run `pnpm dev:lan` and `pnpm mobile:preview` in separate terminals. Sign in with a development test account provisioned for that database. [PostgreSQL client TLS](https://node-postgres.com/features/ssl)

For Live Test, provision a separate database and roles. They can be on the same PostgreSQL server with separate access grants. Supply the staging connection and service secrets in the deployment environment. Apply migrations with the staging migration identity, deploy the API and worker, and set the mobile test build's `EXPO_PUBLIC_API_URL` to the staging HTTPS origin plus `/api/v1`. Use designated tester accounts and run the [pilot smoke test](#pilot-release-smoke-test).

## Pilot coverage and manual business verification

Use Dokki and Giza for local pilot acceptance. The seed also includes Nasr City to exercise zone eligibility. Confirm the live pilot zones with participating suppliers before onboarding real buyers. Configure each supplier's actual zones, delivery charges, delivery days, and sales minimum through `/api/v1/supplier/delivery-settings`. Buyers select a configured zone for each address.

1. An operator opens the pending queue at `GET /api/v1/admin/businesses?approval=pending` with a platform admin session.
2. Verify the business identity, contact and dispatch or delivery area using the team's private process. For suppliers, confirm the coverage, delivery charges, minimum order value and fulfillment contact. Record who performed the verification in the team's restricted records.
3. Submit an approval or rejection with a short reason code or description to `POST /api/v1/admin/businesses/{id}/approval`. Keep document contents, identity numbers and personal contact data out of the reason. The API records the decision, reviewer and timestamp in approval and audit history.
4. After approval, the business updates its profile and adds a buyer delivery address or publishes its supplier delivery settings. Verify that a pilot buyer sees the expected offers and totals at a supported address.

Record the confirmed zone, coverage, supplier dispatch contact, verification reviewer and approval outcome in the restricted pilot register. Review documents in the team's private store with access limited to the assigned reviewers. Record the verification outcome in MORADK using the approval endpoint. Keep document links and attachments out of public app records, email codes and audit reasons. Before opening the live pilot, record the document-store owner, access policy, retention period and removal process.

## Account recovery and deletion

Use transactional email through Resend for account recovery and deletion codes. Keep order notifications in-app for the first pilot. Set `ACCOUNT_ACTION_SECRET` to a random 32-byte secret encoded as 64 hexadecimal characters and set `ACCOUNT_EMAIL_FROM` to the verified sender. Set `RESEND_API_KEY` in the API and worker environment. Use separate keys and sender configurations for staging and production. The API queues mail and the worker attempts delivery. For a live credentials rotation, allow existing codes to expire before replacing the shared account-code key. [Resend API](https://resend.com/docs/api-reference/emails/send-email)

Open `/password-recovery` or `/account-deletion` on the portal origin. In the buyer app, use **Forgot your password?** or **Account → Sign-in and security → Delete buyer account**. Recovery works for business accounts, including buyers who registered using Google. Privileged operators use their internal recovery process. Deletion through these forms applies to buyer accounts without supplier or platform admin memberships.

The deletion transaction removes the personal email, display name, password hash, Google link, active sessions and queued account codes. MORADK retains an anonymous actor ID and the business, membership and immutable order records. Support handles business closure, ownership changes and records requiring individual review. Agree the retention schedule, public disclosure and fallback for a lost mailbox before public signup. Record and protect deletion events across the backup recovery window so a restore can replay removals before reopening access.

Monitor `GET /api/v1/admin/account-email` with a platform admin session. It reports whether the email configuration is present and counts active queued, accepted and exhausted deliveries. Accepted means the provider accepted the request. Check actual delivery in Resend using a designated sandbox mailbox. The worker logs `account_mail.delivery_failed` with an action ID and avoids logging the code or recipient. An outstanding code remains valid for 15 minutes. After it expires, request another code.

## Try catalog discovery with synthetic data

Use a dedicated loopback PostgreSQL database named `moradk_catalog_demo`. The fixture command refuses every other database name and environment. Create the empty database and set `DATABASE_URL` for that PowerShell session to its connection URL. Run from the workspace root.

```powershell
$env:APP_ENV = 'local'
pnpm build:api
pnpm migrate
pnpm catalog:fixtures
pnpm dev:phone
```

Migration `009` uses PostgreSQL's `pg_trgm` extension. The fixture command adds 1,200 products, 2,500 variants and 5,000 offers to the usual demo accounts and products. Re-running it preserves fixture IDs and refreshes the fixture availability windows. Scan the QR on Android or iPhone, sign in as the Dokki buyer and start from Home or Departments. Compare strategies from a nonempty cart with a saved address. [Phone verification](api/MOBILE_CONTRACT.md#verify-voice-search-and-basket-strategies)

Use `pnpm recommendations:associations 2026-12-08` to run a read-only offline comparison of product pairs against popularity. Replace the date with the approved UTC split. It selects delivered baskets with 2–50 distinct canonical products and samples up to 25,000 per split. It waits for at least 100 training baskets from 20 organizations and 30 evaluation baskets from five organizations. Each known product in an evaluation basket is an anchor and the remaining items are targets. The report gives aggregate counts, coverage and hits at five. Production product recommendations still use catalog rules, delivery eligibility and buyer-scoped repeat purchases.

## Pilot release smoke test

Keep `GOOGLE_REGISTRATION_ENABLED=false` when preparing the pilot. Deploy the same built API and worker artifacts with additive migrations applied first. Set `APP_ENV=staging` for the staging API. Configure a staging origin and private PostgreSQL, verify HTTPS, run the worker, then run the smoke test from the workspace root. The optional `MORADK_SMOKE_ADMIN_TOKEN` environment variable adds an authenticated email queue check.

```powershell
node infra/pilot-smoke.mjs https://staging.example.com
```

Run the smoke from the source revision used to build the deployed API. It compares the full served OpenAPI document with the generated contract, checks that anonymous requests to protected discovery and voice endpoints receive `AUTH_REQUIRED`, and checks the account pages through the same origin. For a standalone local API, use `node infra/pilot-smoke.mjs http://127.0.0.1:4000 --local-swagger --api-only`.

Staging logs the generated `X-Request-Id`, route template, method, status and elapsed time. Search the API logs for the request ID printed by the smoke test. Monitor database connections, outbox lag, failed account mail, latency and 5xx responses during rollout. Use an authorized synthetic account for the staging purchase, recovery and deletion checks. Verify Android Google login and iOS Google login, Face ID and Touch ID on signed development builds before switching on public signup. The iOS release keeps Google sign-in behind the existing native development gate while the equivalent login requirement is open. Register the deployed `/account-deletion` URL in Play Console when submitting. [Apple account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app/) · [Apple login services](https://developer.apple.com/app-store/review/guidelines/#login-services) · [Google Play account deletion](https://support.google.com/googleplay/android-developer/answer/13327111)

### Run the pilot load check

Run this after the release smoke against an authorized Live Test origin or a local API with synthetic data. The command issues 20 GET requests per operation with up to five concurrent requests.

```powershell
pnpm pilot:load http://127.0.0.1:4000
```

For an authenticated catalog sample, set `MORADK_LOAD_BUYER_TOKEN` for the current shell to an access token from an approved synthetic buyer. The token is only sent to catalog search. The report contains success counts, error categories and client-observed p50 and p95 times per operation. A failed request makes the command exit with a nonzero status. Optional arguments after the origin set the request count per operation and concurrency.

Record the fixture size, build, sample count and latency budget with each rehearsal. The check covers health, sign-in capabilities and optionally catalog search. Run separate commerce and provider rehearsals for checkout, worker delivery and external services.

## PostgreSQL backup and restore

From a PostgreSQL client host, create a custom-format backup and copy the encrypted archive to off-host storage. Use a fresh database on an isolated target for the restore. Stop application writes while capturing the reference summary for a rehearsal, and keep workers and email configuration disabled on the restored target. Compare summaries before exercising the application. [PostgreSQL restore documentation](https://www.postgresql.org/docs/17/app-pgrestore.html)

```powershell
$archive = Join-Path $env:TEMP 'moradk-rehearsal.dump'
pg_dump --dbname=$env:MORADK_BACKUP_SOURCE --format=custom --file=$archive
psql --dbname=$env:MORADK_BACKUP_SOURCE -X -At -v ON_ERROR_STOP=1 -f infra/verify-restored.sql
pg_restore --exit-on-error --single-transaction --no-owner --no-privileges --dbname=$env:MORADK_RESTORE_TARGET $archive
psql --dbname=$env:MORADK_RESTORE_TARGET -X -At -v ON_ERROR_STOP=1 -f infra/verify-restored.sql
```

Record the archive timestamp, maximum loss window, restore duration and verification output. Reconcile order and deletion events newer than the backup before switching application traffic. Invalidate restored sessions and pending account actions before restoring public access. For an application rollback, restart the previous compatible artifact on the existing database and keep Google registration disabled while verifying account actions. Record the staging incident owner and recovery decision in the release log.

## Development validation and audit

Run `pnpm dev:check` from the workspace root before `pnpm dev`. Append `api`, `worker`, `portal` or `mobile` to check one target. Use `pnpm dev:check mobile --release` to validate release settings and `pnpm --filter @moradk/mobile run export --platform all` to export both bundles. Set the server configuration in the root environment and the public mobile settings in the mobile environment. A shell value takes priority over its file. A blank optional integration is disabled. Configuring any account-mail setting requires the full mail group, and enabling Google registration also requires the API Google client ID.

The startup banner lists configuration names and status without exposing their values. `pnpm dev` runs it automatically. Use `pnpm dev:check api --json` for structured output. Validation checks the configuration locally. Confirm Resend delivery and Google flows separately on their intended sandbox and devices.

On a physical phone use `pnpm dev:lan` for the backend and `pnpm mobile:preview` for Expo Go. Run `pnpm dev:probe --lan` to check API health and auth capabilities from Windows through loopback and private IPv4 interfaces. Status output omits addresses and settings. If Windows is ready and the phone cannot open the health URL, check that both devices are on the same Wi-Fi and that Windows permits the API port on the private profile.

The Metro terminal reports mobile request methods and route templates, response status and the request ID when present, plus connection errors before an HTTP response. The backend terminal reports requests that reach the API. Match both by request ID. For a mobile request with an unreachable API, open the phone health URL first. Request bodies, headers and URLs stay out of the mobile diagnostics.

Read configuration failures by setting name and issue code. Operational logs for the API and worker use event names, timestamps and levels. Use `X-Request-Id` to correlate an HTTP response with its route and status. Startup and migration failures describe the outcome without emitting connection strings or exception text. Use `docker compose config --quiet` to check Compose configuration when sharing terminal output. Its full rendered configuration can contain credentials.

Review business decisions in the existing PostgreSQL `audit_events` table through authorized database access. Events retain actor, organization, action, subject and timestamp. Detail fields are selected per action and committed with the change. Business and order decision notes are available in their respective records. A catalog merge retains its decision note in its audit row. Enter business rationale in notes and keep credentials in configuration.

For the buyer app, `pnpm mobile:preview` displays the Expo Go QR code. With the MORADK development build already installed, run `pnpm mobile --lan`. The launcher icon, iOS permission labels, and native direction require a newly built app. [Phone setup](../README.md#physical-phone-on-wi-fi) · [Design verification](design/moradk-mobile.md#verification)

## Check data for recommendations and ranking

From the workspace root, build the API and pass a UTC split date to the read-only command.

```powershell
pnpm build:api
pnpm run recommendations:readiness 2026-12-01
```

The report gives delivered-order, multi-product basket, and buyer organization counts before and from midnight UTC on that date. It assigns an order to a period using its first delivery event and counts each canonical product once per basket. The output contains aggregate counts. For the pilot, delivered COD orders indicate fulfillment and their payment state remains separate. Confirm training eligibility, representative basket coverage and enough observations in both time periods before training association rules or running a ranking experiment.

When both periods have data, `popularityBaseline` ranks the ten most frequent products using only baskets delivered before the split. Equal frequencies are ordered by product ID. The report counts held-out baskets with at least one hit and held-out basket items present in the ranking. An empty training or evaluation period returns `null`. This report runs offline and has no effect on buyer recommendations.

## Buyer entry and registration

Start the local API and worker after `pnpm build:api` and `pnpm migrate`. Set `EXPO_PUBLIC_API_URL` to a host the phone can reach. Run `pnpm mobile:preview` from the root and scan the QR in Expo Go to try the introduction, language selector and the sign-in screens. A signed-out first install shows three slides. Swipe right to advance in Arabic and left to advance in English. Choose **Explore the introduction** in **My account** to see them again.

Leave both registration flags off for local testing with seeded accounts. A configured Google client ID allows existing linked users to sign in even with Google registration off. Enable `EMAIL_REGISTRATION_ENABLED` for new buyer signup by email, and `GOOGLE_REGISTRATION_ENABLED` for new buyer signup through Google. Set only the flags for the flows you want to test. Both require `ACCOUNT_ACTION_SECRET`, `ACCOUNT_EMAIL_FROM` and `RESEND_API_KEY`. Keep `ARGON2ID_PASSWORD_WRITES=true` for email registration. Start the API and worker with the same configuration. `GET /api/v1/auth/capabilities` reports the enabled methods. Accounts created by either signup method start pending until a business reviewer approves them.

Create a Resend API key with **Sending access**. For an initial test set `ACCOUNT_EMAIL_FROM="MORADK <onboarding@resend.dev>"` and use the email address on your Resend account as the recipient. For other recipients, verify a domain and choose a sender on that domain. [Resend API keys](https://resend.com/docs/dashboard/api-keys/introduction) · [Resend test sender restrictions](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)

In PowerShell, generate a new account-code secret directly into the clipboard, paste it as `ACCOUNT_ACTION_SECRET` in the root `.env`, then clear the clipboard. Use the same secret for the API and worker in each environment.

```powershell
node -p "require('node:crypto').randomBytes(32).toString('hex')" | Set-Clipboard
```

For Google on Android and iPhone, use the internal `development` profile in `apps/mobile/eas.json`. Link that app directory to the authorized EAS project. In the Google Cloud development project, set the Web client ID as `GOOGLE_CLIENT_ID` on the API and `EXPO_PUBLIC_GOOGLE_CLIENT_ID` in the EAS development environment and Metro. Register the Android package `com.moradk.buyer` with the SHA-1 of the certificate signing the test APK. Register iOS bundle ID `com.moradk.buyer` and provide its client ID in `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` before the iOS build and when starting Metro. Add the test Google accounts to the consent screen and use a reachable HTTPS development API. [Expo Google setup](https://docs.expo.dev/guides/google-authentication/) · [Expo Android device builds](https://docs.expo.dev/tutorial/eas/android-development-build/)

From `apps/mobile`, run `eas device:create` to register the iPhone, then `eas build --platform android --profile development` and `eas build --platform ios --profile development`. Install the builds, run `pnpm mobile --lan` from the workspace root, and scan the Metro QR with each development build. Record the OS, build, locale, and results for Google sign-in, registration, cancellation and account collision on both phones. Expo Go can verify the surrounding UI and displays why Google requires the development build. [Expo iPhone device builds](https://docs.expo.dev/tutorial/eas/ios-development-build-for-devices/)

Keep public registration disabled until the pilot's recovery, deletion and device checks pass. Public iOS Google sign-in also requires the equivalent sign-in option planned for App Store distribution. [Apple login services](https://developer.apple.com/app-store/review/guidelines/#login-services)

## Sprint 5 verification

Run these checks with a local or staging test account and synthetic business data. For each check, record the build and API environment, device and OS when applicable, the actual result, and a timestamp or request ID. Screenshots should omit mailbox addresses, codes, and session tokens. Update the [Sprint 5 checklist](backend-sprints.md#sprint-5-acceptance) when a check passes on its intended target.

### Start a development test from Windows

1. Follow the [local database and API setup](../README.md#run-with-an-existing-postgresql-instance) or the [local Docker setup](../README.md#run-locally-with-docker). Run the worker for cases that send mail. Start the portal for the web account forms and pilot approval.
2. In Android Studio, open **More Actions → Virtual Device Manager**. Create a Pixel with an API 37 **Google Play** image and start it. If the image is installed already, select it when creating the device. When **Windows Hypervisor Platform** is available, it can provide acceleration. [Create a virtual device](https://developer.android.com/studio/run/managing-avds) · [Windows emulator acceleration](https://developer.android.com/studio/run/emulator-acceleration)
3. From the workspace root, set the actual SDK path in the current PowerShell session. The example uses a path without spaces for the native build. Use the Android SDK location shown in SDK Manager if yours differs. For permanent settings, set the user `ANDROID_HOME` and add its `platform-tools` and `emulator` directories to user `Path`, then reopen VS Code.

```powershell
$env:ANDROID_HOME = 'D:\Android\Sdk'
$env:Path = "$env:ANDROID_HOME\platform-tools;$env:ANDROID_HOME\emulator;$env:Path"
$env:JAVA_HOME = Split-Path (Split-Path (Get-Command javac).Source -Parent) -Parent
java -version
emulator -list-avds
adb devices -l
Invoke-RestMethod http://127.0.0.1:4000/api/v1/health
$env:EXPO_PUBLIC_API_URL = 'http://10.0.2.2:4000/api/v1'
pnpm --filter @moradk/mobile run android
```

Use a JDK 17 `javac` for this example. Wait for `adb devices -l` to show the device in state `device`. Use port `8080` in both API URLs when running Docker Compose. This first build installs the MORADK development client. For later runs, set the API URL again and use `pnpm mobile --android`. For a quick UI check in Expo Go, use `pnpm mobile:android`. [Expo debug builds](https://docs.expo.dev/guides/local-app-development/)

For a physical Android phone, enable USB debugging, approve the computer on the phone, and run the first build with `--device`. Use a reachable HTTPS staging API, or use `adb reverse tcp:4000 tcp:4000` with `EXPO_PUBLIC_API_URL=http://127.0.0.1:4000/api/v1` for a USB-connected debug session against the host-run API. On iPhone use a signed development build. From Windows, first configure the EAS project and development profile in `apps/mobile` and register the iPhone for signing, then build with `eas build --platform ios --profile development`. The phone needs a reachable API and Metro connection when running the development client. [Expo iPhone development builds](https://docs.expo.dev/tutorial/eas/ios-development-build-for-devices/)

For automated checks, run `pnpm check`, then set `TEST_DATABASE_URL` to a fresh disposable `moradk_test_*` PostgreSQL database and run `pnpm run test:integration`. These tests exercise the API, PostgreSQL, and a test mail adapter.

### Verify the remaining checklist items

| Open item | Test and evidence required |
| --- | --- |
| Recovery and deletion UI on native devices | On a physical Android and iPhone, open **Forgot your password?** and **Account → Sign-in and security → Delete buyer account**. Check Arabic and English, keyboard and text scaling, invalid and expired codes, retry after network failure, and visible confirmation. Confirm a reset allows the new password, ends the old session and rejects code replay. Delete a disposable buyer, then verify sign-in fails and its business order history remains available to an authorized operator or supplier. |
| Resend sandbox | Copy `.env.example` to `.env` if needed and set the three account mail variables in both the API and worker. Generate the shared secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and store it privately. For the complete test, use a mailbox you control that is actually registered to the test buyer. You can onboard that buyer through Google in an isolated verification environment with registration enabled only for that test. Request each action, check the provider status and inbox, and complete each form with the received code. The built-in sender `onboarding@resend.dev` can send to the email on your Resend account. Use a verified sending domain for other controlled recipients. Resend's `delivered@resend.dev` simulates delivery events for provider checks. [Resend sender restrictions](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) · [Resend test addresses](https://resend.com/docs/dashboard/emails/send-test-emails) |
| Google sign-in and iOS biometrics | Configure the OAuth clients and Android signing SHA-1 described in the [mobile sign-in plan](mobile-sign-in-plan.md). Test Google sign-in, cancellation, account selection and pending approval using signed builds on Android and iPhone. On an enrolled iPhone, enable biometric unlock, force-close and reopen, cancel a prompt, and change enrollment or revoke the session. Verify unlock works when expected and private content stays hidden after cancellation. Test Touch ID on hardware that supports it. Record App Store and Play Console decisions, including the iOS equivalent-login requirement where applicable. |
| Live pilot zones and document handling | Confirm the service area, named supplier owners, delivery terms and approved business accounts with the pilot operator. Review a test document in the restricted store and verify reviewer access, access denial for another account, and the retention procedure. Record a successful purchase and fulfillment for an agreed pilot address. |
| Deployed staging and off-host restore | Run `node infra/pilot-smoke.mjs https://YOUR-STAGING-HOST` on the deployed origin, correlate its request ID in logs, and complete a synthetic COD order and worker delivery. Restore an encrypted backup from off-host storage into a separate PostgreSQL target with outbound services disabled. Compare `infra/verify-restored.sql` summaries, verify representative records through the application, and record elapsed time and recovery point. |

The first slice uses a seed catalog and durable in-app notification records. Before onboarding live businesses, configure business document handling, private media storage and its independent backup policy, payment reconciliation procedures, and an audit and session retention policy. Later integrations need their own sandbox, provider capabilities, and incident recovery checks.
