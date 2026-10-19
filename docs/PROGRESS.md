# Roadmap and engineering log

## Milestones

1. Backend foundation: auth, roles, PostgreSQL, device registry, setup documentation.
2. HTTP telemetry ingestion, simulator, persistence, WebSocket events and reconnect behavior.
3. React dashboard: login, devices, live charts.
4. Flutter: BLE provisioning, live device view, commands and acknowledgments.
5. Alerts, FCM, historical queries, expanded automated tests, CI.
6. Deployment, demo account, architecture figure, demo video, measured resume results.

## 2026-10-17: foundation implementation

Created `apps/api/src` for backend code/schema; `apps/api/test` for tests; root npm/TypeScript/Docker configuration; and README plus setup, API, architecture, and progress documents. Preserved the workspace's CODEX.md instructions.

Implemented signup/login, current-role authentication guard, device create/list/update/delete, database health check, salted password hashes, one-time device credentials, DTO validation, and request throttling.

Test-first: added security tests before implementation. The initial test command failed because compiled implementation did not exist. Final verification results are recorded below after execution.

Environment finding: Node 22.13 is installed; Docker is unavailable. Full PostgreSQL/Compose verification remains pending on a Docker-enabled machine.

Verification: `npm test` passed all 9 tests (password hashing, role enforcement, device credentials, signup normalization/default role, duplicate signup, unknown-account login, and owner-scoped update). `npm run typecheck` passed. Controller tests use database doubles; they do not validate PostgreSQL syntax, HTTP routing, or container startup. Dependency installation reported zero known vulnerabilities at install time.

## Documentation policy

Each milestone must update the API contract, environment/setup instructions, architecture decisions, test evidence, known limits, and this dated log. Record failures and unverified assumptions honestly. Never invent throughput, latency, coverage, or deployment measurements.

## 2026-10-17: telemetry and streaming stage

Added `telemetry.ts`, `stream.ts`, and `auth.guard.ts`; extracted the existing authentication guard to share it without module import cycles. Added versioned migration `002_telemetry.sql` and migration tracking with a PostgreSQL advisory lock. Updated app registration, startup, and Docker packaging.

Implemented device-token HTTP ingestion, snapshot persistence, duplicate protection, atomic liveness updates, owner-scoped historical reads, and a periodic offline sweep. Added an authenticated `/stream` endpoint with owner isolation, authentication deadline, JWT expiration, heartbeat, and bounded sessions/output. Added simulator, reconnect helper, stream watcher, and environment examples.

Test-first: wrote telemetry tests and confirmed compilation failed for the not-yet-existing modules, then implemented them. Added real loopback HTTP/WebSocket tests and a simulator subprocess test. Initial loopback tests failed with sandbox EACCES; rerunning with approved network access passed. Final suite: 23 passed, zero failed. Tests cover all 9 foundation cases plus input validation, commit-before-publish, invalid credentials, duplicate handling, rollback, history ownership/ranges/truncation, offline events, socket isolation, HTTP routing, client reconnect, and simulator retry IDs.

`npm run typecheck` passed, and `node --check` passed for simulator, stream helper, and watcher scripts. Dependency installation reported zero known vulnerabilities at install time.

PostgreSQL and Docker are still unavailable. Tests use database doubles; the actual SQL migration, restart durability, and complete simulator -> PostgreSQL -> WebSocket flow remain unverified. The acceptance checklist is in `docs/TELEMETRY.md`. No performance or coverage figures have been measured.

Next: PostgreSQL-backed acceptance run when available, then React dashboard with login, devices, current status, historical/live charts, and reconnect reconciliation.

## 2026-10-17: React dashboard stage

Added `apps/web` with React/TypeScript/Vite, login/signup, fleet overview, device registry, live activity, SVG charts, local date filters, admin mutation dialogs, and explicit demo mode. Added UI tests, API adapter, live/history merge logic, and a type declaration for the shared stream client. Added `GET /auth/me`, its backend test, `Dockerfile.web`, Nginx proxy configuration, and Compose web service.

Test-first: data reconciliation tests failed on the missing implementation, then passed after implementation. Final UI suite: 11 passing tests. Backend suite: 24 passing tests. A test's accessible-name assertion was corrected to account for the heading's separate punctuation span; two test Promise types were made explicit for strict compilation. Browser inspection verified demo entry, live readings, battery chart selection, and search; small-screen sign-out was moved to the always-visible top bar.

Initial test-tool dependencies had npm advisories; upgrading Vitest to the patched current major removed them (zero known vulnerabilities reported at install). Documentation: `DASHBOARD.md`, README, API, architecture, and this log updated. PostgreSQL-backed flows and Docker/Nginx execution remain pending; demo mode and test doubles do not verify those integrations.

