# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Repository guidelines (structure, style, commit/PR, security) live in @AGENTS.md; Flutter rules in `apps/mobile/AGENTS.md`. Workflow expectations from `CODEX.md`: plan first, write/update the failing test before the change (red → green → refactor), keep scope tight, add no dependencies the standard library or existing code can cover, and stop to evaluate if an existing test regresses.

## Commands

Node 22.13+ (scripts use `node --env-file=.env`, so `.env` must exist for anything touching the DB/API). Run from the repo root.

- Backend: `npm run build`, `npm run typecheck`, `npm test` (builds, then runs `node --test dist/test/*.test.js scripts/*.test.mjs`).
- Single backend test: `npm run build; node --test dist/test/alerts.test.js` — tests run from compiled `dist/`, so always rebuild first. Simulator/script tests run directly: `node --test scripts/simulator-readings.test.mjs`.
- `npm run dev` watches compiled `dist/src/main.js`, not TypeScript — rebuild after edits.
- Dashboard: `npm run web:dev` (Vite, http://127.0.0.1:5173, has an "Explore demo" browser-local mode), `npm run web:test`, `npm run web:build`, `npm run web:typecheck`. Single test: `npx vitest run --config apps/web/vitest.config.ts apps/web/src/Alerts.test.tsx`.
- Mobile (from `apps/mobile`): `flutter pub get`, `dart format lib test test_backend` (CI fails on unformatted code), `flutter analyze`, `flutter test`, single file `flutter test test/alerts_test.dart`.
- Full stack: `docker compose up --build -d` (API :3000, dashboard/Nginx :8080, Postgres :5432, all loopback). `npm run setup:demo` creates/reuses a demo admin + device and writes credentials into `.env` (and `apps/mobile/.env.acceptance.json`) without printing them. `npm run simulate` sends readings and acks commands; `npm run stream:watch` tails the WebSocket.
- Real-PostgreSQL acceptance (needs the running stack; don't run concurrently; ~1–2 min): `npm run test:acceptance`, `node --env-file=.env scripts/acceptance.mjs --restart` (restarts API/DB), `npm run test:alerts`. Flutter backend smoke test: see `docs/LOCAL_DEVELOPMENT.md`.
- Physical Android phone: `./scripts/run-phone.ps1 -DeviceId <serial>` (sets up `adb reverse` and the required `API_URL`/`ALLOW_INSECURE_API` dart-defines).

CI (`.github/workflows/ci.yml`) mirrors this: node job (typecheck, test, web:test, web:build), Compose + acceptance job, Flutter 3.44.6 analyze/test/APK job.

## Architecture

Data flow: device or `scripts/simulator.mjs` → HTTP ingestion → NestJS → PostgreSQL; NestJS → WebSocket (`ws`) → React dashboard and Flutter app; Flutter → BLE → ESP32 provisioning (firmware not in repo). MQTT and push notifications are not implemented.

**API (`apps/api/src`)** — one NestJS `AppModule` in `app.ts` that also holds the auth/devices/health controllers. Feature files: `telemetry.ts`, `commands.ts`, `stream.ts`, `alerts/` (policy+DTO, controller, service). No ORM: raw parameterized SQL via the shared `Database` pool provider.
- Auth: 15-min HS256 JWTs; `AuthGuard` re-reads the user's role from the DB on every request. Registration always creates `viewer`; admin is granted only in the DB. Mutations call `requireAdmin`, and every device query is scoped by `owner_id` — preserve both.
- Device tokens are returned once at creation; only SHA-256 hashes are stored and verified at ingestion.
- Telemetry: typed columns (battery/temperature/status), primary key `(device_id, message_id)` for idempotent retries (first write wins). Ingestion locks the device row, commits reading + liveness together, and evaluates alerts inside the same transaction; WebSocket events publish only after commit. Offline = 60 s without readings, swept every 15 s.
- WebSocket auth happens in the first frame (never tokens in URLs). Events are process-local/best effort — single API replica only; clients must refetch REST state on reconnect.
- Commands: PostgreSQL-backed queue (ping, reporting interval) with leases, max 3 deliveries, 60 s deadline; client request IDs deduplicate submissions. Command status is polled, not streamed.
- Alerts: rules + episodes in migration 004; DB enforces one active episode per device/metric; per-rule device-time watermarks reject stale transitions. Both clients poll durable snapshots.
- Migrations: `migrate.ts` takes an advisory lock, runs repeatable `schema.sql`, then each `migrations/NNN_*.sql` once (tracked in `schema_migrations`, each in a transaction). Add a new numbered file; never edit an applied one.

**Dashboard (`apps/web/src`)** — React 19 SPA with its own tsconfig/vite/vitest configs. `api.ts` is the shared authenticated transport; `demo.ts` is an explicit demo adapter (never silently substitute samples for failed real calls). JWT kept in memory only. Charts are hand-rolled SVG (`Chart.tsx`). Dev uses Vite's REST/WS proxy; Compose uses Nginx — same-origin, no CORS.

**Mobile (`apps/mobile/lib`)** — MVVM + Provider: `views` → `view_models` → `data/repositories` → `data/services` (HTTP, WebSocket, BLE), typed `models`, wiring/route-scoped providers in `app/`. BLE provisioning uses a custom GATT service with AES-256-GCM (`core/provisioning_codec.dart`; contract in `docs/BLE_PROTOCOL.md`). Insecure HTTP requires the `ALLOW_INSECURE_API` debug define.

## Documentation and verification claims

Feature changes must update the affected docs (`docs/API.md`, `ARCHITECTURE.md`, feature docs such as `ALERTS.md`) and `docs/PROGRESS.md`. Be explicit about what was verified and how: unit tests with doubles ≠ real PostgreSQL acceptance ≠ phone/BLE/hardware validation. Physical ESP32/BLE, iOS, and hosted CI are currently unverified; don't claim production readiness or measured performance.
