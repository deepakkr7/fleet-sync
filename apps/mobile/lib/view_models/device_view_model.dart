import 'dart:async';
import '../models/fleet_models.dart';
import '../data/repositories/fleet_repository.dart';
import '../core/api_failure.dart';
import '../core/provisioning_codec.dart';
import 'base_view_model.dart';

class DeviceViewModel extends BaseViewModel {
  final FleetRepository repository;
  final Device device;
  final Stream<FleetEvent> events;
  DeviceViewModel(this.repository, this.device, this.events);
  bool get isAdmin => repository.isAdmin;
  Reading? latest;
  Map<String, dynamic>? pendingRequest;
  List<DeviceCommand> commands = [];
  String? error;
  bool busy = false, polling = false, truncated = false;
  StreamSubscription<FleetEvent>? subscription;
  Timer? timer;
  void start() {
    if (!active || subscription != null) return;
    refresh();
    subscription = events.listen((event) {
      if (event is Reconnected) {
        refresh();
      }
      if (event is TelemetryReceived && event.reading.deviceId == device.id) {
        accept(event.reading);
      }
    });
    timer = Timer.periodic(const Duration(seconds: 5), (_) => loadCommands());
  }

  void accept(Reading value) {
    if (active &&
        (latest == null || !value.timestamp.isBefore(latest!.timestamp))) {
      update(() => latest = value);
    }
  }

  Future<void> refresh() async {
    try {
      final result = await repository.telemetry(device.id);
      final items = result.items;
      if (active) {
        update(() {
          truncated = result.truncated;
          error = null;
        });
        if (items.isNotEmpty) accept(items.last);
      }
      await loadCommands();
    } catch (e) {
      if (active) update(() => error = e.toString());
    }
  }

  Future<void> loadCommands() async {
    if (!active || polling || !repository.authenticated) return;
    polling = true;
    try {
      final result = await repository.commands(device.id);
      if (active) update(() => commands = result);
    } catch (e) {
      if (active) update(() => error = e.toString());
    } finally {
      polling = false;
    }
  }

  Future<void> send(String type, {String interval = '5'}) async {
    if (!active || busy || !repository.isAdmin) return;
    final seconds = int.tryParse(interval);
    if (type == 'set_interval' &&
        (seconds == null || seconds < 1 || seconds > 3600)) {
      update(() => error = 'Choose an interval of 1–3600 seconds.');
      return;
    }
    if (pendingRequest != null &&
        (pendingRequest!['type'] != type ||
            (type == 'set_interval' &&
                pendingRequest!['interval_seconds'] != seconds))) {
      update(
        () => error = 'Retry the pending request with the same settings first.',
      );
      return;
    }
    pendingRequest ??= {
      'request_id': requestId(),
      'type': type,
      if (type == 'set_interval') 'interval_seconds': seconds,
    };
    update(() {
      busy = true;
      error = null;
    });
    try {
      await repository.sendCommand(device.id, pendingRequest!);
      pendingRequest = null;
      await loadCommands();
    } catch (e) {
      if (e is ApiFailure && e.status >= 400 && e.status < 500) {
        pendingRequest = null;
      }
      if (active) {
        update(
          () => error =
              '$e Retry uses the same request ID for uncertain delivery.',
        );
      }
    } finally {
      if (active) update(() => busy = false);
    }
  }

  @override
  void dispose() {
    subscription?.cancel();
    timer?.cancel();
    super.dispose();
  }
}
