import 'package:flutter/foundation.dart';

/// Async work may finish after its Provider has disposed the screen.
abstract class BaseViewModel extends ChangeNotifier {
  bool _active = true;
  bool get active => _active;
  void update(VoidCallback change) {
    if (!_active) return;
    change();
    notifyListeners();
  }

  @override
  void dispose() {
    _active = false;
    super.dispose();
  }
}
