# Roadmap and progress

## Milestones

| # | Milestone | Status |
| --- | --- | --- |
| 1 | Backend foundation: sign-in, roles, PostgreSQL, device registry | Done |
| 2 | Telemetry ingestion, simulator, WebSocket live updates, reconnects | Done |
| 3 | React dashboard: sign-in, devices, live charts | Done |
| 4 | Flutter app: live device view, commands, Bluetooth provisioning | Done, except testing provisioning on real hardware |
| 5 | Threshold alerts, push notifications, history, automated tests, CI | Alerts, history, tests and CI done; push notifications not started |
| 6 | Deployment, public demo, architecture diagram, demo video | Not started |

## What is tested, and how

The project separates three kinds of evidence:

- **Automated tests with test doubles**: fast unit and component tests for the API, dashboard and Flutter app.
- **Real-stack acceptance tests**: scripts that run against the Docker Compose stack with real PostgreSQL, real HTTP and WebSocket traffic, and the device simulator. CI runs them on every push.
- **Manual device testing**: the Android app tested by hand on a physical phone against the simulator.

Not yet tested at all: ESP32 firmware (not written yet), Bluetooth provisioning with real hardware, and an iOS build.

## Log

Newest first.

### 2026-12-15: Public repository

- Published the repository to GitHub. The first GitHub Actions run (commit `70185f2`) passed all three jobs: backend and dashboard, PostgreSQL acceptance with restarts and the alert suite, and Flutter/Android. It was the first full acceptance pass since alerts were added.
- Rewrote the README as a project overview with a demo-mode screenshot, and brought the CI and architecture docs up to date.

### 2026-11-01: Push notification design

- Wrote [PUSH_NOTIFICATIONS.md](PUSH_NOTIFICATIONS.md): Firebase setup, architecture, where credentials live, and how to verify delivery.
- Not implemented yet. It needs a Firebase project and the Firebase SDK dependencies.

### 2026-11-01: Threshold alerts on the web dashboard

- Added an Alerts panel to the dashboard showing rules, active alerts and recent history for the selected device. Admins can edit thresholds; viewers see them read-only, and the server still enforces this.
- It polls for updates, discards responses that arrive after the user has switched device, and makes sure an older response can't overwrite a just-saved change. Demo mode explains that alerts need a real API.
- Tests: 15 dashboard tests pass, covering viewer and admin behaviour, failed loads and late responses. The production build passes. Alerts were also checked by hand in the browser against the simulator.

### 2026-11-01: Threshold alerts (API and mobile)

- Per-device low-battery and high-temperature rules. When a reading crosses a threshold, an alert opens; when readings recover, it closes and goes into history.
- Migration 004 stores rules and alerts. The database allows only one open alert per device and metric. Alerts are evaluated in the same transaction that stores the reading. Each rule tracks the latest device timestamp it has seen, so delayed or replayed readings can't reopen or close an alert. Saving unchanged settings again leaves open alerts untouched.
- Added an Alerts screen to the Flutter app, refreshing every five seconds, plus a simulator mode that drives a device through healthy, out-of-range and recovered phases.
- Tests: 37 API/simulator tests, 11 dashboard tests and 17 Flutter tests pass; Flutter analysis is clean and the Android build succeeds. A dedicated acceptance suite against real PostgreSQL covers permissions, validation, concurrent duplicate readings, out-of-order timestamps, recovery, disable and re-enable, and a real simulator run.
- Tested by hand on a physical Android phone: alerts open and recover, no duplicate open alerts, disabling, saving unchanged settings, invalid input, reloading the screen and re-enabling.
- Full details in [ALERTS.md](ALERTS.md).

### 2026-10-31: Continuous integration

- Added a GitHub Actions workflow with three jobs: backend and dashboard checks; the real Compose stack with the PostgreSQL acceptance suite, including restarts; and Flutter analysis, tests and an Android debug build.
- Jobs have timeouts and read-only permissions, generate throwaway credentials, and cancel outdated runs. See [CI.md](CI.md).

### 2026-10-25 to 2026-10-31: Android phone testing

- Ran the debug app on a physical Android phone over USB, using `adb reverse` to reach the local API. Added `scripts/run-phone.ps1` to check the API and phone and set up port forwarding before each launch, because a dropped USB connection silently broke forwarding.
- Tested by hand against the simulator: sign-in, live readings, ping commands and their acknowledgments, changing the reporting interval, rejecting invalid intervals, navigation and refresh with history kept, sign-out and sign-in, and a device going offline and coming back online.

