# Setup and verification

The local Docker/PostgreSQL acceptance milestone passed on 2026-10-23. See [LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md) for the running URLs, demo-account setup, repeatable real-backend tests, and remaining hardware checks. The older unit-test notes below describe earlier milestones.

## Environment

- `DATABASE_URL`: required PostgreSQL connection URL.
- `JWT_SECRET`: required random secret of at least 32 characters; example placeholder is rejected at startup.
- `PORT`: defaults to 3000.

Host commands load `.env` through Node's `--env-file` option. Docker Compose injects environment variables. Keep `.env` out of source control.

## First admin

Register normally, then promote that account explicitly in the local database:

```powershell
docker compose exec db psql -U fleetsync -d fleetsync
```

Inside psql:

```sql
UPDATE users SET role = 'admin' WHERE email = 'you@example.com';
\q
```

Login to obtain a bearer token. This manual bootstrap avoids a public admin signup path.

## Manual acceptance checks

1. Start Compose and call `GET /health`; expect 200.
2. Register an account; expect viewer. Repeat; expect 409.
3. Login with the correct password; expect a token. Wrong password; expect 401.
4. List devices without a token; expect 401.
5. Create a device as viewer; expect 403.
6. Promote the account, create a device, and save its token. List devices and confirm the token is absent.
7. Rename and delete the device. A second deletion should return 404.
8. With another admin account, attempt to rename the first account's device; expect 404.
9. Send an unexpected `role` field to signup; expect 400.

## Data and troubleshooting

Compose stores PostgreSQL data in `postgres_data`. Stop with `docker compose down`; this preserves the volume. Port conflicts require changing port mappings and the host database URL. Connection failures: check `docker compose logs db api`. The schema migration runs before the container starts the API.

Automated unit tests cover password and role/token primitives plus controller behavior using database doubles. These do not establish PostgreSQL-backed end-to-end correctness.

Stage two adds real HTTP/WebSocket tests and a simulator process test. These open loopback ports and need an environment that permits local socket connections. Database queries in those tests are replaced with doubles, so PostgreSQL-backed end-to-end checks remain pending. Run `npm test` and `npm run typecheck`; there are 23 automated tests at this stage.

When upgrading an existing stage-one database, run `npm run build` and `npm run migrate` before starting the API. Container startup applies migrations automatically. Migration `002_telemetry.sql` adds telemetry without replacing existing users or devices. Once applied, do not edit migration files: add the next numbered migration.

See [telemetry walkthrough](TELEMETRY.md) for simulator configuration, streaming, and database-backed manual acceptance checks.

The development watcher watches compiled JavaScript. After editing TypeScript, run `npm run build` again, or run `npx tsc --watch` in a second terminal.
