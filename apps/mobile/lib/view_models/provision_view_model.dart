import 'dart:async';
import '../models/fleet_models.dart';
import '../data/repositories/fleet_repository.dart';
import '../data/repositories/provisioning_repository.dart';
import '../models/nearby_device.dart';
import '../core/provisioning_codec.dart';
import 'base_view_model.dart';

class ProvisionViewModel extends BaseViewModel {
  final FleetRepository repository;
  final ProvisioningRepository ble;
  ProvisionViewModel(this.repository, this.ble);
  final devices = <String, NearbyDevice>{};
  bool settingsAccepted = false;
  void select(String id) {
    if (!busy) update(() => selected = id);
  }

  void confirmLeave() => update(() => allowLeave = true);
  StreamSubscription<NearbyDevice>? scan;
  Timer? scanTimer;
  String? selected, error;
  String status = 'Scan for a FleetSync device nearby.';
  bool busy = false, scanning = false, allowLeave = false;
  DeviceRegistration? registered;
  Future<void> startScan() async {
    if (!active || busy || scanning) return;
    update(() {
      error = null;
      scanning = true;
      devices.clear();
      selected = null;
    });
    try {
      await scan?.cancel();
      await ble.permissions();
      if (!active) return;
      scan = ble.scan().listen(
        (device) {
          if (active) update(() => devices[device.id] = device);
        },
        onError: (Object e) {
          if (active) {
            update(() {
              error = e.toString();
              scanning = false;
            });
          }
        },
      );
      scanTimer?.cancel();
      scanTimer = Timer(const Duration(seconds: 12), () {
        scan?.cancel();
        if (active) update(() => scanning = false);
      });
    } catch (e) {
      if (active) {
        update(() {
          error = e.toString();
          scanning = false;
        });
      }
    }
  }

  Future<void> provision({
    required String name,
    required String ssid,
    required String password,
    required String setupKey,
  }) async {
    if (!active || busy || selected == null || !repository.isAdmin) return;
    settingsAccepted = false;
    update(() {
      busy = true;
      error = null;
      status = 'Registering device…';
    });
    try {
      await scan?.cancel();
      scanTimer?.cancel();
      final registration = registered ?? await repository.register(name.trim());
      if (!active) return;
      registered = registration;
      if (!active || !repository.authenticated) return;
      update(() {
        scanning = false;
        status = 'Sending encrypted Wi-Fi settings…';
      });
      await ble.provision(selected!, setupKey.trim(), {
        'request_id': requestId(),
        'device_id': registered!.id,
        'token': registered!.token,
        'api_url': repository.apiAddress,
        'ssid': ssid,
        'password': password,
      });
      if (!active) return;
      settingsAccepted = true;
      update(
        () => status = 'Settings accepted. Waiting for the first reading…',
      );
      for (var i = 0; i < 12; i++) {
        await Future<void>.delayed(const Duration(seconds: 5));
        if (!active || !repository.authenticated) return;
        final list = await repository.devices();
        if (!active || !repository.authenticated) return;
        if (list.any(
          (device) => device.id == registered!.id && device.status == 'online',
        )) {
          if (active) {
            update(() {
              status = 'Device is online. Provisioning complete.';
              registered = null;
              allowLeave = true;
            });
          }
          return;
        }
      }
      throw StateError(
        'Settings accepted, but the device is not online. Check network/API access. Save the recovery credentials below.',
      );
    } catch (e) {
      if (active) update(() => error = e.toString());
    } finally {
      if (active) update(() => busy = false);
    }
  }

  @override
  void dispose() {
    scan?.cancel();
    scanTimer?.cancel();
    ble.dispose();
    registered = null;
    super.dispose();
  }
}
