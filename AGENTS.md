# Repository Guidelines

## Project Structure & Module Organization

- `apps/api/src`: NestJS API, PostgreSQL schema, and numbered SQL migrations; tests live in `apps/api/test`.
- `apps/web/src`: React/Vite dashboard, styles, and colocated tests.
- `apps/mobile/lib`: Flutter app; tests are in `apps/mobile/test`, with native resources under `android` and `ios`.
- `scripts`: telemetry simulator, command worker, stream utilities, and tests.
- `docs`: setup, API contracts, architecture, and milestone evidence. `compose.yaml` defines PostgreSQL, API, and dashboard services.

## Build, Test, and Development Commands

Run from the repository root unless specified:

- `npm ci`: install locked Node dependencies.
- `npm run build` / `npm run typecheck`: compile/check backend TypeScript.
- `npm test`: build and run backend/simulator tests.
- `npm run migrate`: apply database migrations after building.
- `npm run dev`: watch compiled backend JavaScript; rebuild after TypeScript edits.
- `npm run web:dev`: start Vite; `npm run web:test` and `npm run web:build` test/build the dashboard.
- `docker compose up --build`: start the full local stack using `.env`.
- From `apps/mobile`: `flutter pub get`, `dart format lib test`, `flutter analyze`, and `flutter test`; `flutter build apk --debug` builds Android.

## Coding Style & Architecture

Use two-space indentation and match surrounding TypeScript style, including single quotes and semicolons. Keep strict types; use PascalCase for classes/components and camelCase for functions/variables. Dart filenames use `snake_case.dart`; format with `dart format` and follow `flutter_lints`.

Flutter must follow **MVVM + Provider**: views render, view models manage state/actions, repositories access data, and services handle transport. Follow `apps/mobile/AGENTS.md`. Keep dependencies minimal and changes focused. Add numbered migrations; never rewrite applied migrations.

## Testing Guidelines

Use Node's test runner (`*.test.ts`, `*.test.mjs`), Vitest/React Testing Library (`*.test.tsx`), and Flutter tests (`*_test.dart`). Write regression tests before behavior changes. No coverage percentage is enforced; cover changed behavior and failure paths. Distinguish doubles from real PostgreSQL/BLE verification.

## Commit & Pull Request Guidelines

History currently contains only the initial baseline; no formal commit convention exists. Use concise, action-oriented summaries. PRs should explain behavior changes, link relevant issues, list verification and limitations, and include screenshots for UI changes. Update affected docs and `docs/PROGRESS.md`.

## Security & Configuration

Copy `.env.example` to `.env`; set a random `JWT_SECRET`. Never commit credentials or device tokens. Preserve owner/admin authorization, parameterized SQL, and command retry IDs. Keep generated files and build outputs ignored.
