# Running the verified local stack

## Current setup

Verified on 2026-10-23 with Docker Desktop 4.95.0, Engine 29.8.2, Compose 5.6.0, and PostgreSQL 17. All published ports bind to loopback.

- Dashboard: http://127.0.0.1:8080
- API health: http://127.0.0.1:3000/health
- PostgreSQL: `localhost:5432`, database/user `fleetsync` (local development credentials from Compose).
- Data persists in `fleetsync_postgres_data`. `docker compose down` preserves it; do not use `down -v` unless intentionally deleting local data.

The ignored `.env` contains a generated JWT secret. The demo admin's login is stored under `WATCH_EMAIL` and `WATCH_PASSWORD`; its device credentials are `SIM_DEVICE_ID` and `SIM_DEVICE_TOKEN`. Never copy credentials into documentation, commits, or screenshots.

## Start and stop

From the repository root:

```powershell
docker compose up --build -d
docker compose ps
npm run setup:demo
npm run simulate
```

Keep the simulator terminal running for live readings and command acknowledgments; Ctrl+C stops it. The device becomes offline roughly 60–75 seconds after its last new reading. `setup:demo` creates/reuses the local account and device, promotes that account to admin, and saves credentials without printing them. It never resets an existing password. Open the dashboard and sign in using the values in `.env`.

If the terminal was open when Docker was installed, restart it to refresh PATH. For this machine's per-user installation, the current PowerShell session can use:

```powershell
$env:PATH = "$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin;" + $env:PATH
```

Docker's credential helper also needs that directory on PATH when pulling images. This project does not change global PATH settings.

## Repeatable acceptance checks

```powershell
npm run test:acceptance
# Optional restart/durability checks (use Node directly to preserve the flag):
node --env-file=.env scripts/acceptance.mjs --restart
```

Run against the local development stack. The suite creates temporary users/devices, checks PostgreSQL rows and HTTP/WebSocket behavior, runs a temporary simulator, and removes its own records in `finally`. Abrupt termination may leave accounts whose emails start with `acceptance-`; inspect before removing them. `--restart` briefly interrupts the local API and database. Do not run acceptance suites concurrently. Real retry/offline timers make a full run take around 1–2 minutes.

Nine groups pass with restart checks enabled: health/migrations/proxies; auth/roles/registry; telemetry/deduplication/stream isolation; command execution/idempotency; simulator/history; restart/reconnect/durability; leases/retries/timeouts; offline/online transitions; deletion cascades.

## Flutter against the real backend

`npm run setup:demo` writes ignored `apps/mobile/.env.acceptance.json`. With the simulator running:

```powershell
cd apps/mobile
flutter test test_backend/backend_smoke_test.dart --dart-define-from-file=.env.acceptance.json --dart-define=ALLOW_INSECURE_API=true
```

This opt-in host test verifies actual Flutter repositories for login, device/history decoding, authenticated live readings, and command acknowledgments. It is separate from ordinary `flutter test` and does not prove phone UI, Android permissions, or BLE interoperability.

An Android emulator can use `http://10.0.2.2:3000` with `ALLOW_INSECURE_API=true` in a debug build. Physical-phone access requires a separate HTTPS/LAN setup or USB port forwarding; `localhost` on a phone refers to the phone itself. This milestone leaves Compose bound to loopback.

## Physical Android phone over USB

For repeatable launches, run `./scripts/run-phone.ps1 -DeviceId <serial>` from the repository root. It checks API health and phone authorization, restores USB forwarding, and launches Flutter with both required debug defines. Use `adb devices` to find the serial. `-CheckOnly` checks connectivity and restores forwarding without launching Flutter. Run the script again after USB reconnection; an ordinary IDE rerun may omit both the forwarding setup and the API defines.

On 2026-10-25, the debug app was built, installed, and launched on the connected CPH2381 phone with USB forwarding. From `apps/mobile`, use:

```powershell
& "$env:LOCALAPPDATA\Android\sdk\platform-tools\adb.exe" reverse tcp:3000 tcp:3000
flutter run --debug --dart-define=API_URL=http://127.0.0.1:3000 --dart-define=ALLOW_INSECURE_API=true
```

If multiple devices are connected, select the same phone with `adb -s <serial>` and `flutter run -d <serial>`. Keep USB connected and restore forwarding after reconnecting or rebooting. The login form defaults to `http://127.0.0.1:3000`; use the account created in the web dashboard. HTTP is enabled only for this debug build. Installation/launch and forwarding were verified; successful phone login and BLE operation still require validation.

## Remaining verification

### Phone-test simulator

A separate simulator was registered for the newly created phone-testing account on 2026-10-25. Its credentials are stored only in ignored `.env.phone`. Restart it from the repository root with `node --env-file=.env.phone scripts/simulator.mjs`. It sends readings every five seconds with command polling enabled and random disconnections disabled. After an account is promoted to admin, sign out and back in on Flutter to refresh its cached role, then refresh the fleet list. Keep USB forwarding active for phone access.

As of 2026-10-31, the user confirmed phone login, live readings, ping acknowledgments, reporting-interval changes/validation, refresh/navigation, sign-out/sign-in, and offline-to-online transitions with the simulator. These are user-observed results. Physical ESP32 firmware/BLE provisioning and iOS remain unverified. Browser automation was unavailable during the backend acceptance run; dashboard build/unit tests, HTTP serving, REST proxy, and WebSocket proxy were checked. No production deployment or release signing was performed.
