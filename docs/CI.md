# Continuous integration

`.github/workflows/ci.yml` defines three independent checks on pushes, pull requests, and manual dispatch. It runs on disposable Ubuntu 24.04 GitHub-hosted runners. It does not require an ESP32, phone, Firebase account, deployment secrets, or signing credentials.

| Check | Required behavior |
| --- | --- |
| Backend and dashboard | Install the Node lockfile, type-check the API, run backend/simulator and React tests, and compile the dashboard. |
| PostgreSQL acceptance | Generate temporary local configuration, build the actual Compose stack, await API and proxy health, run all nine acceptance groups including restarts and the threshold-alert simulator suite, then remove CI containers and volumes. |
| Flutter and Android | Use Flutter 3.44.6 and Java 21, enforce the Pub lockfile, check Dart formatting, analyze/test, and compile a debug APK using Android SDK 36. |

The workflow uses Node 22 to match the API Docker image. Android NDK 28.2.13676358 matches the pinned Flutter SDK. Keep these choices aligned when upgrading the project. The BLE library's existing Gradle compatibility settings remain in force. The debug build uses the default HTTPS API configuration, without personal credentials or the phone-only HTTP debug defines.

## Activate when GitHub is connected

Commit the workflow together with the acceptance scripts, `package.json`, and mobile backend test directory referenced by it. Those files must exist in the same pushed revision. Push to the future GitHub repository with Actions enabled. No remote is created or code uploaded by this milestone.

After the first successful hosted run, configure branch protection to require **Backend and dashboard**, **PostgreSQL acceptance**, and **Flutter and Android**. Do not add a passing CI badge until a real hosted run succeeds. The workflow has read-only repository permissions and disables persisted checkout credentials; it does not deploy, publish artifacts, or modify the repository. Newer runs cancel obsolete runs on the same ref.

## Local checks

From the root: `npm test`, `npm run typecheck`, `npm run web:test`, and `npm run web:build`.

With the updated stack running, `npm run test:alerts` verifies threshold lifecycle and the actual deterministic simulator using disposable records. See [ALERTS.md](ALERTS.md).

With the local stack running: `node --env-file=.env scripts/acceptance.mjs --restart`. This deliberately restarts the local API/database; use it outside active manual phone testing. Never copy CI's volume-removal step into a local setup you want to preserve.

From `apps/mobile`: `flutter pub get --enforce-lockfile`, `dart format --output=none --set-exit-if-changed lib test test_backend`, `flutter analyze`, `flutter test`, and `flutter build apk --debug --no-pub`.

The live Flutter repository smoke test remains opt-in: it requires the local demo account and running simulator described in `LOCAL_DEVELOPMENT.md`. CI's ordinary Flutter suite does not require these credentials. Hardware BLE, iOS, production signing, and deployment are separate milestones.

## Failure diagnosis

Each job has a timeout. Compose failures print bounded container logs before cleanup. Check migration/API startup errors, occupied ports, or image downloads first. Android failures should be checked against the pinned Flutter, SDK, NDK, and Java versions. Formatting checks never rewrite files; run `dart format` locally to fix differences.

Workflow action inputs follow the upstream documentation for [checkout](https://github.com/actions/checkout), [setup-node](https://github.com/actions/setup-node), [setup-java](https://github.com/actions/setup-java), and [flutter-action](https://github.com/subosito/flutter-action). Hosted execution still needs verification after GitHub is connected; local checks are not evidence of a green GitHub Actions run.
