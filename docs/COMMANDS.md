# Device commands

Implemented 2026-10-18. Apply migration `003_commands.sql` with `npm run build` and `npm run migrate` before using these endpoints. Compose applies migrations at API startup.

## User API

All routes are scoped to an owned device. User routes use a user JWT. Device routes use the one-time device token.

| Method | Route | Authentication | Purpose |
| --- | --- | --- | --- |
| POST | /devices/:id/commands | Owning admin JWT | Enqueue a command |
| GET | /devices/:id/commands | Owner JWT, either role | Latest 100 commands |
| GET | /devices/:id/commands/pending | Device token | Claim at most one command |
| POST | /devices/:id/commands/:command/ack | Device token | Acknowledge execution |

Create body:

```json
{ "request_id": "de305d54-75b4-431b-adb2-eb6b9e546014", "type": "ping" }
```

```json
{ "request_id": "de305d54-75b4-431b-adb2-eb6b9e546015", "type": "set_interval", "interval_seconds": 10 }
```

`request_id` is a client-generated UUID. Reuse it when retrying an uncertain HTTP result: the same device/request/payload returns the existing command. A changed payload with that ID returns 409. `set_interval` requires an integer between 1 and 3600; ping rejects an interval. No arbitrary shell commands or unvalidated payloads are supported.

Create returns the command row (201): id, device_id, request_id, type, payload, status, attempts, created_at, expires_at, next_attempt_at, acked_at. The queue allows up to 100 active commands per device; overflow returns 409. Device deletion cascades to commands.

## Delivery and acknowledgment

Poll returns `[]` or one command row. Execution uses `type` and `payload`. Acknowledgment body is `{ "success": true }` or `{ "success": false }`. It returns the terminal row (201). Repeating the same acknowledgment is idempotent; conflicting or late acknowledgments return 409, and a missing/unowned command returns 404.

Lifecycle: `pending -> delivered -> acked` or `failed`. Polling marks delivered and increments attempts. Delivery becomes eligible again after 10 seconds. A maximum of 3 deliveries is allowed; after the last delivery's 10-second acknowledgment window, it becomes `timeout`. All commands expire after 60 seconds regardless of polling frequency. Expiration is materialized when polling, listing, acknowledging, or enqueueing for that device; no background delivery worker is required.

The device row is locked during creation/poll/ack transactions so competing pollers cannot claim the same lease simultaneously. Acknowledgments only apply to delivered commands. Terminal transitions commit even when the API rejects a late ack. Delivery is at least once: device firmware must persist executed command IDs/results before acknowledgment to avoid repeating side effects after network failure or reboot. Supported commands are idempotent assignments/probes; arbitrary non-idempotent control needs stronger execution semantics. Strict command ordering is not guaranteed across retry windows.

These commands are displayed/polled in Flutter. They do not add a new WebSocket event type or web-dashboard controls. User command-list limit is 120 requests/minute per IP; device poll/ack limits are 600 per route/minute per IP.

## Simulator

Set `SIM_COMMANDS=1` in `.env` and run `npm run simulate`. It polls independently every 3 seconds, acknowledges ping, and applies reporting intervals. It pauses polling during simulated disconnects. Set `SIM_DISCONNECT_RATE=0` for a steady command demo.

The simulator caches the latest 1,000 executed IDs in memory, so it re-acks redeliveries without reapplying them. This cache resets on restart; firmware must use durable storage. Interval changes affect the next sleep cycle, not an already-running sleep. Intervals over 60 seconds can make the device appear offline between readings because the existing liveness threshold is fixed at 60 seconds; use shorter intervals for the demo.

## Acceptance checks

1. Create an admin-owned device, start its simulator with command support, send ping, and see `acked` in Flutter or GET commands.
2. Send `set_interval=10` and observe subsequent telemetry spacing.
3. Repeat a request ID; verify one queue entry. Change its payload; expect 409.
4. Drop acknowledgments; observe at most 3 deliveries and then timeout. Stop polling; query after 60 seconds and expect timeout.
5. Verify viewer creation is forbidden, another owner cannot list, and a device token cannot acknowledge another device's commands.

Tests use database doubles; these PostgreSQL-backed acceptance checks remain pending.
