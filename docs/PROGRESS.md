# Roadmap and engineering log

## 2026-12-15: Public repository presentation

Published the repository to GitHub (2026-12-09). The first hosted GitHub Actions run, on commit `70185f2`, passed all three jobs: backend and dashboard, PostgreSQL acceptance including restarts and the alert simulator suite, and Flutter/Android. This is the first full acceptance pass since threshold alerts were added. It also replaces the earlier failed local rerun, which could not reach PostgreSQL.

Rewrote the README as a project overview: description, dashboard screenshot (demo mode, `docs/images/dashboard.png`), features, tech stack, how to run it locally, tests and status. Updated the CI and architecture docs, which still said GitHub was not connected. Local AI-assistant instruction files are no longer tracked. Physical ESP32/BLE, iOS, push notifications and deployment remain pending.

## 2026-11-01: Web acceptance and push planning

User confirmed web dashboard alerts are working. Inspected backend alert transactions, Flutter authentication/lifecycle and Firebase configuration; no Firebase project configuration was found in the repository. Reviewed official Firebase setup and messaging guidance. Added `PUSH_NOTIFICATIONS.md` with setup, architecture, credential boundaries and verification requirements.

Push implementation is pending: the requested `npm install firebase-admin --save` tool execution was declined; the subsequent Flutter dependency command was not reached. No push delivery, permission UI, registration endpoint, migration or worker is claimed implemented. Await Firebase project details and permission to install the official SDK dependencies. Existing phone/web threshold alerts remain the completed milestone.

## 2026-11-01: Phone acceptance and web threshold alerts

User confirmed all requested physical-phone checks: trigger/recovery, no duplicate active episodes, disabling, unchanged-setting saves, invalid input, screen reload and re-enabling. These are user-observed results, distinct from automated tests.

Added a dedicated React `Alerts` feature and typed `alerts-model` contract. The authenticated API client owns transport; the component owns lifecycle/polling and isolated rule forms own draft input. The overview shows rules, active episodes and bounded history for the selected device. Admins configure thresholds; viewers read only, with backend authorization still authoritative. Demo mode explicitly states alerts require an API connection. Keyed device scopes discard late requests; cleanup cancels polling, overlapping refreshes are guarded, and a revision counter prevents pre-save responses overwriting saved state. No new dependency, database migration or Flutter change.

Verification: 15 web tests passed, including viewer controls, admin submission, failed loads and late responses after device switching. Production dashboard build passed. Backend semantics remain covered by the prior PostgreSQL/simulator acceptance. Browser interaction with this new web panel remains a manual check; push notifications and hosted CI remain pending. Changes are uncommitted.

Manual check: sign in at the local dashboard, select the phone simulator in Overview, enable battery 20% and temperature 35°C, and compare active/history transitions with the phone. Configure from either client and confirm the other updates within five seconds. Verify viewer controls, invalid bounds and switching devices. The current deterministic simulator can drive both clients.

## 2026-11-01: Physical-phone alert testing setup

Started Docker Desktop and existing Compose services; API health returned ok. Started the deterministic alerts simulator for the existing phone test device with five-second readings, no random disconnects and command polling disabled; accepted telemetry was verified. Rebuilt the Android debug APK with `API_URL=http://127.0.0.1:3000` and explicit insecure-local opt-in. Restored USB reverse port 3000 on phone e4ce9e71, installed successfully with data-preserving `adb install -r`, and launched MainActivity. User should enable battery 20% and temperature 35°C rules in Threshold alerts. Physical UI behavior awaits user confirmation; simulator remains running.

## 2026-11-01: Threshold alerts using simulated telemetry

Implemented opt-in per-device low-battery and high-temperature rules, active episodes, recovery history, and admin configuration. Backend policy, controller and service are separated under `apps/api/src/alerts`; additive migration 004 stores rules/episodes and enforces one active episode per metric. Ingestion evaluates alerts in the same transaction as telemetry/liveness. Configuration shares the device lock, unchanged retries preserve episodes, and per-rule timestamp watermarks reject stale/equal samples. Owner isolation and viewer read-only access remain enforced.

