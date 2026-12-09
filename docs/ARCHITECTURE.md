# Architecture and decisions

## Intended architecture

### Software verification: 2026-10-31

GitHub Actions configuration separates backend/dashboard, Compose/PostgreSQL acceptance, and Flutter/Android into independent jobs. The integration job generates disposable credentials, waits for health endpoints, verifies restart durability, and removes only its isolated CI resources. The Android job pins Flutter 3.44.6 and Java 21, installs matching SDK/NDK components, and compiles a debug build. Read-only repository permissions and no deployment/publishing steps keep this milestone focused on verification. Hosted execution remains unverified until GitHub is connected; see [CI.md](CI.md).

ESP32 or simulator -> HTTP/MQTT ingestion -> NestJS -> PostgreSQL.
NestJS -> WebSocket -> React dashboard and Flutter.
Flutter -> BLE -> ESP32 provisioning.

Authentication, device registry, HTTP telemetry ingestion, historical reads, owner-scoped WebSocket events, React dashboard, Flutter mobile source, command queue, and persisted threshold alerts with Flutter controls are implemented. MQTT, push notifications, ESP32 firmware, and physical provisioning verification remain pending.

### Threshold alerts: 2026-10-31

The alert domain has separate policy/DTO, controller and service files under `apps/api/src/alerts`; it shares the existing application database provider. Migration 004 stores rules and episodes. Telemetry and configuration serialize on the same device lock; alert evaluation runs inside the ingestion transaction, and PostgreSQL enforces one active episode per device/metric. Per-rule device-time watermarks reject stale transitions. Unchanged configuration retries preserve episodes. The phone polls durable snapshots through a dedicated MVVM + Provider feature; no new live event protocol or dependency is needed. See [ALERTS.md](ALERTS.md).

## Decisions: 2026-10-17

- Use NestJS and TypeScript as specified in the brief. Keep one backend application until domain complexity warrants more modules.
- Use parameterized SQL through `pg`, with no ORM, to make database behavior explicit and minimize dependencies.
- Use Node's asynchronous scrypt with random salts for passwords.
- Sign 15-minute HS256 JWTs with issuer and audience validation. Read the user's current role from PostgreSQL on each authenticated request so role changes take effect immediately.
- Public registration always creates viewers. A database operator grants admin privileges; request bodies cannot select roles.
- Device access is owner-scoped. An admin can mutate their own devices; viewers can read their own devices. Sharing and per-device grants need a later schema change.
- Return device tokens once at creation; retain only SHA-256 hashes. Future telemetry ingestion must verify these hashes.
- Use strict DTO validation and a basic in-memory request throttle (30 requests per minute per IP). Shared rate limiting and proxy configuration are deployment work.
- Keep the repeatable initial schema for compatibility with stage one. Subsequent numbered SQL files run once via `schema_migrations`, each in a transaction. A PostgreSQL advisory lock serializes migration runners.

## Current limits

Web threshold alerts use a typed client contract, the shared authenticated API transport, and a dedicated React feature with isolated draft forms. Dashboard selection scopes polling through keyed components; request revisions and effect cleanup guard stale completions. Both clients read the same durable episode state; no new WebSocket protocol is required. Phone alert acceptance was confirmed by the user on 2026-11-01.

Device lists return the newest 100 records; pagination is pending. History queries return at most 1000 readings and report truncation. No refresh tokens, password recovery, email verification, or distributed rate limiter yet. The dashboard uses same-origin proxies rather than cross-origin access. Do not claim production readiness or measured performance.

## Dashboard decisions: 2026-10-17

- React + Vite SPA in `apps/web`, with a separate TypeScript config. Keep existing backend commands stable; add `web:*` commands.
- Use small local SVG charts for the two fixed metrics; no chart library dependency needed yet.
- Keep user JWTs in memory and require sign-in after expiration/reload. Never store the password for automatic reconnection.
- Share the standard WebSocket reconnect helper. Reconcile registry/history after connection; deduplicate history/live data and discard stale device-selection responses.
- Provide an explicit browser-local demo adapter with generated data, rather than silently replacing failed real API calls with samples.
- Development uses Vite's REST/WebSocket proxy; Compose uses an Nginx web service. Multi-user proxy-aware rate limiting and HTTPS remain deployment work.
- Server authorization is authoritative. The current-user endpoint supplies the role to hide unavailable controls, but cannot grant permissions.
- Native accessible form controls, labelled dialogs with focus management, responsive navigation, and visible request/truncation errors support the main workflows.

