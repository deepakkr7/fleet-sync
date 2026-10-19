import 'dart:async';
import 'dart:io';
import 'package:flutter_reactive_ble/flutter_reactive_ble.dart';
import 'package:permission_handler/permission_handler.dart';
import '../../core/provisioning_codec.dart';

class BleProvisioner {
  bool _disposed = false;
  Future<void> Function()? _cancel;
  void dispose() {
    _disposed = true;
    final cancel = _cancel;
    if (cancel != null) unawaited(cancel());
  }

  final ble = FlutterReactiveBle();
  static final service = Uuid.parse('8b5d0001-7d6e-4b8d-9c18-2f9a8d0e4b10');
  static final input = Uuid.parse('8b5d0002-7d6e-4b8d-9c18-2f9a8d0e4b10');
  static final output = Uuid.parse('8b5d0003-7d6e-4b8d-9c18-2f9a8d0e4b10');
  Future<void> permissions() async {
    if (Platform.isAndroid) {
      await [
        Permission.bluetoothScan,
        Permission.bluetoothConnect,
        Permission.locationWhenInUse,
      ].request();
    }
    final status = await ble.statusStream
        .firstWhere((status) => status != BleStatus.unknown)
        .timeout(const Duration(seconds: 10));
    if (status != BleStatus.ready) {
      throw StateError(
        'Bluetooth is not ready ($status). Enable Bluetooth and allow nearby-device permissions in Settings.',
      );
    }
  }

  Stream<DiscoveredDevice> scan() => ble.scanForDevices(
    withServices: [service],
    scanMode: ScanMode.lowLatency,
  );
  Future<void> provision(
    String peripheral,
    String key,
    Map<String, dynamic> payload,
  ) async {
    if (_disposed) throw StateError('Provisioning was cancelled.');
    final codec = ProvisioningCodec(key);
    final connected = Completer<void>();
    unawaited(connected.future.catchError((Object _) {}));
    final response = Completer<Map<String, dynamic>>();
    // Install an error handler immediately, even if a disconnect occurs during writes.
    final responseFuture = response.future;
    unawaited(responseFuture.catchError((Object _) => <String, dynamic>{}));
    final connection = ble
        .connectToDevice(
          id: peripheral,
          connectionTimeout: const Duration(seconds: 12),
        )
        .listen(
          (state) {
            if (state.connectionState == DeviceConnectionState.connected &&
                !connected.isCompleted) {
              connected.complete();
            }
            if (state.connectionState == DeviceConnectionState.disconnected) {
              final error = StateError(
                'Device disconnected. Retry with the same registered device.',
              );
              if (!connected.isCompleted) connected.completeError(error);
              if (!response.isCompleted) response.completeError(error);
            }
          },
          onError: (Object error) {
            if (!connected.isCompleted) connected.completeError(error);
            if (!response.isCompleted) response.completeError(error);
          },
        );
    StreamSubscription<List<int>>? notifications;
    _cancel = () async {
      final error = StateError('Provisioning was cancelled.');
      if (!connected.isCompleted) connected.completeError(error);
      if (!response.isCompleted) response.completeError(error);
      await notifications?.cancel();
      await connection.cancel();
    };
    try {
      await connected.future.timeout(const Duration(seconds: 15));
      if (_disposed) throw StateError('Provisioning was cancelled.');
      final rx = QualifiedCharacteristic(
        serviceId: service,
        characteristicId: input,
        deviceId: peripheral,
      );
      final tx = QualifiedCharacteristic(
        serviceId: service,
        characteristicId: output,
        deviceId: peripheral,
      );
      final buffer = <int>[];
      notifications = ble
          .subscribeToCharacteristic(tx)
          .listen(
            (bytes) async {
              if (response.isCompleted) return;
              buffer.addAll(bytes);
              if (buffer.length > 8192) {
                response.completeError(StateError('Invalid device response'));
                return;
              }
              if (!buffer.contains(10)) return;
              final frame = buffer.sublist(0, buffer.indexOf(10));
              buffer.removeRange(0, buffer.indexOf(10) + 1);
              try {
                final message = await codec.decode(frame);
                if (!response.isCompleted &&
                    message['request_id'] == payload['request_id']) {
                  response.complete(message);
                }
              } catch (_) {
                if (!response.isCompleted) {
                  response.completeError(
                    StateError(
                      'Device authentication failed. Check the setup key.',
                    ),
                  );
                }
              }
            },
            onError: (Object error) {
              if (!response.isCompleted) response.completeError(error);
            },
          );
      // CCCD subscription setup precedes the request; firmware must allow status reads as recovery.
      final frame = await codec.encode(payload);
      for (final chunk in ProvisioningCodec.chunks(frame)) {
        if (_disposed) throw StateError('Provisioning was cancelled.');
        await ble
            .writeCharacteristicWithResponse(rx, value: chunk)
            .timeout(const Duration(seconds: 5));
      }
      final result = await responseFuture.timeout(
        const Duration(seconds: 25),
        onTimeout: () async => codec.decode(
          await ble.readCharacteristic(tx).timeout(const Duration(seconds: 5)),
        ),
      );
      if (result['request_id'] != payload['request_id'] ||
          result['status'] != 'accepted') {
        throw StateError(
          'Device did not accept provisioning. Check Wi-Fi settings and retry.',
        );
      }
    } finally {
      _cancel = null;
      await notifications?.cancel();
      await connection.cancel();
    }
  }
}
