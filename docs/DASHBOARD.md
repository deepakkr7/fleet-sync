# React dashboard

Source: `apps/web`. Features: signup/login, fleet counts, searchable device registry, status filters, admin create/rename/delete, temperature/battery charts, date filters, and live activity.

## Run

```powershell
npm ci
npm run web:dev
```

Open http://127.0.0.1:5173 and choose **Explore demo** to try the UI without a backend. Demo data is explicitly labelled, generated every five seconds, and reset on sign-out/reload. It makes no API calls. Added sample devices remain offline; demo tokens cannot authenticate real hardware.

For real data, run PostgreSQL and the API per the README. The development server proxies `/api/*` to `http://127.0.0.1:3000/*` and `/stream` to the API WebSocket endpoint. Keep the API on port 3000 or adjust `vite.config.ts`. Sign in with the device owner's account and run the simulator from the telemetry walkthrough.

New registrations are viewers. Promote admins using `SETUP.md`, then sign out/in to refresh the UI role. The backend independently checks current permissions on every protected request.

## Use

- Fleet overview: select a device, then choose temperature or battery. Live mode follows the last hour. Apply range uses local date/time inputs, converted to UTC for API queries. The Live button returns to live mode.
- Registry: search names, filter status, or select a device to open its chart. Counts reflect the API's maximum 100-device registry result.
- Add device: save the returned ID and one-time token before closing the dialog. Credentials are not retained in browser storage.
- Rename/delete: admin-only controls. Delete requires explicit confirmation and removes telemetry permanently.
- Activity: up to 50 live events from the current session, not a durable audit log.
- Refresh: reconciles registry and selected history; use it for changes made in other clients because registry mutations have no WebSocket event.

History and live readings are merged by message ID, sorted by timestamp, and restricted to the selected device/range. Late responses for a previous selection are discarded. Reconnect refetches registry and history while preserving readings received during the request. Charts retain up to 1,000 readings; a truncation warning asks users to narrow incomplete ranges. A shared live buffer retains 2,000 recent messages.

## Sessions

JWTs remain in React memory. Reload/sign-out clears the session. Passwords are not saved. The app returns to login at token expiry (15 minutes) or HTTP 401; it does not silently log in with a stored password. While the session is valid, stream reconnection uses the existing backoff helper. `GET /auth/me` returns the current ID and role for UI permissions. Backend guards remain authoritative.

## Build and test

```powershell
npm run web:test
npm run web:typecheck
npm run web:build
npm test
```

Frontend output: `apps/web/dist`. Root `npm run build` and `npm test` still target the backend. Run both suites after shared changes.

Compose now includes a web service at http://localhost:8080. `Dockerfile.web` builds the SPA; Nginx proxies REST and WebSockets to `api:3000`. Run `docker compose up --build`. The acceptance suite checks the Nginx REST and WebSocket proxies locally and in CI.

The proxy currently shares one rate-limit IP across dashboard users. Trusted proxy configuration, shared throttling, HTTPS, and hosting remain deployment work.

## Verification and limits

11 frontend tests cover data merging/isolation/bounds, viewer controls, search, stale responses, reconnect refresh, credential display, delete confirmation, invalid login, and demo entry. The 24 backend tests also pass. Tests use API/database doubles and do not establish PostgreSQL-backed end-to-end correctness.

Browser inspection at the available compact viewport verified login, demo entry, live updates, battery switching, search, and responsive navigation. Sign-out was moved to the top bar after inspection so it remains accessible when the sidebar profile is hidden.

Full-stack acceptance still required:

1. Log in against PostgreSQL; confirm viewer restrictions and admin CRUD.
2. Create a device, save its token, start the simulator, and observe chart/status updates.
3. Stop/resume the simulator; observe offline/online transitions.
4. Restart the API; verify reconnection and history reconciliation without duplicate points.
5. Switch devices rapidly and verify no history leaks across selections.
6. Test empty, invalid, and truncated date ranges.
7. Wait for token expiry and verify login returns and the socket closes.
8. Verify desktop and narrow-phone layouts plus keyboard dialog focus on the deployment browser.

Design uses React/TypeScript/Vite and local SVG charts for the two fixed metrics. Google Fonts have system-font fallbacks. Demo mutations affect only in-memory sample data.
