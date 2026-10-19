import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:fleetsync_mobile/core/api_failure.dart';
import 'package:fleetsync_mobile/data/repositories/auth_repository.dart';
import 'package:fleetsync_mobile/data/repositories/fleet_repository.dart';
import 'package:fleetsync_mobile/data/services/api_service.dart';
import 'package:fleetsync_mobile/models/fleet_models.dart';
import 'package:fleetsync_mobile/view_models/device_view_model.dart';
import 'package:fleetsync_mobile/views/device_page.dart';

class FakeApi extends AuthRepository {
  FakeApi() : super('https://example.com') {
    token = 'test';
  }
  final submissions = <Map<String, dynamic>>[];
  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Map<String, dynamic>? body,
    bool auth = true,
  }) async {
    if (method == 'POST') {
      submissions.add({...body!});
      if (submissions.length == 1) throw ApiFailure('Temporary timeout', 0);
      return {'id': 'command'};
    }
    return path.contains('telemetry') ? {'items': [], 'truncated': false} : [];
  }
}

void main() {
  testWidgets('viewer sees command status but cannot submit', (tester) async {
    final api = FakeApi();
    await tester.pumpWidget(MaterialApp(home: deviceScreen(api)));
    await tester.pumpAndSettle();
    expect(
      find.text('Viewer access. Only administrators can send commands.'),
      findsOneWidget,
    );
    expect(find.text('Send ping'), findsNothing);
    await tester.pumpWidget(const SizedBox());
    api.dispose();
  });
  testWidgets('uncertain command submission retries with the same request ID', (
    tester,
  ) async {
    final api = FakeApi()..role = 'admin';
    await tester.pumpWidget(MaterialApp(home: deviceScreen(api)));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Send ping'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Send ping'));
    await tester.tap(find.text('Send ping'));
    await tester.pumpAndSettle();
    expect(api.submissions.length, 2);
    expect(api.submissions[0]['request_id'], api.submissions[1]['request_id']);
    await tester.pumpWidget(const SizedBox());
    api.dispose();
  });
  test('API configuration rejects insecure and credential-bearing origins', () {
    expect(() => ApiService('http://example.com'), throwsFormatException);
    expect(
      () => ApiService('https://user:secret@example.com'),
      throwsFormatException,
    );
    expect(() => ApiService('https://example.com/api'), throwsFormatException);
  });
}

Widget deviceScreen(AuthRepository auth) => Provider<FleetRepository>(
  create: (_) => FleetRepository(auth),
  dispose: (_, repository) => repository.dispose(),
  child: ChangeNotifierProvider(
    create: (context) => DeviceViewModel(
      context.read<FleetRepository>(),
      const Device(id: 'device', name: 'Sensor'),
      const Stream.empty(),
    )..start(),
    child: const DevicePage(),
  ),
);
