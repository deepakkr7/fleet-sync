# FleetSync

A real-time device data platform with a Flutter mobile app and web dashboard.

## Current stage

Backend, telemetry, React dashboard, and Flutter mobile source are implemented. Mobile includes login, live readings, commands, threshold alerts, and encrypted BLE provisioning. The user confirmed simulator-backed phone acceptance including offline/reconnection. Threshold alerts passed real PostgreSQL/simulator tests; their phone screen passed user-confirmed acceptance. Physical BLE/firmware and iOS remain unverified. See [local setup](docs/LOCAL_DEVELOPMENT.md) and [threshold alert setup, architecture and testing](docs/ALERTS.md). Web alert controls are implemented; push notifications remain future work.

## Local setup

Requirements: Node.js 22.13 or newer and Docker Desktop with Compose. Copy `.env.example` to `.env`, then replace `JWT_SECRET` with a random secret. Generate one with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
docker compose up --build
```

API: http://localhost:3000. Check `GET /health` for database connectivity. Compose credentials are for local development only.

Dashboard in Compose: http://localhost:8080. For a dashboard-only preview, run `npm run web:dev`, open http://127.0.0.1:5173, and choose **Explore demo**. See [dashboard setup and verification](docs/DASHBOARD.md).

For host development, start only PostgreSQL, then:

```powershell
docker compose up -d db
npm ci
npm run build
npm run migrate
npm run dev
```

## Checks

The [CI workflow](.github/workflows/ci.yml) checks backend/dashboard builds and tests, real PostgreSQL acceptance, and Flutter/Android. It is prepared locally; hosted execution begins after this repository is connected to GitHub. See [CI setup and limitations](docs/CI.md). No ESP32 is required for these software checks.

```powershell
npm test
npm run typecheck
npm run web:test
npm run web:build
```

See [setup and manual checks](docs/SETUP.md), [API contract](docs/API.md), [architecture and decisions](docs/ARCHITECTURE.md), and [roadmap and progress](docs/PROGRESS.md). Update these alongside every feature.

Mobile: [Flutter setup](docs/MOBILE.md), [MVVM + Provider architecture](docs/MOBILE_ARCHITECTURE.md), [command lifecycle](docs/COMMANDS.md), and [BLE firmware contract](docs/BLE_PROTOCOL.md). Run `flutter analyze` and `flutter test` from `apps/mobile` for mobile checks.

## Run the telemetry demo

Follow [the telemetry walkthrough](docs/TELEMETRY.md) to create a device, configure the simulator, and watch live readings. With credentials configured in `.env`, run in separate terminals:

```powershell
npm run stream:watch
npm run simulate
```

The watcher authenticates again and reconnects with exponential backoff after a dropped connection. The simulator retries failed readings and can simulate device disconnects. Run `npm run test:acceptance` for the separate PostgreSQL-backed suite; use the direct Node restart command in [local development](docs/LOCAL_DEVELOPMENT.md) to verify restart durability.
