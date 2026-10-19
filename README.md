# FleetSync

A real-time device data platform with a Flutter mobile app and web dashboard.

## Current stage

Backend, telemetry, React dashboard, and Flutter mobile source are implemented. Mobile includes login, live readings, commands, and an encrypted BLE provisioning flow. Commands support device polling, acknowledgments, retries, and timeouts. A Node simulator and labelled browser-local web demo are included. Physical BLE/firmware interoperability and PostgreSQL-backed end-to-end checks remain pending; alerts are planned.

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

The watcher authenticates again and reconnects with exponential backoff after a dropped connection. The simulator retries failed readings and can simulate device disconnects. PostgreSQL/Compose startup must still be verified on a Docker-enabled machine; automated tests currently use database doubles.
