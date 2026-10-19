import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, requireAdmin, deviceToken } from '../src/security';

test('password hashes are salted and verify only the original password', async () => {
  const first = await hashPassword('a-long-password');
  assert.notEqual(first, await hashPassword('a-long-password'));
  assert.equal(await verifyPassword('a-long-password', first), true);
  assert.equal(await verifyPassword('wrong-password', first), false);
  assert.equal(await verifyPassword('password', 'malformed'), false);
});
test('viewers cannot mutate devices', () => {
  assert.throws(() => requireAdmin({ id: 'user', role: 'viewer' }));
  assert.doesNotThrow(() => requireAdmin({ id: 'user', role: 'admin' }));
});
test('device credentials are random and only their hash is retained', () => {
  const a = deviceToken();
  const b = deviceToken();
  assert.notEqual(a.token, b.token);
  assert.equal(a.hash.length, 64);
  assert.notEqual(a.token, a.hash);
});
