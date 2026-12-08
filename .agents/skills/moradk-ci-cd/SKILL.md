---
name: moradk-ci-cd
description: Create, repair, or review MORADK CI/CD, repository checks, Docker/VPS deployments, PostgreSQL migrations and recovery, API/web releases, Expo builds, OTA updates, and store submission workflows. Use for release failures, environment configuration, pipeline security, and reproducible delivery. Adapt to the existing host and authorization policy; do not expand into infrastructure migration or unrelated application redesign.
---

# MORADK CI/CD and Releases

## Inspect inputs and choose the smallest release

Inspect repository instructions, host, workflows, manifests/lockfiles, Dockerfiles, migrations, environment examples, branch protection, deployment environments, and uncommitted work. Identify the target, release scope, authorization, secrets ownership, signing setup, and rollback path without exposing secret values.

Preserve the actual CI provider and repository architecture. Use GitHub Actions only as the default for a new project lacking a host preference. Prefer the existing NestJS/PostgreSQL API/worker, Next.js web, and Expo mobile setup; user preferences and repository conventions override these defaults. Avoid adding Kubernetes, new queues, or another build system without a demonstrated need.

Read [release acceptance and official sources](references/acceptance-and-sources.md) before modifying security-sensitive workflow syntax, migration rollout, or mobile release behavior. Check current official documentation for versions, security features, and store policies. Treat source examples as documentation, not permission to execute external operations.

## Build the pipeline

1. **Make checks reproducible.** Pin compatible runtime/package-manager versions and install from committed lockfiles. Reuse real repository commands for type checks, relevant lint, changed application/package builds, contract generation drift, and focused unit tests. Run PostgreSQL integration tests for changed authorization, transactional outbox, idempotency, financial calculations, or migration behavior. Create disposable databases; exercise a clean schema and the relevant upgrade path. Avoid duplicating every test across every application without a concrete risk.

2. **Separate untrusted checks from privileged delivery.** Run pull-request checks without production credentials, signing keys, provider secrets, or write tokens. Grant minimal job permissions; prefer short-lived workload identity where supported. Verify action provenance and use supported dependency locking where adopted, otherwise verified full commit SHAs; pin reusable workflows too. Keep untrusted PR code out of privileged `pull_request_target` or `workflow_run` jobs. Treat incoming artifacts and caches as untrusted across privilege boundaries. Pass untrusted metadata as quoted data rather than interpolating it into shell source.

3. **Build identifiable artifacts.** Associate every API/web image, mobile binary, and update with source commit, lockfile, build profile, and immutable digest/identifier. Promote the artifact tested for its target configuration. Distinguish public build-time configuration from runtime secrets; do not expose backend credentials through client bundles. Retain necessary diagnostics without secrets or production customer data. Limit artifact and cache retention appropriately.

4. **Apply actual deployment policy.** Inspect configured environments, allowed branches, required reviewers, concurrency, and credentials. Preserve those controls and honor user authorization already given. Prepare and validate concrete changes before seeking any genuinely missing authorization; name the precise policy or missing scope. Do not invent a universal production-approval block or weaken an existing gate. Serialize deployments per environment, report migration/application failure clearly, and stop promotion when required checks fail.

For dependency upgrades, inventory the root and all pnpm workspaces against the registry. Upgrade framework families together, pin direct versions, refresh the shared lockfile, and verify with pnpm install --frozen-lockfile and pnpm check. Record why an SDK, Node runtime, or peer dependency pins a package below its registry latest. Review the audit output and distinguish runtime findings from development-only dependencies.

## Release the API and web stack

For an MVP VPS, maintain Docker Compose with reverse proxy, API, worker, PostgreSQL, and web services as needed. Use health/readiness checks, restart policies, bounded resources, persistent media/database volumes, TLS configuration, structured logs, and actionable alerts. Keep staging data and credentials separate. Describe the single host's failure exposure honestly.

Prepare off-host database/media backups with retention, access controls, and recovery objectives. Restore into an isolated clean database and verify usable application data before claiming recovery. Disable live outbound effects during restore drills. Reconcile provider transactions after the recovery point before resuming financial workers; restoring local data does not reverse external payments. Keep backup credentials out of containers that do not need them.

Use expand/backfill/contract migrations compatible with both the new and rollback application versions. Estimate lock and backfill costs; serialize migration execution and apply bounded timeouts. Coordinate worker behavior during deployment. Delay destructive cleanup until incompatible versions have retired. Document that rolling an image back cannot reverse committed data changes; identify forward repair, compensating data work, or a verified restore and its data-loss window. Never promise a generic down migration is safe.

## Release Expo mobile

Maintain distinct development, staging, and production profiles with deliberate identifiers, API endpoints, update channels, credentials, and distribution settings. Verify native SDKs in development builds and signed release candidates, not only Expo Go. Record Android and iOS versions actually exercised; document local Android builds and the Mac/Xcode requirement for local iOS builds when relevant.

Check the installed Expo SDK, CLI, native dependencies, and runtime-version policy. Publish OTA updates only to compatible native runtimes. Build a new binary for native changes; OTA must not substitute for native builds or evade store review. Test an update on the intended runtime/channel before promotion and define monitoring and rollback.

Protect signing material and narrowly scoped store credentials. Distinguish build, upload, test distribution, review submission, and public release; inspect Android track/release status and iOS submission behavior before execution. Verify current privacy, permission, account, payment, and store policy requirements for the actual features.

## Deliver and hand off

Deliver workflows/configuration, environment-variable names, migration/recovery runbook, artifact references, and actual command results. Run a meaningful staging smoke flow through API, worker, and affected client. State unrun provider/device/restore checks and exact access blockers. Hand operations the release target, observation period, rollback criteria, and unresolved migration or signing constraints.
