import 'dart:convert';
import 'dart:math';
import 'package:cryptography/cryptography.dart';

String requestId() {
  final random = Random.secure();
  final bytes = List<int>.generate(16, (_) => random.nextInt(256));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
}

class ProvisioningCodec {
  final SecretKey key;
  static final _cipher = AesGcm.with256bits();
  static final _aad = utf8.encode('fleetsync-provisioning-v1');
  ProvisioningCodec(String hex) : key = SecretKey(_parseKey(hex));
  static List<int> _parseKey(String value) {
    if (!RegExp(r'^[a-fA-F0-9]{64}$').hasMatch(value)) {
      throw const FormatException(
        'Enter the 64-character setup key printed on the device.',
      );
    }
    return [
      for (var i = 0; i < 64; i += 2)
        int.parse(value.substring(i, i + 2), radix: 16),
    ];
  }

  Future<List<int>> encode(Map<String, dynamic> payload) async {
    final box = await _cipher.encrypt(
      utf8.encode(jsonEncode(payload)),
      secretKey: key,
      aad: _aad,
    );
    return utf8.encode(
      '${jsonEncode({'v': 1, 'nonce': base64Encode(box.nonce), 'ciphertext': base64Encode(box.cipherText), 'mac': base64Encode(box.mac.bytes)})}\n',
    );
  }

  Future<Map<String, dynamic>> decode(List<int> frame) async {
    if (frame.length > 8192) throw const FormatException('Frame too large');
    final json = jsonDecode(utf8.decode(frame)) as Map<String, dynamic>;
    if (json['v'] != 1) {
      throw const FormatException('Unsupported provisioning version');
    }
    final box = SecretBox(
      base64Decode(json['ciphertext'] as String),
      nonce: base64Decode(json['nonce'] as String),
      mac: Mac(base64Decode(json['mac'] as String)),
    );
    if (box.nonce.length != 12 || box.mac.bytes.length != 16) {
      throw const FormatException('Invalid encryption envelope');
    }
    return jsonDecode(
          utf8.decode(await _cipher.decrypt(box, secretKey: key, aad: _aad)),
        )
        as Map<String, dynamic>;
  }

  static List<List<int>> chunks(List<int> frame) => [
    for (var i = 0; i < frame.length; i += 20)
      frame.sublist(i, min(i + 20, frame.length)),
  ];
}
