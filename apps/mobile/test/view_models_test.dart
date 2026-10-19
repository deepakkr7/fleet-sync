import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:fleetsync_mobile/data/repositories/auth_repository.dart';
import 'package:fleetsync_mobile/data/repositories/fleet_repository.dart';
import 'package:fleetsync_mobile/core/api_failure.dart';
import 'package:fleetsync_mobile/models/fleet_models.dart';
import 'package:fleetsync_mobile/view_models/device_view_model.dart';

class FakeFleetRepository extends FleetRepository {
  FakeFleetRepository(super.auth);
  final submissions = <Map<String, dynamic>>[];
  final history = Completer<TelemetryHistory>();
  @override
  Future<TelemetryHistory> telemetry(String id) => history.future;
  @override
  Future<List<DeviceCommand>> commands(String id) async => [];
  @override
  Future<void> sendCommand(String id, Map<String, dynamic> request) async {
    submissions.add({...request});
    if (submissions.length == 1) throw ApiFailure('Timeout', 0);
  }
}

void main() {
  late AuthRepository auth;
  late FakeFleetRepository repository;
  late DeviceViewModel model;
  setUp(() {
    auth = AuthRepository('https://example.com')..role = 'admin';
    repository = FakeFleetRepository(auth);
    model = DeviceViewModel(
      repository,
      const Device(id: 'd', name: 'Sensor'),
      const Stream.empty(),
    );
  });
  tearDown(() {
    model.dispose();
    repository.dispose();
    auth.dispose();
  });
  test(
    'uncertain retry retains its ID and rejects a changed command',
    () async {
      await model.send('ping');
      await model.send('set_interval', interval: '10');
      expect(repository.submissions, hasLength(1));
      await model.send('ping');
      expect(repository.submissions, hasLength(2));
      expect(
        repository.submissions.first['request_id'],
        repository.submissions.last['request_id'],
      );
    },
  );
  test('viewer cannot submit through the view model', () async {
    auth.role = 'viewer';
    await model.send('ping');
    expect(repository.submissions, isEmpty);
  });
  test('late history cannot overwrite a newer live reading', () async {
    final refresh = model.refresh();
    model.accept(reading('2026-10-18T12:00:00Z', 30));
    repository.history.complete(
      TelemetryHistory([reading('2026-10-18T11:00:00Z', 20)], false),
    );
    await refresh;
    expect(model.latest!.temperature, 30);
  });
  test('completion after disposal does not notify listeners', () async {
    final other = DeviceViewModel(
      repository,
      const Device(id: 'd', name: 'Sensor'),
      const Stream.empty(),
    );
    final refresh = other.refresh();
    var notifications = 0;
    other.addListener(() => notifications++);
    other.dispose();
    repository.history.complete(TelemetryHistory([], false));
    await refresh;
    expect(notifications, 0);
  });
}

Reading reading(String timestamp, num temperature) => Reading(
  deviceId: 'd',
  status: 'ok',
  timestamp: DateTime.parse(timestamp),
  receivedAt: DateTime.parse(timestamp),
  temperature: temperature,
  battery: 80,
);
