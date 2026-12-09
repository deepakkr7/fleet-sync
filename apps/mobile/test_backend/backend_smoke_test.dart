// Opt-in real-backend test; excluded from the normal test/ suite.
import 'package:flutter_test/flutter_test.dart';
import 'package:fleetsync_mobile/data/repositories/auth_repository.dart';
import 'package:fleetsync_mobile/data/repositories/fleet_repository.dart';
import 'package:fleetsync_mobile/models/fleet_models.dart';
import 'package:fleetsync_mobile/core/provisioning_codec.dart';

void main() {
  test(
    'Flutter repositories use real login, history, live events and commands',
    () async {
      const address = String.fromEnvironment('API_URL');
      const email = String.fromEnvironment('TEST_EMAIL');
      const password = String.fromEnvironment('TEST_PASSWORD');
      const deviceId = String.fromEnvironment('TEST_DEVICE_ID');
      expect(
        email.isNotEmpty && password.isNotEmpty && deviceId.isNotEmpty,
        isTrue,
        reason: 'Run local demo setup and supply .env.acceptance.json.',
      );
      expect(
        ['localhost', '127.0.0.1'].contains(Uri.parse(address).host),
        isTrue,
      );
      final auth = AuthRepository(address);
      final fleet = FleetRepository(auth);
      addTearDown(() {
        fleet.dispose();
        auth.dispose();
      });
      await auth.login(email, password);
      expect(auth.authenticated, isTrue);
      expect(fleet.isAdmin, isTrue);
      expect(
        (await fleet.devices()).any((device) => device.id == deviceId),
        isTrue,
      );
      expect((await fleet.telemetry(deviceId)).items, isNotEmpty);
      final reading = fleet.events
          .where(
            (event) =>
                event is TelemetryReceived &&
                event.reading.deviceId == deviceId,
          )
          .first;
      fleet.connect();
      expect(
        await reading.timeout(const Duration(seconds: 20)),
        isA<TelemetryReceived>(),
      );
      await fleet.sendCommand(deviceId, {
        'request_id': requestId(),
        'type': 'ping',
      });
      var acknowledged = false;
      for (var attempt = 0; attempt < 15; attempt++) {
        final commands = await fleet.commands(deviceId);
        if (commands.isNotEmpty &&
            commands.first.type == 'ping' &&
            commands.first.status == 'acked') {
          acknowledged = true;
          break;
        }
        await Future<void>.delayed(const Duration(seconds: 1));
      }
      expect(
        acknowledged,
        isTrue,
        reason: 'Run npm run simulate before this test.',
      );
      auth.logout();
      expect(auth.authenticated, isFalse);
    },
    timeout: const Timeout(Duration(seconds: 60)),
  );
}
