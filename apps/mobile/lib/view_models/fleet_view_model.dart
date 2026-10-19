import 'dart:async';
import '../models/fleet_models.dart';
import '../data/repositories/fleet_repository.dart';
import 'base_view_model.dart';

class FleetViewModel extends BaseViewModel {
  final FleetRepository repository;
  FleetViewModel(this.repository);
  bool get isAdmin => repository.isAdmin;
  List<Device> devices = [];
  final updates = <String, DeviceStatusChanged>{};
  StreamSubscription<FleetEvent>? _events;
  StreamSubscription<String>? _states;
  String state = 'Connecting';
  String? error;
  bool loading = true;
  int generation = 0;
  void start() {
    if (!active || _events != null) return;
    _events = repository.events.listen(event);
    _states = repository.states.listen((value) {
      update(() => state = value);
      if (value == 'Connected') refresh();
    });
    refresh();
    repository.connect();
  }

  void event(FleetEvent event) {
    if (!active) return;
    final DeviceStatusChanged patch;
    if (event is TelemetryReceived) {
      patch = DeviceStatusChanged(
        event.reading.deviceId,
        'online',
        event.reading.receivedAt,
      );
    } else if (event is DeviceStatusChanged) {
      patch = event;
    } else {
      return;
    }
    updates[patch.deviceId] = patch;
    update(() => devices = devices.map(_applyUpdate).toList());
  }

  Device _applyUpdate(Device device) {
    final patch = updates[device.id];
    return patch == null
        ? device
        : device.withStatus(patch.status, patch.lastSeen);
  }

  Future<void> refresh() async {
    final request = ++generation;
    updates.clear();
    try {
      final result = await repository.devices();
      if (active && request == generation) {
        update(() {
          devices = result.map(_applyUpdate).toList();
          error = null;
          loading = false;
        });
      }
    } catch (e) {
      if (active && request == generation) {
        update(() {
          error = e.toString();
          loading = false;
        });
      }
    }
  }

  @override
  void dispose() {
    _events?.cancel();
    _states?.cancel();
    super.dispose();
  }
}
