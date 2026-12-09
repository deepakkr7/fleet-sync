# Threshold alerts

## Scope and behavior

The API, Flutter app and web dashboard support per-device **low battery** and **high temperature** alerts. No ESP32 is required. Rules are opt-in; existing devices start without rules. Owning admins configure them; owning viewers can read them. Push/background notifications, email, acknowledgment, hysteresis and cooldowns remain future work.

## Web dashboard

Overview shows threshold rules, active alerts and history for the selected device. Admins edit thresholds and enabled state, then save each metric separately. Viewers have read-only access. Both web and mobile use the same persisted state and refresh every five seconds. Draft inputs stay local until saved; a changed server rule updates the form. Demo mode does not simulate alert persistence and explicitly requires an API connection.

`alerts-model.ts` defines typed contracts; `api.ts` implements authenticated transport including session-expiry handling; `Alerts.tsx` owns polling and isolated form state. Dashboard keys the panel by device so late responses cannot cross selections. Polling is canceled on unmount, never overlaps itself or starts during saving, and stale pre-save responses are discarded. Failed requests display errors instead of inventing empty results. Web tests cover viewer access, admin writes, load failures and device-switch races. Run `npm run web:test` and `npm run web:build`.

| Metric | Allowed threshold | Opens an alert | Recovers |
| --- | --- | --- | --- |
| `battery` | 0–100 percent | value < threshold | value >= threshold |
| `temperature` | -100–200 °C | value > threshold | value <= threshold |

One active episode exists per device/metric. Sustained breaches preserve the original trigger value/time rather than creating repeated alerts. Recovery closes the episode; a later breach opens a new one. Offline status does not resolve it. Values oscillating across a boundary can produce multiple episodes.

Only newly accepted telemetry is evaluated. Duplicate message IDs have no side effects. Each rule tracks its latest evaluated device timestamp, including while disabled. Older or equal timestamps still enter telemetry history but cannot alter alerts. A device clock ahead of real time can defer evaluation until newer timestamps arrive (ingestion permits up to five minutes ahead).

Changing threshold/enabled state closes an active episode with `configuration_changed`; unchanged PUT retries preserve it. Configuration does not replay old telemetry. Evaluation resumes on the next reading newer than that rule's watermark. A new rule has no watermark and starts with its next accepted reading. Disabling a rule keeps its history. Deleting a device cascades through rules and alerts.

## Architecture

- `apps/api/src/alerts/alert-policy.ts`: DTO validation, metric bounds and pure comparison policy.
- `alerts.controller.ts`: authenticated HTTP boundary.
- `alerts.service.ts`: owner-scoped snapshots, admin configuration and transactional evaluation.
- `migrations/004_alerts.sql`: rules, durable episodes and a partial unique index enforcing one active episode.
- Telemetry holds the device lock and evaluates through `AlertsService` before commit. Configuration uses the same lock. Failures roll back telemetry, liveness and alerts together. No alert WebSocket event was added.
- Flutter: `AlertsPage` → `AlertsViewModel` → `AlertsRepository` → existing `AuthRepository`/`ApiService`. Immutable models decode at the repository boundary. `AppRoutes` owns the Provider-scoped view model. Its five-second timer refreshes snapshots, guards overlapping requests and discards stale/disposed results. Authentication expiry removes protected routes.

## API contract

Both routes require a user JWT, never a device token.

`PUT /devices/:id/alerts/rules/:metric`, owning admin only:

```json
{ "threshold": 20, "enabled": true }
```

Metric is `battery` or `temperature`. Both fields are required. Numeric strings, null/non-finite values and unknown fields are rejected. Success: HTTP 200 `{ "saved": true }`. Errors: 400 validation, 401 authentication, 403 non-admin mutation, 404 missing/unowned device, 429 rate limit. PUT is idempotent for unchanged settings.

`GET /devices/:id/alerts`, owning viewer or admin:

```json
{ "rules": [], "active": [], "history": [], "truncated": false }
```

Rules contain `device_id`, `metric`, `threshold`, `enabled`, `last_evaluated_at` and `updated_at`. Alert rows contain `id`, `device_id`, `metric`, `threshold`, trigger `value`, device `triggered_at`, server `created_at`, nullable server `resolved_at` and nullable `resolution` (`recovered` or `configuration_changed`). `active` includes all active episodes (at most two); `history` includes the latest 100 resolved episodes ordered by creation time/id. `truncated` applies only to history. One database statement reads a consistent snapshot. No retention purge or history pagination yet.

## Test on the phone

1. Start the updated stack: `docker compose up --build -d`. API startup applies migration 004 once, retaining existing accounts/devices.
2. Rebuild/launch using `scripts/run-phone.ps1 -DeviceId <adb-serial>` (see [local setup](LOCAL_DEVELOPMENT.md)). This restores USB forwarding and supplies the debug API address.
3. Sign in as the owning admin, open the simulated device, then **Threshold alerts**. Configure battery **20**, temperature **35**, both enabled.
4. Stop any existing simulator for this same device first. Keep one publisher per device so random readings do not interfere. In PowerShell, using the existing ignored `.env.phone`:

```powershell
$env:SIM_PROFILE = 'alerts'
$env:SIM_INTERVAL_MS = '5000'
$env:SIM_DISCONNECT_RATE = '0'
$env:SIM_COMMANDS = '0'
node --env-file=.env.phone scripts/simulator.mjs
```

The repeating 12-reading cycle sends three healthy readings (80%, 25 °C), six breach readings (10%, 45 °C), then three healthy readings. At five-second intervals, alerts open around 15 seconds and recover around 45 seconds. The phone polls every five seconds. Active alerts should remain exactly two during the breach; recovery moves them to history. Each cycle adds two episodes. Ctrl+C stops this simulator. Remove those four session variables or open a new terminal to restore defaults. Existing environment variables override env-file values.

Also test disabling an active rule, saving unchanged settings, invalid thresholds, viewer access, and reopening the screen after disconnection. Persistent state should reload. Background notifications are not part of this milestone.

## Automated verification

- `npm test`: backend policy/authorization/transaction regressions, simulator profile and existing suites.
- `npm run test:alerts`: opt-in real local PostgreSQL/API test. Creates/removes temporary users/devices; verifies validation, ownership, roles, concurrent duplicates, out-of-order samples, boundaries, recovery, idempotent configuration, disable/re-enable, and the actual simulator process. Requires the updated Compose stack and loopback `DATABASE_URL` in `.env`.
- `npm run test:acceptance`: broader integration suite, updated to expect migration 004.
- From `apps/mobile`: `flutter analyze`, `flutter test`, `flutter build apk --debug`.

GitHub CI runs alert acceptance after its existing PostgreSQL suite. Results and remaining physical-phone verification are recorded in [PROGRESS.md](PROGRESS.md).
