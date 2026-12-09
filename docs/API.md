# API contract: backend and telemetry

Base URL: `http://localhost:3000`. Request bodies are JSON. Protected endpoints require `Authorization: Bearer <access_token>`. Unknown body fields are rejected.

| Method | Route | Body / result | Access |
| --- | --- | --- | --- |
| GET | /health | `{ "status": "ok" }` after database check | Public |
| POST | /auth/register | `{ "email": "you@example.com", "password": "a-long-password" }`; returns id, email, viewer role | Public |
| POST | /auth/login | Same credentials; returns access_token, token_type, expires_in | Public |
| GET | /auth/me | Authenticated user id and current role | User JWT |
| GET | /devices | Up to 100 owned devices, newest first | Signed in |
| POST | /devices | `{ "name": "Lab ESP32" }`; returns device and one-time token | Admin |
| PATCH | /devices/:id | `{ "name": "New name" }`; returns updated device | Owning admin |
| DELETE | /devices/:id | Returns `{ "deleted": true }` | Owning admin |
| GET | /devices/:id/alerts | Rules, active episodes, latest 100 resolved episodes and truncation flag | Owning user |
| PUT | /devices/:id/alerts/rules/:metric | `{ "threshold": 20, "enabled": true }`; metric battery/temperature | Owning admin |

Passwords: 12–128 characters. Names: 1–100 characters and at least one non-whitespace character. IDs: UUIDs. Emails are stored lowercase. Persist the device token securely during provisioning; list and update responses never return it.

Errors: 400 invalid input, 401 missing/invalid/expired credentials, 403 viewer mutation, 404 missing or unowned device, 409 duplicate email, 429 request limit. NestJS returns JSON error responses. Registration and login currently use Nest's default POST status, 201.

## Device telemetry ingestion

Threshold alert contracts and episode semantics are specified in [ALERTS.md](ALERTS.md). Alert state commits atomically with newly accepted telemetry.

`POST /devices/:id/telemetry` uses the **device's one-time token**, not a user JWT, in `Authorization: Bearer <device_token>`.

```json
{
  "message_id": "de305d54-75b4-431b-adb2-eb6b9e546014",
  "ts": "2026-10-17T07:00:00.000Z",
  "battery": 80,
  "temperature": 24.5,
  "status": "ok"
}
```

Use the current timestamp when trying this example. Requirements: UUID message ID, ISO timestamp with timezone, battery 0–100 (%), temperature -100–200 (Celsius), and status `ok`, `warning`, or `error`. Timestamp must be within the past 31 days or at most 5 minutes ahead. Unknown fields and numeric strings are rejected.

Success: HTTP 202, `{ "accepted": true, "duplicate": false }`. Repeat a message ID for the same device: HTTP 202, `{ "accepted": true, "duplicate": true }`. The first payload wins: later payloads with that ID are ignored, including changes in readings. Duplicates neither broadcast nor update liveness. Each distinct reading is committed atomically with the device's online status and server receipt time before broadcasting.

Invalid device/token pairs return 401. Ingestion allows 600 requests/minute per source IP (shared by devices using that IP); other HTTP routes retain 30/minute per IP. This is a development limit, not a measured capacity guarantee.

## Historical data

`GET /devices/:id/telemetry?from=<ISO>&to=<ISO>&limit=100` requires a user JWT and device ownership. Both viewer and admin owners can read. Default range is the 24 hours ending at `to` (now if omitted). Range must be ordered and at most 31 days. Limit: 1–1000, default 100.

Response: `{ "items": [...], "truncated": false, "from": "...", "to": "..." }`. Each item contains device_id, message_id, ts, battery, temperature, status, and received_at. Items are sorted by device timestamp then message ID. `truncated: true` means narrow the range or raise the limit; cursor pagination is not implemented. Missing or unowned devices return 404. Deleting a device also deletes its telemetry.

## WebSocket stream

Connect to `ws://localhost:3000/stream` (standard WebSocket, not Socket.IO). Within 5 seconds, send a text frame:

```json
{ "type": "auth", "token": "<user access_token>" }
```

Successful authentication returns `{ "type": "ready" }`. Tokens are not accepted in query strings. Only the authenticated owner's device events are delivered. The socket closes when the JWT expires. Reconnect with a new token; refresh tokens are not implemented, so the demo watcher logs in again.

Frames:

```json
{ "type": "telemetry", "data": { "device_id": "...", "message_id": "...", "ts": "...", "battery": 80, "temperature": 24.5, "status": "ok", "received_at": "..." } }
```

```json
{ "type": "device_status", "data": { "device_id": "...", "status": "online", "last_seen_at": "..." } }
```

Connectivity status (`online`/`offline`) differs from the reading's operational status (`ok`/`warning`/`error`). Devices become online on a new accepted reading and offline after 60 seconds without one; the sweep runs every 15 seconds, so normally detection takes 60–75 seconds. Status events are transitions, not emitted on every reading.

Close codes: 4401 authentication failure/expiry; 4408 slow consumer (more than 1 MiB queued). Server heartbeat uses WebSocket ping/pong every 30 seconds. Limit: 1000 total socket sessions per API process, including unauthenticated sessions. The stream has no replay, snapshot, or guaranteed delivery: fetch `/devices` and history after connecting/reconnecting to reconcile gaps. Database writes remain durable if delivery fails. REST device rename/delete actions currently emit no stream event.

## Device commands

Command endpoints are implemented; see [COMMANDS.md](COMMANDS.md) for complete payloads and lifecycle.

| Method | Route | Authentication |
| --- | --- | --- |
| POST | /devices/:id/commands | Owning admin JWT |
| GET | /devices/:id/commands | Owner JWT |
| GET | /devices/:id/commands/pending | Device token |
| POST | /devices/:id/commands/:command/ack | Device token |

Types: `ping` and `set_interval` (1–3600 seconds). Create requires a UUID `request_id` for idempotent retries. Commands are polled rather than streamed; WebSocket event types remain unchanged.