Flutter adds immutable alert models, a dedicated repository, Provider-scoped view model and alert page linked from device details. The view model owns validation, saves, five-second refresh and disposal; widgets contain presentation only. Added a deterministic simulator profile with healthy, sustained-breach and recovery phases, plus an opt-in local acceptance script and CI step. No push notifications or web alert controls in this milestone.

Verified: 37 backend/simulator tests and 11 dashboard tests passed; Flutter analysis clean, 17 Flutter tests passed, Android debug APK built with the USB-forwarded local API configuration. Docker images built and migration 004 applied successfully. Real alert acceptance passed authorization/validation, concurrent duplicate ingestion, stale/equal timestamps, equality recovery, configuration idempotency, disable/re-enable and an actual simulator process producing exactly two recovered episodes. Temporary alert-test accounts/devices were removed. The first sandboxed HTTP test run failed due to localhost restrictions; the authorized rerun passed.

Documentation: `ALERTS.md` specifies semantics, APIs, architecture, limitations, setup and manual tests; API, architecture, mobile and CI guides updated. The alert screen has not been installed or manually verified on the physical phone in this stage; background notifications, ESP32/BLE, iOS and hosted CI remain pending. Existing phone credentials/devices were preserved. Changes remain uncommitted.

Broader integration limitation: the existing acceptance suite reported its first five groups passing, but its final session result was unavailable after the session changed. A 2026-11-01 rerun could not connect to local PostgreSQL (connection refused on port 5432). Therefore no complete new broader acceptance or restart-verification claim is made; rerun it with Docker running. The dedicated alert acceptance suite had already completed successfully.

## 2026-10-31: Hardware-independent CI preparation

Selected the CI portion of milestone five while ESP32 hardware is unavailable. Added `.github/workflows/ci.yml` with three jobs: backend/dashboard checks, real Compose/PostgreSQL acceptance including restarts, and Flutter analysis/tests/Android debug compilation. Jobs use timeouts, read-only repository permissions, canceled superseded runs, disposable CI credentials, readiness checks, bounded failure logs, and CI-only volume cleanup. No GitHub remote was created, no code uploaded, and no deployment configured. Existing local database/phone setup is unchanged.

Added `docs/CI.md` and linked it from README/architecture. The workflow requires the existing uncommitted acceptance scripts and test directory to be included when the project is eventually committed/pushed. Documented exact local commands, future required checks, runtime versions, limitations, and safe cleanup boundaries.

Validation: actionlint 1.7.12 passed (release archive checksum verified; optional shellcheck/pyflakes integrations disabled). Backend/simulator tests: 33 passed; dashboard tests: 11 passed; Flutter tests: 14 passed. Backend typecheck and dashboard production build passed. Flutter lockfile enforcement, formatting checks, analysis, and the local Android debug APK build passed. The existing PostgreSQL acceptance suite is wired into CI but was not rerun in this configuration-only stage; its prior real-stack results remain recorded separately. A hosted GitHub Actions run and clean Ubuntu Android build remain unverified until the repository is connected to GitHub. Threshold alerts and FCM remain the next feature work; physical BLE and iOS remain pending.

## 2026-10-31: User-confirmed phone acceptance

The user confirmed that the simulated device appears offline after telemetry stops and returns online on reconnection. Earlier, the user reported all six phone checks working: live readings, acknowledged ping, reporting-interval changes, invalid-interval rejection, refresh/navigation with retained history, and sign-out/sign-in. These are user-observed physical-phone results, not a newly executed automated suite. This completes the listed simulator-backed phone acceptance checks. Physical ESP32 firmware/BLE provisioning and iOS remain unverified.

## 2026-10-25: Restore forwarding after phone rerun

Diagnosed another phone connection failure: API health returned HTTP 200, the phone was authorized, but `adb reverse --list` was empty. Restored port 3000 forwarding and relaunched the debug app with the local API and explicit HTTP opt-in. Added `scripts/run-phone.ps1` to check API/phone readiness and restore forwarding on every launch; documented its usage. No account, database, or application-source changes were required.

## 2026-10-25: New account phone simulator