References: https://react.dev/reference/react/useEffect and https://vite.dev/config/server-options .

## Telemetry decisions: 2026-10-17

- Start with HTTP ingestion to allow testing without an MQTT broker. Authenticate each request against the device ID and hashed credential.
- Store one battery/temperature/status snapshot per message. This deliberately uses typed columns instead of the brief's generic metric/value rows: the initial metric set is fixed, and one row keeps ingestion and duplicate handling simple. Add a versioned migration when arbitrary metrics are needed.
- Use `(device_id,message_id)` as the primary key for safe retries. The first reading wins; duplicate requests are acknowledged without repeating side effects.
- Lock the device row during ingestion and commit telemetry plus liveness together. Publish only after commit. Server receipt time drives liveness; device time drives chart ordering.
- Use a 60-second offline threshold and a 15-second database sweep. A process-local flag prevents overlapping sweeps. A database outage logs a generic error and retries on the next interval.
- Use `ws` for standard WebSockets. Authenticate in the first frame to support browsers without placing tokens in URLs. Close expired sessions and bound input frames, queued output, and session counts.
- Resolve the owner at ingestion; do not trust any client-supplied owner ID. A socket is bound to the authenticated owner for its lifetime. Account removal is checked at connection time, not continuously; ownership transfer is not supported yet.
- Live events are best effort and process-local. A single API replica is the supported deployment. Multiple replicas need a shared event bus; reliable event recovery needs an outbox/replay design. Reconnect clients must refetch history and current state.
- The demo client uses exponential backoff with jitter (about 1–30 seconds), reauthenticates on reconnect, and stops on explicit close. The simulator preserves message IDs during up to five delivery attempts and does not log tokens.
- Offline and online transitions can be delivered close together around the threshold. Consumers should reconcile current state from REST on reconnect; strict event ordering/versioning is future work.

## Mobile and command decisions: 2026-10-18

- Flutter follows MVVM with Provider. Widgets render state and handle presentation; view models own screen workflows; repositories own data access; services isolate HTTP/WebSocket/BLE. Typed models cross the data/presentation boundary. Provider scopes own cleanup, and the authenticated navigator is removed on session invalidation. See [the mobile architecture guide](MOBILE_ARCHITECTURE.md).
- Add Flutter Android/iOS source under `apps/mobile`. Use Dart HTTP/WebSocket clients and in-memory JWT sessions. Production requires HTTPS; local HTTP requires an explicit debug flag.
- Keep command operations bounded to ping and reporting-interval assignment. PostgreSQL owns the queue and state; device polling uses leases, at most 3 deliveries, a 10-second retry delay, and a 60-second overall deadline.
- Use client request IDs to deduplicate command submission. Device firmware must persist execution IDs/results because delivery is at least once. The simulator uses an in-memory bounded execution cache for development.
- Keep command status out of WebSocket events for now; Flutter polls command history while a detail screen is open. No breaking event-union changes for the web dashboard.
- BLE provisioning uses a documented custom GATT service and AES-256-GCM envelope with a device-specific printed setup key. Credential acceptance and backend connectivity are separate checks. A matching ESP32 firmware implementation is still required.
- Retain successful device registration during a BLE retry. Registration response loss remains ambiguous because create-device has no idempotent token-recovery contract; users must inspect/remove orphan registrations.
- Do not claim a working hardware demo based on crypto/widget tests. Native build, firmware interoperability, and real PostgreSQL flows have distinct validation requirements.

## References

NestJS authentication and guard concepts: https://docs.nestjs.com/security/authentication and https://docs.nestjs.com/guards . Implementation uses `@nestjs/jwt` explicitly.

WebSocket lifecycle and heartbeat examples: https://github.com/websockets/ws . PostgreSQL conflict/returning behavior: https://www.postgresql.org/docs/current/sql-insert.html .
