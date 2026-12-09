# Telemetry walkthrough

## Prepare

1. Copy `.env.example` to `.env` if you have not already. Set a random `JWT_SECRET` and start `docker compose up --build`. With a host API, run `npm run build`, `npm run migrate`, then `npm run dev` against your PostgreSQL instance.
2. Register a user, promote that user to admin using [setup instructions](SETUP.md), and log in.
3. Create a device with the user's bearer JWT. Save the returned `id` and one-time `token` in `.env` as `SIM_DEVICE_ID` and `SIM_DEVICE_TOKEN`.
4. Set `WATCH_EMAIL` and `WATCH_PASSWORD` to the same owner account. Keep `.env` private.

The simulator token is a device credential. The stream watcher uses the owner's user login; these are different credentials.

## Watch and send

In terminal one:

```powershell
npm run stream:watch
```

Wait for `Stream: connected`. In terminal two:

```powershell
npm run simulate
```

You should see telemetry frames and an initial online transition. Ctrl+C stops either client. After stopping the simulator, an offline transition should appear within about 60–75 seconds of its last new reading. The default simulator has a 5% chance per iteration to pause for 75 seconds to demonstrate disconnects; set `SIM_DISCONNECT_RATE=0` for steady readings.

Settings:

| Variable | Default | Meaning |
| --- | --- | --- |
| API_URL | http://localhost:3000 | API address; watcher derives ws/wss URL |
| SIM_DEVICE_ID | required for single-device mode | Registered UUID |
| SIM_DEVICE_TOKEN | required for single-device mode | One-time device token |
| SIM_INTERVAL_MS | 5000 | Delay between readings; at least 1000 ms |
| SIM_DISCONNECT_RATE | 0.05 | Probability per iteration of a 75-second pause; 0–1 |
| SIM_COMMANDS | unset/off; example .env enables 1 | Poll/execute/ack commands every 3 seconds when set to 1 |
| SIM_DEVICES_FILE | unset | JSON array of 1–100 device credentials; overrides single-device variables |
| WATCH_EMAIL / WATCH_PASSWORD | required for watcher | Registered owner login |

For multiple devices, create each as the same owner and put their credentials in `devices.local.json`:

```json
[
  { "id": "<first device UUID>", "token": "<first device token>" },
  { "id": "<second device UUID>", "token": "<second device token>" }
]
```

Set `SIM_DEVICES_FILE=devices.local.json`. This filename is ignored by Git. Keep any differently named credential file out of version control too. All devices on one IP share the ingestion throttle; increase `SIM_INTERVAL_MS` as device count grows (100 devices require at least 10 seconds between readings, with extra margin recommended).

The simulator retries network errors, HTTP 429, and server errors up to five attempts with exponential delays; retries reuse the payload and message ID. Other HTTP errors stop the simulator. Readings exhausted after retries are dropped with a warning; there is no persistent offline queue. This is a development simulator, not a measured load generator.

## PostgreSQL-backed acceptance checks

The repeatable suite passed against the local Docker stack on 2026-10-23, including real persistence, duplicate protection, stream owner isolation, offline detection, reconnect, restart durability, truncation, and cascade deletion. See [LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md) for commands and evidence. The checklist below also covers additional manual variations, such as explicit date-range selection.

1. Start the full stack and run both clients. Confirm a new reading appears in the watcher and `GET /devices/:id/telemetry` using the owner JWT.
2. Send exactly the same payload twice. Expect the second response to say `duplicate: true`, one database row, and no second stream event. Reusing the ID with changed values also retains the first reading.
3. Send a mismatched device token. Expect 401 and no stored row.
4. Query history with another user's JWT. Expect 404. Connect that user to `/stream`; confirm they receive none of the owner's events.
5. Stop the simulator. Expect an offline transition after 60–75 seconds, then online after resuming it.
6. Restart the API while the clients run. Confirm watcher backoff/reconnection, simulator retries, preserved history, and no duplicate inserts. A single retry sequence may abandon a reading if the outage is too long.
7. Restart Compose again and confirm migration 002 is not reapplied and existing rows remain.
8. Test a narrow date range and limit=1; when more data exists, expect `truncated: true`.
9. Delete a test device; confirm its telemetry is removed by the foreign-key cascade.

WebSockets have no replay. A dashboard must refetch current devices and recent history when it connects or reconnects. The CLI watcher prints only live events and does not backfill.