The user confirmed successful physical-phone login. Identified the sole newly registered non-demo account in PostgreSQL, promoted it from viewer to admin as requested, and registered `Phone test simulator` under that owner. Stored only a SHA-256 device-token hash in the database; the raw device credential is in ignored `.env.phone`. Started the actual simulator with five-second telemetry, no random disconnects, and command polling enabled. Verified accepted readings and online status in PostgreSQL. The original demo account/device remains unchanged. Phone live-display and command interaction still require user confirmation; no app-source changes were needed.

## 2026-10-25: Physical Android USB setup

Verified the API health endpoint returns HTTP 200 and the CPH2381 Android phone is authorized through ADB. Enabled `tcp:3000` reverse forwarding and built/installed/launched Flutter with `API_URL=http://127.0.0.1:3000` and `ALLOW_INSECURE_API=true` in debug mode. ADB confirms the app process is running and forwarding remains active. Documented repeatable USB setup in `LOCAL_DEVELOPMENT.md`. Phone login has not yet been confirmed; BLE/ESP32 and iOS verification remain pending. No application source or server exposure changes were required.

## 2026-10-23: Real PostgreSQL and local-stack acceptance

Docker Desktop 4.95.0 / Engine 29.8.2 / Compose 5.6.0 are installed and running. Built the API/dashboard images, started PostgreSQL 17, applied migrations 002 and 003, and verified Nginx serving and proxying. Created an ignored `.env` with a generated JWT secret and a local demo admin/device; credentials stay in ignored files. Docker's per-user bin directory had to be added to the current command PATH so its credential helper could run. No global PATH or firewall changes were made.

Added opt-in `scripts/acceptance.mjs`, `scripts/setup-local-demo.mjs`, npm commands, and a Flutter backend smoke test outside the ordinary `test/` directory. Expanded Docker context exclusions for local credential files. No application behavior or database schema changes were necessary.

Real acceptance: **9 groups passed**, covering health/migrations/proxies, auth/role/owner checks, registry/token privacy, telemetry persistence and duplicates, owner-isolated live delivery, command idempotency/execution/acknowledgments, actual simulator operation, API reconnect and database restart durability, unchanged migration timestamps, real retry leases/timeouts, offline/online transitions, and cascaded deletion. Tests remove their temporary records. The first run passed 8 groups but npm omitted the restart argument; a direct Node invocation then passed all 9 including restarts.

Regression verification: **33 backend/simulator tests, 11 dashboard tests, and 14 ordinary Flutter tests passed**. The additional Flutter real-backend repository test passed for login, list/history decoding, live stream, and simulator-acknowledged ping. Flutter analysis is clean after removing an unnecessary test import. Docker builds include successful backend and web compilation.

Limits: phone/emulator discovery was not approved, so no physical-device claim is made. Browser automation failed to initialize; no new browser interaction claim is made. BLE/ESP32 firmware interoperability and iOS remain pending. Setup, repeatable checks, URLs, and credential locations are documented in `LOCAL_DEVELOPMENT.md`. The stack and demo simulator were left running for local use.

## Milestones

1. Backend foundation: auth, roles, PostgreSQL, device registry, setup documentation.
2. HTTP telemetry ingestion, simulator, persistence, WebSocket events and reconnect behavior.
3. React dashboard: login, devices, live charts.
4. Flutter: BLE provisioning, live device view, commands and acknowledgments.
5. Alerts, FCM, historical queries, expanded automated tests, CI.
6. Deployment, demo account, architecture figure, demo video, measured resume results.

## 2026-10-17: foundation implementation

Created `apps/api/src` for backend code/schema; `apps/api/test` for tests; root npm/TypeScript/Docker configuration; and README plus setup, API, architecture, and progress documents.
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

Documentation: added `MOBILE_ARCHITECTURE.md`; updated README, mobile setup, and architecture decisions. The guide defines dependency direction, ownership, tests, and the workflow for adding features. Existing Android compatibility settings remain intact. Physical BLE cancellation/interoperability, iOS, and real PostgreSQL-backed mobile acceptance remain unverified; doubles exercise workflow behavior only.

Android verification: `flutter build apk --debug --no-pub` succeeded after the refactor and regenerated `apps/mobile/build/app/outputs/flutter-apk/app-debug.apk`. The existing BLE plugin future Kotlin Gradle migration warning remains; it did not prevent the build. No phone installation or production release signing was performed.
