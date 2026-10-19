# FleetSync mobile

Flutter Android/iOS client for login, device monitoring, BLE provisioning, and command status.

See [mobile setup](../../docs/MOBILE.md), [BLE firmware contract](../../docs/BLE_PROTOCOL.md), and [command API](../../docs/COMMANDS.md).

```powershell
flutter pub get
flutter analyze
flutter test
flutter run --dart-define=API_URL=https://your-api.example.com
```

For emulator development only, use `--dart-define=API_URL=http://10.0.2.2:3000 --dart-define=ALLOW_INSECURE_API=true`. Physical provisioning needs an API reachable by both phone and ESP32, plus firmware implementing the documented protocol. App tests do not replace hardware validation.
