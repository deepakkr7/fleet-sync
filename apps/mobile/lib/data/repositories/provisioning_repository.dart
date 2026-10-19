import '../../models/nearby_device.dart';
import '../services/ble_provisioner.dart';

/// Keeps native Bluetooth types and permissions outside presentation code.
abstract interface class ProvisioningRepository {
  Future<void> permissions();
  Stream<NearbyDevice> scan();
  Future<void> provision(
    String peripheral,
    String key,
    Map<String, dynamic> payload,
  );
  void dispose();
}

class BleProvisioningRepository implements ProvisioningRepository {
  final BleProvisioner _ble;
  BleProvisioningRepository(this._ble);
  @override
  Future<void> permissions() => _ble.permissions();
  @override
  Stream<NearbyDevice> scan() => _ble.scan().map(
    (device) => NearbyDevice(device.id, device.name, device.rssi),
  );
  @override
  Future<void> provision(
    String peripheral,
    String key,
    Map<String, dynamic> payload,
  ) => _ble.provision(peripheral, key, payload);
  @override
  void dispose() => _ble.dispose();
}
