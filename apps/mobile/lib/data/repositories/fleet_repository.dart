import 'dart:async';
import '../../models/fleet_models.dart';
import 'auth_repository.dart';
import '../services/fleet_stream.dart';

/// API endpoint knowledge and the shared live connection belong here.
class FleetRepository {
  final AuthRepository auth;
  FleetRepository(this.auth);
  final _events = StreamController<FleetEvent>.broadcast();
  final _states = StreamController<String>.broadcast();
  FleetStream? _stream;
  Stream<FleetEvent> get events => _events.stream;
  Stream<String> get states => _states.stream;
  bool get isAdmin => auth.role == 'admin';
  bool get authenticated => auth.authenticated;
  String get apiAddress => auth.base.toString();
  void connect() {
    if (_stream != null) return;
    _stream = FleetStream(auth.base, auth.token!, _receive, (state) {
      if (_states.isClosed) return;
      _states.add(state);
      if (state == 'Connected') _events.add(const Reconnected());
    }, auth.logout)..connect();
  }

  Future<List<Device>> devices() async => (await auth.call('/devices') as List)
      .map((row) => Device.fromJson(row as Map<String, dynamic>))
      .toList();
  Future<TelemetryHistory> telemetry(String id) async {
    final from = DateTime.now()
        .toUtc()
        .subtract(const Duration(hours: 1))
        .toIso8601String();
    return TelemetryHistory.fromJson(
      await auth.call('/devices/$id/telemetry?from=$from&limit=1000')
          as Map<String, dynamic>,
    );
  }

  Future<List<DeviceCommand>> commands(String id) async =>
      (await auth.call('/devices/$id/commands') as List)
          .map((row) => DeviceCommand.fromJson(row as Map<String, dynamic>))
          .toList();
  Future<void> sendCommand(String id, Map<String, dynamic> request) async {
    await auth.call('/devices/$id/commands', method: 'POST', body: request);
  }

  Future<DeviceRegistration> register(String name) async =>
      DeviceRegistration.fromJson(
        await auth.call('/devices', method: 'POST', body: {'name': name})
            as Map<String, dynamic>,
      );
  void _receive(Map<String, dynamic> event) {
    if (_events.isClosed) return;
    try {
      final data = event['data'] as Map<String, dynamic>;
      if (event['type'] == 'telemetry') {
        _events.add(TelemetryReceived(Reading.fromJson(data)));
      } else if (event['type'] == 'device_status') {
        _events.add(
          DeviceStatusChanged(
            data['device_id'] as String,
            data['status'] as String,
            data['last_seen_at'] == null
                ? null
                : DateTime.parse(data['last_seen_at'] as String),
          ),
        );
      }
    } on Object {
      /* Ignore malformed or unknown frames without leaking data. */
    }
  }

  void dispose() {
    _stream?.close();
    _events.close();
    _states.close();
  }
}
