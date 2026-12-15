# Local development

How to run the full FleetSync stack on your machine, run the acceptance tests, and connect the Flutter app to it.

## Services

Docker Compose starts three services. All ports bind to loopback only.

| Service | Address |
| --- | --- |
| Dashboard (Nginx) | http://127.0.0.1:8080 |
| API | http://127.0.0.1:3000 (health check at `/health`) |
| PostgreSQL 17 | `localhost:5432`, database and user `fleetsync` |

The database credentials in `compose.yaml` are for local development only. Data is kept in the `fleetsync_postgres_data` volume: `docker compose down` keeps it, while `docker compose down -v` deletes it.

## Start the stack

From the repository root, after copying `.env.example` to `.env` and setting `JWT_SECRET`:

```powershell
docker compose up --build -d
docker compose ps
npm run setup:demo
npm run simulate
```

`setup:demo` creates (or reuses) a local admin account and a simulated device, and saves their credentials to `.env` without printing them:

- `WATCH_EMAIL` and `WATCH_PASSWORD`: the dashboard login
- `SIM_DEVICE_ID` and `SIM_DEVICE_TOKEN`: the simulated device

It never resets an existing password. Keep credentials out of docs, commits and screenshots.

Leave `npm run simulate` running for live readings and command acknowledgments; stop it with Ctrl+C. The device shows as offline 60–75 seconds after its last reading.

If `docker` isn't found right after installing Docker Desktop, open a new terminal so it picks up the updated PATH.

## Acceptance tests

With the stack running:

```powershell
npm run test:acceptance
npm run test:alerts
```

To also test API and database restarts, call Node directly (npm drops the flag):

```powershell
node --env-file=.env scripts/acceptance.mjs --restart
```

The suites create temporary users and devices, check PostgreSQL rows and HTTP/WebSocket behaviour, run a temporary simulator, and delete their own records when they finish. If a run is killed partway, it may leave accounts whose emails start with `acceptance-`; check them before deleting. `--restart` briefly stops the local API and database. Don't run suites at the same time. Retry and offline timers are real, so a full run takes 1–2 minutes.

The main suite has nine groups:

- health, migrations and proxies
- sign-in, roles and registry
- telemetry, duplicate readings and stream isolation
- command execution and idempotency
- simulator and history
- restart, reconnect and durability
- command leases, retries and timeouts
- offline/online transitions
- cascading deletes

## Flutter against the local backend

`npm run setup:demo` also writes `apps/mobile/.env.acceptance.json` (ignored by git). With the simulator running:

```powershell
cd apps/mobile
flutter test test_backend/backend_smoke_test.dart --dart-define-from-file=.env.acceptance.json --dart-define=ALLOW_INSECURE_API=true
```

This tests the app's real data layer against the running API: sign-in, device list and history, live readings, and a ping acknowledged by the simulator. It is separate from the normal `flutter test` run and doesn't cover the UI, Android permissions or Bluetooth.

Plain HTTP is only allowed in debug builds with `ALLOW_INSECURE_API=true`.

### Android emulator

Use `http://10.0.2.2:3000` as the API URL. On an emulator, that address points to your computer's `localhost`.

### Physical Android phone over USB

On a phone, `localhost` means the phone itself. Forward the API port over USB instead:

```powershell
./scripts/run-phone.ps1 -DeviceId <serial>
```

Find the serial with `adb devices`. The script:

1. checks that the API is healthy and the phone is authorized
2. forwards port 3000 with `adb reverse`
3. launches the debug app with the right API settings

Add `-CheckOnly` to restore forwarding without launching the app. Run the script again after reconnecting or rebooting the phone, because forwarding is lost then. A plain IDE run skips both the forwarding and the API settings.

To do the same by hand from `apps/mobile`:

```powershell
adb reverse tcp:3000 tcp:3000
flutter run --debug --dart-define=API_URL=http://127.0.0.1:3000 --dart-define=ALLOW_INSECURE_API=true
```

With more than one device connected, add `-s <serial>` to `adb` and `-d <serial>` to `flutter run`.

The login screen defaults to `http://127.0.0.1:3000`. If you promote an account to admin while signed in, sign out and back in on the phone to pick up the new role.

### A second simulated device

To simulate a device for another account, create the device from the dashboard as that account's admin. Put its ID and token in a separate ignored env file, such as `.env.phone`, then run:

```powershell
node --env-file=.env.phone scripts/simulator.mjs
```

For stable manual testing, set `SIM_DISCONNECT_RATE=0` in that file to turn off random disconnects, and keep `SIM_COMMANDS=1` so the device answers commands. To test threshold alerts, set `SIM_PROFILE=alerts`. The device then cycles through healthy, out-of-range and recovered readings (see [ALERTS.md](ALERTS.md)).
