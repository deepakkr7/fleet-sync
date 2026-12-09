# Flutter mobile app

Threshold alerts are available from the device detail screen. Owning admins configure low-battery/high-temperature rules; viewers read active alerts and history. The screen follows MVVM + Provider and refreshes every five seconds. See [ALERTS.md](ALERTS.md) for simulator testing and [MOBILE_ARCHITECTURE.md](MOBILE_ARCHITECTURE.md) for layer ownership. Background push notifications are not implemented.

Implemented source in `apps/mobile` for Android and iOS. Includes login, owner-scoped device list, live readings, reconnect/resync, admin command submission and status, BLE scan/connect, encrypted Wi-Fi/device credential transfer, recovery display, and backend-online confirmation. Uses Material 3 with the FleetSync teal theme.

## Setup

Code follows **MVVM + Provider**. See [the architecture and contribution guide](MOBILE_ARCHITECTURE.md) for folder responsibilities, dependency injection, state ownership, cleanup, and the feature-development workflow.

The development machine has Flutter 3.44.6 / Dart 3.12.2 and Android SDK 36. Flutter doctor reports some Android SDK licenses unaccepted and no Android/iOS device attached. iOS builds require macOS/Xcode.

```powershell
cd apps/mobile
flutter pub get
flutter analyze
flutter test
flutter run --dart-define=API_URL=https://your-api.example.com
```

Create users in the web dashboard and promote admins using `SETUP.md`. API origin can also be entered on the login screen. No password/token is saved on disk. Session expiry or HTTP 401 returns to login and closes the fleet stream.

For Android emulator-only local development:

```powershell
flutter run --dart-define=API_URL=http://10.0.2.2:3000 --dart-define=ALLOW_INSECURE_API=true
```

HTTP is permitted only when the explicit flag is enabled in a non-release build. The Android debug manifest allows cleartext; production uses HTTPS. Android emulator `10.0.2.2` is not reachable by an ESP32. Hardware setup needs an API origin reachable by both phone and device, normally an HTTPS development server. Compose currently binds to host loopback; exposing a LAN server and firewall configuration is a separate environment setup step.

Android manifests declare nearby-device BLE permissions and legacy location permissions (through Android 11). The app requests permissions before scanning and reports Bluetooth-not-ready errors. iOS declares Bluetooth and local-network purpose strings; physical permission flows remain untested. Background monitoring is not implemented.

## Flows

1. Login -> fleet list. The shared live connection updates status; pull-to-refresh reconciles registry. Reconnect reloads registry and selected device history.
2. Tap a device -> latest reading in the last hour plus command history. History truncation is visible. This screen shows numeric readings; charts remain on the web dashboard.
3. Admins can send ping or set a reporting interval (1–3600 seconds). Uncertain HTTP submission retries reuse the same UUID. Command status refreshes every 5 seconds while detail is open. Viewers can inspect but cannot send.
4. Add device -> scan for the FleetSync service -> choose a peripheral -> enter name, Wi-Fi settings, and its printed setup key -> register -> encrypted BLE transfer -> await device acceptance -> await backend online status.

Provisioning requires firmware that implements [BLE_PROTOCOL.md](BLE_PROTOCOL.md). A generic ESP32 will not work without that firmware. The app retains registration on BLE retry and offers recovery credentials; see the protocol's limitations before hardware testing.

## Validation

Update 2026-10-23: the opt-in `test_backend/backend_smoke_test.dart` passed against the real local API/PostgreSQL stack and simulator. It verifies Flutter repository login, device/history decoding, authenticated live telemetry, and command acknowledgment. All 14 ordinary mobile tests also pass, and analysis is clean. See [LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md). Physical phone UI/BLE and iOS checks below remain pending.

Flutter analysis and encryption/login tests run locally. Android debug build status is recorded in `PROGRESS.md`. The host repository test does not replace phone UI end-to-end testing. There is no physical BLE run or iOS build yet. Remaining acceptance work:

- Complete Android SDK/license setup, connect a phone, and run the app.
- Verify permission denial, Bluetooth off, scan timeout, wrong setup key, disconnect during transfer, rejected credentials, and successful setup.
- Verify login expiry while viewing details/provisioning and that credentials are cleared on exit.
- Repeat the verified simulator command flows through the actual phone UI.
- Build/test iOS on macOS with a physical BLE device.

Verified artifact: `flutter build apk --debug --no-pub` succeeded after the MVVM + Provider refactor on 2026-10-18. APK: `apps/mobile/build/app/outputs/flutter-apk/app-debug.apk` (repository-relative). Final analysis is clean and all 14 mobile tests pass. This debug APK requires an HTTPS API address; for emulator HTTP testing, rebuild/run with the explicit debug flags above. It has not been installed or exercised on a phone.

On Windows the Android project disables Kotlin incremental compilation and uses the in-process compiler because Pub's cache on `C:` and this project on `E:` otherwise fail relative-path cache generation. This trades incremental build speed for reliable cross-drive compilation.

Dependencies: `flutter_reactive_ble` 5.5.0, its native `reactive_ble_mobile` 5.5.0 implementation, `permission_handler` 11.3.1, and `cryptography`. Newer versions required an Android 37 target that the local SDK manager installed with an incompatible target name. The root Android Gradle file raises the pinned BLE library's compile SDK from 33 to 36 to satisfy Flutter's AndroidX dependencies, without modifying the shared Pub cache. Re-evaluate these pins/override when upgrading Flutter/Android tooling. The BLE plugin currently emits a future Kotlin Gradle migration warning. Release signing still uses the generated development configuration and must be configured before distribution.

HTTP/WebSocket use Dart's `dart:io`; the app targets Android/iOS, not Flutter web. Reference package documentation: https://pub.dev/packages/flutter_reactive_ble and https://pub.dev/packages/cryptography .
