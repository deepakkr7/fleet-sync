import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fleetsync_mobile/app/app.dart';
import 'package:fleetsync_mobile/data/repositories/auth_repository.dart';
import 'package:fleetsync_mobile/data/repositories/fleet_repository.dart';
import 'package:fleetsync_mobile/data/repositories/provisioning_repository.dart';
import 'package:fleetsync_mobile/models/fleet_models.dart';
import 'package:fleetsync_mobile/models/nearby_device.dart';
import 'package:fleetsync_mobile/view_models/fleet_view_model.dart';
import 'package:fleetsync_mobile/view_models/provision_view_model.dart';

class Session extends AuthRepository {
  Session() : super('https://example.com');
  @override
  Future<void> login(String email, String password) async {
    token = 'test';
    role = 'admin';
    notifyListeners();
  }
}

class Repository extends FleetRepository {
  Repository(super.auth);
  bool closed = false;
  int registrations = 0;
  Completer<List<Device>>? response;
  @override
  void connect() {}
  @override
  Future<List<Device>> devices() async => response == null
      ? [const Device(id: 'd', name: 'Sensor')]
      : response!.future;
  @override
  Future<TelemetryHistory> telemetry(String id) async =>
      TelemetryHistory([], false);
  @override
  Future<List<DeviceCommand>> commands(String id) async => [];
  @override
  Future<DeviceRegistration> register(String name) async {
    registrations++;
    return const DeviceRegistration('d', 'secret');
  }

  @override
  void dispose() {
    closed = true;
    super.dispose();
  }
}

class Bluetooth implements ProvisioningRepository {
  final sent = <Map<String, dynamic>>[];
  bool closed = false;
  @override
  Future<void> permissions() async {}
  @override
  Stream<NearbyDevice> scan() => const Stream.empty();
  @override
  Future<void> provision(
    String peripheral,
    String key,
    Map<String, dynamic> payload,
  ) async {
    sent.add(payload);
    throw StateError('Disconnected');
  }

  @override
  void dispose() {
    closed = true;
  }
}

void main() {
  test('live status survives a stale fleet response', () async {
    final auth = Session();
    final repository = Repository(auth)..response = Completer<List<Device>>();
    final model = FleetViewModel(repository);
    final refresh = model.refresh();
    model.event(DeviceStatusChanged('d', 'online', DateTime.utc(2026)));
    repository.response!.complete([const Device(id: 'd', name: 'Sensor')]);
    await refresh;
    expect(model.devices.single.status, 'online');
    model.dispose();
    repository.dispose();
    auth.dispose();
  });
  test(
    'BLE retry retains registration and disposal clears recovery state',
    () async {
      final auth = Session();
      await auth.login('', '');
      final repository = Repository(auth);
      final ble = Bluetooth();
      final model = ProvisionViewModel(repository, ble)..select('peripheral');
      for (var i = 0; i < 2; i++) {
        await model.provision(
          name: 'Sensor',
          ssid: 'WiFi',
          password: 'password',
          setupKey: 'key',
        );
      }
      expect(repository.registrations, 1);
      expect(ble.sent.map((p) => p['token']), ['secret', 'secret']);
      expect(model.registered, isNotNull);
      model.dispose();
      expect(model.registered, isNull);
      expect(ble.closed, isTrue);
      repository.dispose();
      auth.dispose();
    },
  );
  testWidgets(
    'session expiry removes an open protected route and its repository',
    (tester) async {
      final auth = Session();
      late Repository repository;
      await tester.pumpWidget(
        FleetSyncApp(
          authFactory: (_) => auth,
          fleetFactory: (session) => repository = Repository(session),
        ),
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Email'),
        'admin@example.com',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Password'),
        'long-password',
      );
      await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Sensor'));
      await tester.pumpAndSettle();
      expect(find.text('Latest reading'), findsOneWidget);
      auth.logout(); // The expiry timer and HTTP 401 use this same repository event.
      await tester.pumpAndSettle();
      expect(find.text('Latest reading'), findsNothing);
      expect(find.widgetWithText(FilledButton, 'Sign in'), findsOneWidget);
      expect(repository.closed, isTrue);
      await tester.pumpWidget(const SizedBox());
    },
  );
}
