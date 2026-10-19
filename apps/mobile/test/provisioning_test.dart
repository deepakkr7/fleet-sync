import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:fleetsync_mobile/core/provisioning_codec.dart';

void main() {
  test('encrypted provisioning round trip hides credentials', () async {
    final codec = ProvisioningCodec('ab' * 32);
    final frame = await codec.encode({
      'request_id': 'one',
      'password': 'wifi-secret',
    });
    expect(utf8.decode(frame), isNot(contains('wifi-secret')));
    expect((await codec.decode(frame))['password'], 'wifi-secret');
  });
  test('wrong key and tampered ciphertext are rejected', () async {
    final codec = ProvisioningCodec('ab' * 32);
    final frame = await codec.encode({'request_id': 'one'});
    await expectLater(
      ProvisioningCodec('cd' * 32).decode(frame),
      throwsA(anything),
    );
    final envelope = jsonDecode(utf8.decode(frame)) as Map<String, dynamic>;
    final bytes = base64Decode(envelope['ciphertext'] as String);
    bytes[0] ^= 1;
    envelope['ciphertext'] = base64Encode(bytes);
    await expectLater(
      codec.decode(utf8.encode(jsonEncode(envelope))),
      throwsA(anything),
    );
  });
  test('frames use fresh nonces and bounded chunks', () async {
    final codec = ProvisioningCodec('ab' * 32);
    final a = await codec.encode({'password': 'secret'});
    final b = await codec.encode({'password': 'secret'});
    expect(a, isNot(equals(b)));
    final chunks = ProvisioningCodec.chunks(a);
    expect(chunks.every((chunk) => chunk.length <= 20), true);
    expect(chunks.expand((chunk) => chunk).toList(), a);
  });
}
