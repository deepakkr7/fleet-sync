# FleetSync

[![CI](https://github.com/deepakkr7/fleet-sync/actions/workflows/ci.yml/badge.svg)](https://github.com/deepakkr7/fleet-sync/actions/workflows/ci.yml)

FleetSync is a real-time monitoring platform for connected devices such as battery-powered sensors. Devices report telemetry to a NestJS API. A React dashboard and a Flutter mobile app show live readings and history, send commands to devices, and raise threshold alerts. The mobile app can also provision new devices over Bluetooth with encrypted credentials.

![FleetSync dashboard in demo mode](docs/images/dashboard.png)

## Features

- **Live telemetry**: devices post battery, temperature and status readings. Clients receive them over WebSocket and see devices go offline after 60 seconds of silence.
- **History and charts**: time-range queries with charts on web and mobile.
- **Device commands**: ping a device or change its reporting interval. A PostgreSQL-backed queue retries delivery and tracks acknowledgments, and duplicate submissions are safely ignored.
- **Threshold alerts**: per-device low-battery and high-temperature rules, with active alerts and recovery history.
- **Roles and ownership**: JWT sign-in with admin and viewer roles. Every device is scoped to its owner.
- **Bluetooth provisioning**: the mobile app sends Wi-Fi and server settings to a new device over BLE, encrypted with AES-256-GCM.
- **Device simulator**: a script that behaves like real hardware, so the whole system runs without a physical device.

## Tech stack

| Area | Technology |
| --- | --- |
| API | TypeScript, NestJS 11, `ws` WebSockets, PostgreSQL 17 with raw parameterized SQL |
| Web dashboard | React 19, Vite, hand-built SVG charts |
| Mobile | Flutter (Android and iOS source), MVVM with Provider |
| Infrastructure | Docker Compose, Nginx, GitHub Actions |
| Testing | Node test runner, Vitest and React Testing Library, Flutter tests, real-PostgreSQL acceptance suites |

## How it works

```
Device or simulator ──HTTP──▶ NestJS API ──▶ PostgreSQL
                                  │
                                  └──WebSocket──▶ React dashboard, Flutter app
Flutter app ──Bluetooth──▶ device provisioning
```

Each reading is stored once, even if a device retries. The reading, the device's online status and any alert changes are saved in a single transaction, and live updates are sent only after it commits. See [architecture and design decisions](docs/ARCHITECTURE.md).

## Run it locally

Requirements: Node.js 22.13+ and Docker with Compose.

**Try the dashboard without a backend:**

```powershell
npm ci
npm run web:dev
```

Open http://127.0.0.1:5173 and choose **Explore demo**.

**Run the full stack:**

```powershell
Copy-Item .env.example .env   # then set JWT_SECRET to a random value
docker compose up --build -d
npm ci
npm run setup:demo            # creates a local admin account and a simulated device
npm run simulate              # streams readings from the simulated device
```

Open the dashboard at http://localhost:8080 and sign in with the account that `setup:demo` saved in `.env`. The API health check is at http://localhost:3000/health.

**Mobile app:** see [Flutter setup](docs/MOBILE.md).

## Tests

```powershell
npm test                 # API and simulator tests
npm run web:test         # dashboard tests
npm run test:acceptance  # end-to-end against real PostgreSQL (stack must be running)
```

From `apps/mobile`, run `flutter analyze` and `flutter test`. CI runs all of these on every push, including the PostgreSQL acceptance suite and an Android build. See [CI](docs/CI.md).

## Project status

Working end to end with the simulator on web and Android. Not yet done: ESP32 firmware and testing Bluetooth provisioning on real hardware, an iOS build, push notifications and production deployment. The [roadmap and engineering log](docs/PROGRESS.md) has the details.

## Documentation

[API reference](docs/API.md) · [Architecture](docs/ARCHITECTURE.md) · [Telemetry](docs/TELEMETRY.md) · [Commands](docs/COMMANDS.md) · [Alerts](docs/ALERTS.md) · [BLE protocol](docs/BLE_PROTOCOL.md) · [Mobile architecture](docs/MOBILE_ARCHITECTURE.md) · [Local development](docs/LOCAL_DEVELOPMENT.md)
