import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fleetsync_mobile/main.dart';

void main() {
  testWidgets('login validates fields without a network request', (
    tester,
  ) async {
    await tester.pumpWidget(const FleetSyncApp());
    expect(find.text('FleetSync'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();
    expect(find.text('Enter your email'), findsOneWidget);
    expect(find.text('Use at least 12 characters'), findsOneWidget);
  });
}