Next: run full-stack acceptance when PostgreSQL is available, then Flutter provisioning and command/acknowledgment backend work.

## 2026-10-18: Flutter and command stage

Added Flutter Android/iOS scaffold and app source (`apps/mobile`): login, role-aware fleet/detail pages, live WebSocket reconnect/resync, command submission/status polling, BLE discovery, encrypted credential transfer, recovery handling, and online confirmation. Added platform permission declarations; production HTTP is rejected. BLE uses a new documented firmware contract, not stock ESP32 compatibility.

Added `003_commands.sql`, `commands.ts`, tests, simulator command worker and tests, and `SIM_COMMANDS`. Device polling uses transactions and retry leases; acknowledgments are idempotent and late acknowledgments retain expired state. Updated API, architecture, README, mobile/commands/BLE docs, and excluded native build/cache outputs from Docker context.

Validation: command tests first failed on the missing implementation, then passed. Backend/simulator suite: 33 passing tests. Flutter suite: 7 passing tests covering encryption/tampering/chunks, login validation, viewer restrictions, API origin validation, and reuse of request IDs after uncertain submission. Final Flutter analysis reports no issues, including after compatibility dependency changes.

Environment: Flutter 3.44.6 / Dart 3.12.2 installed. Doctor reports Android SDK licenses incomplete and no physical mobile device. Initial BLE/permission versions required SDK 37; Gradle installed platform 37.0 using an already accepted license but could not resolve target `android-37`. Final dependencies pin BLE/native 5.5.0 and permission_handler 11.3.1. Project-local Gradle settings align the native BLE library to compile SDK 36 and disable cross-drive Kotlin incremental caches. iOS requires macOS and has not been built. Actual PostgreSQL migrations/command execution, BLE firmware interoperability, and phone UI operation remain unverified.

Final result: `flutter build apk --debug --no-pub` succeeded, producing `apps/mobile/build/app/outputs/flutter-apk/app-debug.apk`. Final `flutter analyze` reports no issues; all 7 Flutter tests pass on the pinned dependency baseline. Remaining build warnings are native plugin Java 8 source/target deprecation and future Flutter Kotlin-plugin migration; these did not prevent the debug build. The APK is a development artifact, not a signed production release.

Next: PostgreSQL-backed acceptance and physical BLE firmware implementation/testing; then threshold alerts, push notifications, and CI/deployment work.

## 2026-10-18: Flutter MVVM + Provider refactor

Refactored all four mobile screens (login, fleet, device/commands, provisioning) into Views and ChangeNotifier ViewModels. Added Provider 6.1.5+1, app/route composition roots, repositories, isolated HTTP/WebSocket/BLE services, and immutable typed data/live-event models. Removed the replaced flat source files. Backend and web application code are unchanged.

Provider owns screen/session lifetimes. Logout or expiry replaces the protected navigator; timers/subscriptions are disposed with their screen, the shared WebSocket closes with its repository, and provisioning disposal cancels the active BLE operation and discards recovery state. Wi-Fi password/setup-key fields clear when the device accepts settings. Preserved command request-ID reuse, registration reuse after BLE failure, live/history ordering, and fleet refresh reconciliation.

Test-first: new view-model tests initially failed because the new modules did not exist. Updated the existing widget/crypto tests for the new layout and added lifecycle tests. Final Flutter suite: **14 passing tests**. `flutter analyze`: **no issues**. Tests cover viewer access, uncertain command retry IDs and changed-command rejection, newer live readings winning over stale history, completion after disposal, live fleet status surviving refresh, BLE registration reuse/cleanup, protected detail-route removal on session invalidation, login validation, API origin restrictions, and encryption/tampering/chunking. Source inspection found no service/data imports or network/polling calls in views, and no widget/navigation dependencies in view models.

Documentation: added `MOBILE_ARCHITECTURE.md` and mobile `AGENTS.md`; updated README, mobile setup, and architecture decisions. The guide defines dependency direction, ownership, tests, and the workflow for adding features. Existing Android compatibility settings remain intact. Physical BLE cancellation/interoperability, iOS, and real PostgreSQL-backed mobile acceptance remain unverified; doubles exercise workflow behavior only.

Android verification: `flutter build apk --debug --no-pub` succeeded after the refactor and regenerated `apps/mobile/build/app/outputs/flutter-apk/app-debug.apk`. The existing BLE plugin future Kotlin Gradle migration warning remains; it did not prevent the build. No phone installation or production release signing was performed.
