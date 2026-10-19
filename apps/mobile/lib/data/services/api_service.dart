import 'dart:async';
import '../../core/api_failure.dart';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';

class ApiService {
  final Uri base;
  final _http = HttpClient()..connectionTimeout = const Duration(seconds: 15);
  ApiService(String address) : base = Uri.parse(address) {
    if (!['http', 'https'].contains(base.scheme) ||
        base.host.isEmpty ||
        base.userInfo.isNotEmpty ||
        base.hasQuery ||
        base.hasFragment ||
        (base.path.isNotEmpty && base.path != '/')) {
      throw const FormatException(
        'Use an API origin, for example https://api.example.com',
      );
    }
    const allowHttp = bool.fromEnvironment('ALLOW_INSECURE_API');
    if (base.scheme != 'https' && (kReleaseMode || !allowHttp)) {
      throw const FormatException(
        'HTTPS is required. For local debug builds only, enable ALLOW_INSECURE_API.',
      );
    }
  }
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Map<String, dynamic>? body,
    String? token,
  }) async {
    try {
      final request = await _http
          .openUrl(method, base.resolve(path))
          .timeout(const Duration(seconds: 15));
      if (token != null) {
        request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
      }
      if (body != null) {
        request.headers.contentType = ContentType.json;
        request.write(jsonEncode(body));
      }
      final response = await request.close().timeout(
        const Duration(seconds: 15),
      );
      final raw = await response
          .transform(utf8.decoder)
          .join()
          .timeout(const Duration(seconds: 15));
      final dynamic data = raw.isEmpty ? <String, dynamic>{} : jsonDecode(raw);
      if (response.statusCode >= 400) {
        final message = data is Map ? data['message'] : null;
        throw ApiFailure(
          message is List
              ? message.join('. ')
              : message?.toString() ?? 'Request failed',
          response.statusCode,
        );
      }
      return data;
    } on SocketException {
      throw ApiFailure(
        'Cannot reach the API. Check its address and your connection.',
        0,
      );
    } on TimeoutException {
      throw ApiFailure('The request timed out. Try again.', 0);
    }
  }

  void dispose() => _http.close(force: true);
}
