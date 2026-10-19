/// Immutable values shared by repositories and presentation. JSON decoding is
/// invoked at the repository boundary, never from a widget.
class Device {
  final String id, name, status;
  final DateTime? lastSeen;
  const Device({
    required this.id,
    required this.name,
    this.status = 'offline',
    this.lastSeen,
  });
  factory Device.fromJson(Map<String, dynamic> json) => Device(
    id: json['id'] as String,
    name: json['name'] as String,
    status: json['status'] as String,
    lastSeen: json['last_seen_at'] == null
        ? null
        : DateTime.parse(json['last_seen_at'] as String),
  );
  Device withStatus(String status, DateTime? lastSeen) =>
      Device(id: id, name: name, status: status, lastSeen: lastSeen);
}

class Reading {
  final String deviceId, status;
  final DateTime timestamp, receivedAt;
  final num temperature, battery;
  const Reading({
    required this.deviceId,
    required this.status,
    required this.timestamp,
    required this.receivedAt,
    required this.temperature,
    required this.battery,
  });
  factory Reading.fromJson(Map<String, dynamic> json) => Reading(
    deviceId: json['device_id'] as String,
    status: json['status'] as String,
    timestamp: DateTime.parse(json['ts'] as String),
    receivedAt: DateTime.parse(json['received_at'] as String),
    temperature: json['temperature'] as num,
    battery: json['battery'] as num,
  );
}

class TelemetryHistory {
  final List<Reading> items;
  final bool truncated;
  TelemetryHistory(Iterable<Reading> items, this.truncated)
    : items = List.unmodifiable(items);
  factory TelemetryHistory.fromJson(Map<String, dynamic> json) =>
      TelemetryHistory(
        (json['items'] as List).map(
          (item) => Reading.fromJson(item as Map<String, dynamic>),
        ),
        json['truncated'] == true,
      );
}

class DeviceCommand {
  final String type, status;
  final int attempts;
  const DeviceCommand({
    required this.type,
    required this.status,
    required this.attempts,
  });
  factory DeviceCommand.fromJson(Map<String, dynamic> json) => DeviceCommand(
    type: json['type'] as String,
    status: json['status'] as String,
    attempts: json['attempts'] as int,
  );
}

class DeviceRegistration {
  final String id, token;
  const DeviceRegistration(this.id, this.token);
  factory DeviceRegistration.fromJson(Map<String, dynamic> json) =>
      DeviceRegistration(json['id'] as String, json['token'] as String);
}

sealed class FleetEvent {
  const FleetEvent();
}

class Reconnected extends FleetEvent {
  const Reconnected();
}

class TelemetryReceived extends FleetEvent {
  final Reading reading;
  const TelemetryReceived(this.reading);
}

class DeviceStatusChanged extends FleetEvent {
  final String deviceId, status;
  final DateTime? lastSeen;
  const DeviceStatusChanged(this.deviceId, this.status, this.lastSeen);
}
