# Flutter architecture: MVVM + Provider

Decision date: 2026-10-18. All Flutter development follows MVVM with Provider for dependency injection and state management. The refactor covers login, fleet, device details/commands, and BLE provisioning.

## Source layout

Threshold alerts (2026-10-31) add `models/alert_models.dart`, `data/repositories/alerts_repository.dart`, `view_models/alerts_view_model.dart` and `views/alerts_page.dart`. The device page links to an `AppRoutes`-owned ChangeNotifierProvider. The view only renders state and collects settings; the view model validates edits, saves through the repository and polls every five seconds. The repository decodes API data and reuses authenticated transport. Polls cannot overlap or overwrite a newer save, and disposal cancels polling/ignores late responses. See [ALERTS.md](ALERTS.md) for behavior and verification.

```text
apps/mobile/lib/
  main.dart                      App entry point
  app/
    app.dart                     Composition root and authentication boundary
    routes.dart                  Route-scoped Provider creation
  models/
    fleet_models.dart            Immutable device, reading, command, history,
                                 registration, and live-event values
    nearby_device.dart           Bluetooth discovery value without plugin types
  views/                         Widgets, controllers, forms, navigation
  view_models/                   Screen state and user actions (ChangeNotifier)
  data/
    repositories/                Session, fleet data, provisioning abstractions
    services/                    HTTP, WebSocket, native BLE operations
  core/                          Shared API failure and encryption codec
```

Dependency direction:

```text
View -> ViewModel -> Repository -> Service
           |             |
           +-- Models ---+
App composition root creates and connects these dependencies.
```

Views do not call HTTP/WebSocket/BLE, decode responses, own polling timers, or construct repositories. Services do not import views, view models, or repositories. Repositories translate transport JSON/plugin types to typed models. The provisioning payload and command request remain wire maps inside the workflow/data boundary; widgets never construct them.

## Responsibilities

| Component | Responsibility |
| --- | --- |
| AuthViewModel | Login busy/error state, session changes, sign-out action |
| FleetViewModel | Fleet state, refresh generation, live status reconciliation |
| DeviceViewModel | Latest reading, history reconciliation, command validation/retry ID, polling |
| ProvisionViewModel | Scan state, selection, registration reuse, encrypted transfer workflow, online confirmation, recovery state |
| AuthRepository | In-memory credentials, login/current-user calls, expiry timer, HTTP 401 invalidation |
| FleetRepository | Device/history/command endpoints, typed results/events, shared live connection |
| ProvisioningRepository | Testable permission/discovery/transfer/disposal contract |
| BleProvisioningRepository | Adapts the BLE service to that contract |
| ApiService / FleetStream / BleProvisioner | Transport, reconnect/framing, native BLE and permissions |

Use `context.watch` for rendering and `context.read` for actions. UI-local `TextEditingController`, form validation messages, dialogs, and navigation remain in views. View-model actions also validate business rules such as administrator command access and reporting intervals. The server remains authoritative for authorization.

## Ownership and cleanup

- The root `ChangeNotifierProvider` creates/disposes AuthViewModel, which owns its current and pending AuthRepository.
- An authenticated `Provider<FleetRepository>` owns the shared WebSocket connection. Sign-out/expiry replaces the authenticated subtree and navigator, removing every protected route, including a provisioning route with a back-navigation guard.
- Each screen has a `ChangeNotifierProvider`. Device disposal cancels polling and live subscriptions. Fleet disposal cancels its subscriptions. Repository disposal closes the shared stream.
- Provisioning disposal cancels scanning and any active BLE transfer, then discards recovery credentials. Password/setup-key controllers clear on device acceptance and dispose on exit. Credentials are never persisted or logged.
- BaseViewModel ignores notifications after disposal; workflows also check activity before starting follow-up operations. Already-sent HTTP mutations cannot be undone by closing a screen. Registration response loss is still ambiguous; the existing backend has no registration idempotency/token-recovery contract.

## Adding a feature

1. Define immutable values in `models` and endpoint/transport operations in the appropriate repository/service.
2. Add a view model with state, actions, and lifecycle cleanup. Inject dependencies through its constructor; never use BuildContext there.
3. Create the view model in `app/routes.dart` or the composition root using Provider. Do not instantiate it in a widget's build method.
4. Build a view that reads state and invokes actions. Keep asynchronous business workflows out of widgets.
5. Add view-model tests using repository doubles, widget tests for important rendering/navigation behavior, and update this document plus the progress log for architecture changes.

Avoid extra layers that merely forward one call. Add a separate use-case layer only if a workflow is reused across multiple view models.

## Verification

From `apps/mobile`:

```powershell
flutter pub get
dart format --output=none --set-exit-if-changed lib test
flutter analyze
flutter test
flutter build apk --debug --no-pub
```

Tests cover login form validation, role-aware commands, retry IDs, live/history ordering, completion after disposal, fleet refresh reconciliation, provisioning registration reuse/cleanup, protected-route removal on session invalidation, API origin restrictions, and authenticated encryption. Repository doubles do not prove native Bluetooth behavior or PostgreSQL integration. Physical Android/BLE, iOS, and real backend acceptance remain separate checks in [MOBILE.md](MOBILE.md).

Provider is the only new direct package in this refactor (`6.1.5+1` resolved in the lockfile). Existing Android/BLE compatibility settings are preserved.
