import 'dart:async';
import '../../core/api_failure.dart';
import 'package:flutter/foundation.dart';
import '../services/api_service.dart';

/// Owns the in-memory session and expiry. HTTP stays in ApiService.
class AuthRepository extends ChangeNotifier {
  final ApiService _service;
  String? token;
  String role = 'viewer';
  Timer? _expiry;
  bool _disposed = false;
  AuthRepository(String address) : _service = ApiService(address);
  Uri get base => _service.base;
  bool get authenticated => token != null;
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Map<String, dynamic>? body,
    bool auth = true,
  }) async {
    if (_disposed) throw StateError('Session is closed.');
    try {
      final result = await _service.call(
        path,
        method: method,
        body: body,
        token: auth ? token : null,
      );
      if (_disposed) throw StateError('Session is closed.');
      return result;
    } on ApiFailure catch (error) {
      if (auth && error.status == 401) logout();
      rethrow;
    }
  }

  Future<void> login(String email, String password) async {
    final result = await call(
      '/auth/login',
      method: 'POST',
      auth: false,
      body: {'email': email, 'password': password},
    );
    token = result['access_token'] as String;
    try {
      final me = await call('/auth/me');
      role = me['role'] as String;
      _expiry?.cancel();
      _expiry = Timer(Duration(seconds: result['expires_in'] as int), logout);
      notifyListeners();
    } catch (_) {
      logout();
      rethrow;
    }
  }

  void logout() {
    if (_disposed) return;
    token = null;
    _expiry?.cancel();
    notifyListeners();
  }

  @override
  void dispose() {
    if (_disposed) return;
    _disposed = true;
    token = null;
    _expiry?.cancel();
    _service.dispose();
    super.dispose();
  }
}