### 2026-10-23: First real-stack acceptance run

- Ran the full system for the first time with Docker Compose, PostgreSQL 17 and Nginx. Added a script that sets up a local demo admin account and simulated device (credentials stay in ignored files), and an end-to-end acceptance suite.
- The acceptance suite passed all nine test groups, covering:
  - health checks, migrations and proxies
  - sign-in, roles and device ownership
  - device token privacy
  - telemetry storage and duplicate readings
  - per-owner live updates
  - command idempotency, execution and acknowledgment
  - the real simulator
  - API and database restarts without data loss
  - command retries and timeouts, offline/online transitions, and cascading deletes
- A Flutter test against the real backend also passed for sign-in, device list and history, live readings, and a ping acknowledged by the simulator.

### 2026-10-18: Flutter app restructured as MVVM with Provider

- Split every screen into a view (layout only) and a view model (state and actions), with repositories for data access and services for HTTP, WebSocket and Bluetooth. See [MOBILE_ARCHITECTURE.md](MOBILE_ARCHITECTURE.md).
- Timers, subscriptions and Bluetooth operations are cleaned up when their screen closes. Signing out or an expired session removes all signed-in screens.
- 14 Flutter tests pass and analysis is clean. They cover viewer restrictions, command retry IDs, ordering of live and historical readings, work finishing after a screen closes, and provisioning cleanup.

### 2026-10-18: Mobile app, commands and Bluetooth provisioning

- Added the Flutter app: sign-in, fleet list, device detail with live readings, commands with status tracking, and Bluetooth provisioning.
- Provisioning uses a documented custom Bluetooth service and encrypts Wi-Fi credentials with AES-256-GCM, using a per-device setup key printed on the device. See [BLE_PROTOCOL.md](BLE_PROTOCOL.md).
- Added the command queue (migration 003): ping and set reporting interval. Devices poll for commands; each command is delivered at most three times, 10 seconds apart, within a 60-second deadline, and client request IDs prevent duplicates. See [COMMANDS.md](COMMANDS.md).
- Pinned Bluetooth and permission plugin versions that build with Android SDK 36. The Android debug build succeeds. iOS needs macOS and hasn't been built.

### 2026-10-17: Web dashboard

- Added the React + Vite dashboard: sign-in and sign-up, fleet overview, device registry, live activity, SVG charts with date filters, and admin dialogs for managing devices. Demo mode runs entirely in the browser with generated data.
- Added `GET /auth/me`, a Docker image for the dashboard, and an Nginx proxy for the API and WebSocket.
- 11 dashboard tests pass. See [DASHBOARD.md](DASHBOARD.md).

### 2026-10-17: Telemetry and live updates

- Devices send readings over HTTP using their device token. Each reading has a message ID, so retries are stored only once. The reading and the device's online status are saved together, and live updates go out only after the save commits.
- Devices are marked offline after 60 seconds without readings. The WebSocket endpoint authenticates in the first message, only sends a user events for their own devices, and limits session counts and message sizes.
- Added the device simulator (keeps message IDs across retries, can simulate disconnects), a reconnecting stream watcher, and numbered database migrations protected by a lock. See [TELEMETRY.md](TELEMETRY.md).
- 23 tests pass, including real local HTTP and WebSocket tests and a simulator test.

### 2026-10-17: Backend foundation

- NestJS API with sign-up and sign-in, admin and viewer roles, device create/list/update/delete, a database health check, scrypt password hashing, one-time device tokens stored only as hashes, input validation, and rate limiting.
- New accounts are always viewers; admin can only be granted in the database. Roles are re-read on every request, so changes take effect immediately.
- 9 tests pass, written before the implementation.

## Known limits

- Single API instance only: live updates are kept in memory, so multiple instances would need a shared message bus.
- Device lists return the newest 100 devices (no pagination yet), and history queries return at most 1,000 readings.
- No refresh tokens, password recovery or email verification yet.
- No performance measurements have been taken.

## Documentation policy

Each milestone updates the API reference, setup instructions, architecture decisions, test results, known limits and this log. Record what was tested and how, including failures and anything not yet verified. Never invent performance, coverage or deployment figures.
