import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:fleetsync_mobile/data/repositories/auth_repository.dart';
import 'package:fleetsync_mobile/data/repositories/alerts_repository.dart';
import 'package:fleetsync_mobile/view_models/alerts_view_model.dart';
import 'package:fleetsync_mobile/views/alerts_page.dart';

class AlertApi extends AuthRepository {
  AlertApi() : super('https://example.com') {
    token = 'test';
  }
  int writes = 0;
  Completer<dynamic>? pending;
  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Map<String, dynamic>? body,
    bool auth = true,
  }) async {
    if (method == 'PUT') {
      writes++;
      return {'saved': true};
    }
    if (pending != null) return pending!.future;
    return {
      'rules': [],
      'active': [
        {
          'id': 'a',
          'metric': 'battery',
          'threshold': 20,
          'value': 10,
          'triggered_at': '2026-10-31T10:00:00Z',
          'resolved_at': null,
          'resolution': null,
        },
      ],
      'history': [],
      'truncated': false,
    };
  }
}

void main() {
  test(
    'validates thresholds and enforces viewer access before writes',
    () async {
      final api = AlertApi();
      final model = AlertsViewModel(AlertsRepository(api), 'device');
      expect(await model.save('battery', '20', true), false);
      api.role = 'admin';
      expect(await model.save('battery', '101', true), false);
      expect(await model.save('temperature', 'NaN', true), false);
      expect(api.writes, 0);
      expect(await model.save('battery', '20', true), true);
      expect(api.writes, 1);
      expect(model.snapshot!.active.single.metric, 'battery');
      model.dispose();
      api.dispose();
    },
  );
  test('late refresh after disposal does not notify', () async {
    final api = AlertApi()..pending = Completer<dynamic>();
    final model = AlertsViewModel(AlertsRepository(api), 'device');
    final future = model.refresh();
    model.dispose();
    api.pending!.complete({
      'rules': [],
      'active': [],
      'history': [],
      'truncated': false,
    });
    await future;
    expect(model.snapshot, null);
    api.dispose();
  });
  testWidgets('viewer can read active alerts but cannot edit thresholds', (
    tester,
  ) async {
    final api = AlertApi();
    await tester.pumpWidget(
      MaterialApp(
        home: ChangeNotifierProvider(
          create: (_) =>
              AlertsViewModel(AlertsRepository(api), 'device')..start(),
          child: const AlertsPage(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Active alerts'), findsOneWidget);
    expect(find.textContaining('10'), findsWidgets);
    expect(find.text('Configure'), findsNothing);
    await tester.pumpWidget(const SizedBox());
    api.dispose();
  });
}
