# Mobile sign-in and account security

## Scope

Add Google sign-in, Google registration for buyer accounts, and an **Account → Sign-in and security** screen. Add optional Face ID and Touch ID for returning iPhone users. Deliver Arabic and English copy for the new screens, including system permission text and right-to-left layout. Keep email, password, and organization slug available for existing accounts. Supplier and admin identities continue through the portal.

Today, [the buyer screen](../apps/mobile/app/index.tsx) signs in with an email, password, and organization slug. [The API](../apps/api/src/identity.ts) issues an opaque session for one organization and rotates refresh credentials. [The mobile adapter](../apps/mobile/src/session.ts) uses SecureStore and automatically restores a saved session. New methods must preserve organization membership and the existing pending, approved, and rejected business states.

## 0. Set up local Graphify for MORADK

Graphify CLI `0.9.122` is already available on the Windows machine. The web reference project already has a Graphify index and a Codex integration. MORADK still needs its own project-scoped skill and index. On a fresh workstation, install the verified pinned CLI with `uv tool install graphifyy==0.9.122` and make the uv tool directory available on PATH. [Graphify setup and Codex integration](https://github.com/Graphify-Labs/graphify#quick-start)

- Add a project `.graphifyignore` before the first scan. Exclude environment files, keys, signing artifacts, database dumps, datasets, app build outputs and caches, dependency stores, generated clients, and `graphify-out/`. Keep the first index to MORADK application and package source. Keep `graphify-out/` local and ignore it in Git and Docker build contexts.
- Install Graphify under `.agents/skills/graphify/` from the MORADK root using the `agents` target. Add Graphify navigation to MORADK's agent guidance. Use the graph to locate definitions and callers, then verify important details in source. Fall back to `rg` when the index is missing or misses the definition. [Graphify project-scoped install](https://github.com/Graphify-Labs/graphify#quick-start)
- Update MORADK's mobile and QA skills to refresh the local graph after changes to source and relevant contracts. Use `graphify update .` at the end of a coding task. Keep the project rule in MORADK's skills so it survives a Graphify skill reinstall. [Graphify CLI and local processing](https://github.com/Graphify-Labs/graphify#privacy)

```powershell
graphify --version
graphify install --project --platform agents
$env:GRAPHIFY_BACKEND = 'none'
graphify extract . --code-only
graphify query 'password login session refresh'
graphify update .
```

**Acceptance**  
A local query identifies the password verifier, Google route, and mobile session adapter as each lands. A refresh reflects a changed definition. No provider key or remote extraction is required.

## 1. Adopt Argon2id for MORADK passwords

MORADK currently stores scrypt hashes as `salt:hash`. The reference web project at `D:\BIS\bhi47a-full-stack-web` uses bcrypt in `apps/api/src/security/password-hasher.ts`. Reuse the idea of a dedicated asynchronous hasher and a bounded work queue. Keep the password hashing policy in the MORADK NestJS API so it applies to both the mobile app and portal.

- Start with the maintained `argon2` package for asynchronous hashing, verification, and PHC-format storage. Use Argon2id with per-password random salts and recorded parameters. Set the initial policy on the production-sized runtime under load, with an OWASP floor of 19 MiB of memory, two passes, and parallelism of one. Verify the pinned dependency in Windows and the Linux Docker image under pnpm's build-script policy. If evaluating Node's built-in Argon2, account for its raw output and the need for a reviewed PHC verifier. [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) · [node-argon2](https://github.com/ranisalt/node-argon2) · [Node 24 crypto API](https://nodejs.org/download/release/v24.15.0/docs/api/crypto.html)
- Deploy read support for existing scrypt and Argon2id before enabling Argon2id writes. Use Argon2id for every new or changed password, including new seed accounts. After a successful password login with a valid scrypt hash, replace it with Argon2id. Make the write conditional on the old hash still matching so an overlapping password change cannot be overwritten. Preserve the current verification behavior for existing credentials and leave the Google-only password field empty when provider-only accounts are introduced.
- Keep the existing login rate limits, a generic invalid-credentials response, and a dummy verification path for absent or unsupported credentials. Cap verification concurrency, queue size, and accepted hash parameters before allocating Argon2 memory. Measure login latency and peak memory with concurrent attempts. Track the number of remaining scrypt credentials without sensitive values.
- Keep dual verification available during rollback and rollout. Move accounts that never sign in through a password reset before retiring scrypt support. Store credentials in the existing PostgreSQL `password_hash` field. Keep Google tokens, biometric credentials, and random session-token hashing under their existing boundaries.

**Acceptance**  
A correct legacy password logs in and is upgraded once. A wrong password cannot upgrade a hash. New passwords are stored with Argon2id, existing Argon2id passwords verify, and concurrent sign-ins cannot overwrite a changed password. Passwordless Google accounts, malformed stored hashes, and saturated hashing queues have predictable outcomes.

## 2. Verify Google and issue a MORADK session

- Use the web project's `apps/api/src/modules/auth/services/auth-login.service.ts` and `recent-auth.service.ts` as references for server-side Google ID token verification, a one-time nonce, and proof of recent authentication for link and unlink actions. Reuse their test scenarios. Implement the exchange around MORADK's mobile SDK, PostgreSQL memberships, and organization-scoped opaque sessions. The web project's cookie/JWT session transport and student-specific rules belong to its web flow.
- Configure separate Google OAuth projects or client IDs for development, staging, and production. Register the Android package `com.moradk.buyer` and the SHA-1 fingerprints of the signing keys actually used, including the Play App Signing key when applicable. Register the iOS bundle ID and URL scheme, and configure the server client ID used as the token audience. Limit requested data to identity and essential profile fields. [Google implementation guidance](https://developers.google.com/identity/siwg/best-practices)
- Validate an Expo SDK 58-compatible native Google SDK using Credential Manager on Android and Google Sign-In on iOS. Prove both SDK flows in a development build before committing the provider interface. Confirm how the SDK binds the result to a single-use server challenge. Prefer a nonce carried in the verified credential. Require an equivalent replay-resistant flow if the SDK cannot carry it. [Expo Google authentication](https://docs.expo.dev/guides/google-authentication/) · [Google Android migration guidance](https://developers.google.com/identity/sign-in/android/migration-guide)
- Add a NestJS provider verifier and a migration for linked identities with a unique provider and subject. Google authentication verifies the token signature, issuer, permitted audience, expiry, and flow binding on the API. Use Google's stable `sub` for the link. Treat email as contact and collision information. Apply rate limits and return errors without exposing registered accounts, raw credentials, or provider payloads. [Google server-side verification](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
- After verifying a linked identity, resolve the user's active buyer memberships server-side. One membership can proceed directly. Multiple memberships require an explicit choice from server-provided options. Recheck the chosen membership when issuing the existing MORADK session. A Google account with no buyer membership can enter onboarding or authenticate an existing MORADK account to link it.

**Acceptance**  
Existing password users can still sign in. Google returns a working buyer session only after identity and membership checks. An expired credential, mismatched audience, repeated exchange, cancelled flow, or unauthorized organization cannot create a session.

### Verify on a physical phone

1. Set `GOOGLE_CLIENT_ID` on the API and `EXPO_PUBLIC_GOOGLE_CLIENT_ID` on the mobile app to the same Google Web application client ID. Set `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` when creating the iOS development build. Register the Android signing certificate fingerprint or the iOS bundle identifier for the build under test. [Expo Google authentication](https://docs.expo.dev/guides/google-authentication/)
2. Install the MORADK development build on the phone. Start Metro from the workspace root with `pnpm mobile --lan` and scan its QR code on the same network. Point `EXPO_PUBLIC_API_URL` to a reachable API before starting Metro. For a USB Android build or an iPhone build from Windows, follow the [development setup](operations.md#start-a-development-test-from-windows).
3. Try sign-in, cancel the Google prompt and retry, then confirm a linked buyer enters the expected organization. Check linking and unlinking from **Sign-in and security** with a disposable buyer. When sandbox account email is configured, enable Google registration for the test and confirm a newly registered business starts pending.
4. Record the build, phone model, OS version, environment and result in the Sprint 5 verification checklist. For cart UI preview, use `pnpm mobile:preview` and scan the QR code with Expo Go. Google and Face ID require the installed MORADK development build. [Expo development builds](https://docs.expo.dev/develop/development-builds/use-development-builds/)

The API uses the Google verifier for the signature and validates the returned issuer, subject, audience, expiry, verified email and the exact server-issued nonce before issuing a short-lived proof. Integration tests simulate provider responses and verify that concurrent exchanges for a single nonce yield one proof.

## 3. Register and manage accounts

- Show **Continue with Google** in sign-in and **Create buyer account with Google** in onboarding. A new user confirms their business details before submission. Create the user, provider identity, buyer organization, and membership in one transaction. Start the business in `pending` and show the existing review status. An existing organization's slug is never sufficient for joining it.
- Add a new migration after `002_commerce_outbox.sql` to support provider-only users. Make the password credential optional and update password verification to handle missing credentials with the existing dummy-hash path. Protect concurrent registration with database constraints and test upgrades with existing password accounts.
- Add **Account → Sign-in and security** under `حسابي`, reachable while a business is pending or rejected. Show the Google link status, a masked email when available, and link/unlink actions. Linking requires recent proof of control of the MORADK account and explicit Google consent. For an email collision, direct the user to sign in to their existing account and link Google from settings. Unlinking requires recent reauthentication and a remaining usable login method. Include provider-only account recovery before rollout.
- Add the provider exchange, registration, and account settings operations to [the Zod route contracts](../apps/api/src/contract.ts). Generate Swagger and the shared typed client with `pnpm run generate:api`. Use the shared session adapter for both password and provider login.

**Acceptance**  
A buyer can create one pending account with Google, reopen it, and see changes to business approval. Simultaneous registrations cannot create duplicate identities. Existing addresses, carts, and orders stay attached to their organization. Google linking cannot grant supplier or admin privileges.

## 4. Unlock a returning session with Face ID or Touch ID

- Offer a per-device opt-in from **Sign-in and security** after a successful interactive login. Use `expo-local-authentication` to detect enrollment and supported hardware. Use the iOS Keychain through `expo-secure-store` with `requireAuthentication` and device-only access for the MORADK refresh credential. Configure and localize `NSFaceIDUsageDescription`. Keep one persistent refresh credential in the selected storage mode and verify the transition leaves no unprotected copy when biometrics are enabled. [Expo LocalAuthentication](https://docs.expo.dev/versions/v58.0.0/sdk/local-authentication/) · [Expo SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/)
- On launch, show **Unlock with Face ID** or **Unlock with Touch ID** before restoring a biometric-protected session or rendering private data. Authenticate once to read the protected credential, then use the API's existing refresh path and check the current membership. Test whether SecureStore can write and rotate the item without a second prompt across supported iOS versions. If that interaction is unreliable, adjust the secure storage implementation before enabling the feature. Use ordinary sign-in for a new device, expired or revoked credentials, or changed enrollment.
- Handle opt-out, cancellation, lockout, disabled permission, network loss, and an unavailable credential. Signing out removes protected and older credentials and clears scoped caches. Verify server revocation when reachable. Test OS keychain behavior after uninstall/reinstall so a fresh install does not silently reopen an earlier session. The operating system handles biometric data, and MORADK stores its own session credentials.

**Acceptance**  
A real iPhone can unlock an eligible session after relaunch. Cancellation hides private content, and changed enrollment or revocation requires interactive sign-in. Password and Google sign-in remain available from the unlock screen.

## 5. Test and release

| Surface | Verification |
| --- | --- |
| NestJS and PostgreSQL | Run disposable-database tests for registration races, email collision, provider linking and unlinking, last-method protection, account recovery, organization isolation, and approval changes. Test migrations with existing password data. |
| Password storage | Test legacy scrypt upgrade, rejected passwords, credential-change races, and Argon2id verification on Windows and Docker. Record concurrent verification cost before enabling the write path. |
| API contract | Run `pnpm check`, `pnpm run test:integration`, and `pnpm run generate:api`. Confirm protected operations reject anonymous calls and the generated client matches Swagger. |
| Android | Use a Google Play emulator for first-pass Google login, then test a signed development build on a real phone, including provider cancellation and switching Google accounts. |
| iOS | Use a signed development build on real iPhones for Google callback, Face ID, and Touch ID on supported hardware. Test opt-in, cold start, refresh rotation, enrollment change, logout, and fallback. From Windows, build for the device with Expo cloud builds and Apple signing. Face ID requires a development build. [Expo iPhone builds](https://docs.expo.dev/tutorial/eas/ios-development-build-for-devices/) |
| Account screens | Verify Arabic RTL and English LTR, large text, screen-reader focus, light/dark system dialogs, pending-state settings, and retry after connectivity loss. |

Keep Google exchange, self-service registration, and biometric opt-in independently configurable during rollout. Before publishing Google sign-in on iOS, include an equivalent login option that meets App Store Guideline 4.8, with Sign in with Apple as the planned option unless an applicable exception is confirmed. Implement deletion initiation in account settings before shipping self-service registration. Google Play also requires a deletion request link outside the app. Define what order and audit records must be retained before implementing deletion. [Apple Login Services](https://developer.apple.com/app-store/review/guidelines/#login-services) · [Apple account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app/) · [Google Play account deletion](https://support.google.com/googleplay/android-developer/answer/13327111)
