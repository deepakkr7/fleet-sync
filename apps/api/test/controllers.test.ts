import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuthController, DevicesController } from '../src/app';
import { Database } from '../src/database';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { Principal } from '../src/security';

function database(query: (sql: string, values?: unknown[]) => Promise<unknown>) {
  return { pool: { query } } as unknown as Database;
}
function request(role: Principal['role']) {
  return { user: { id: 'owner-id', role } } as Request & { user: Principal };
}

test('current-user endpoint returns the authenticated principal without credentials', () => {
  const controller = new AuthController({} as Database, new JwtService());
  assert.deepEqual(controller.me(request('viewer')), { id: 'owner-id', role: 'viewer' });
});

test('registration normalizes email and cannot insert a selected role', async () => {
  const db = database(async (sql, values) => {
    assert.equal(values?.[1], 'owner@example.com');
    assert.equal(values?.length, 3);
    assert.ok(!sql.includes('role'));
    assert.notEqual(values?.[2], 'long-password');
    return { rows: [] };
  });
  const result = await new AuthController(db, new JwtService()).register({ email: 'Owner@example.com', password: 'long-password' });
  assert.equal(result.role, 'viewer');
});

test('duplicate email returns conflict', async () => {
  const db = database(async () => { throw { code: '23505' }; });
  await assert.rejects(new AuthController(db, new JwtService()).register({ email: 'owner@example.com', password: 'long-password' }), { status: 409 });
});

test('unknown account cannot log in', async () => {
  const db = database(async () => ({ rows: [] }));
  await assert.rejects(new AuthController(db, new JwtService()).login({ email: 'missing@example.com', password: 'long-password' }), { status: 401 });
});

test('viewer create is rejected before querying the database', async () => {
  const db = database(async () => { assert.fail('must not query'); });
  await assert.rejects(new DevicesController(db).create(request('viewer'), { name: 'sensor' }), { status: 403 });
});

test('device update scopes SQL to the authenticated owner and returns 404 for no match', async () => {
  const db = database(async (sql, values) => {
    assert.ok(sql.includes('owner_id=$3'));
    assert.deepEqual(values, ['sensor', 'device-id', 'owner-id']);
    return { rows: [] };
  });
  await assert.rejects(new DevicesController(db).update(request('admin'), 'device-id', { name: 'sensor' }), { status: 404 });
});

test('device creation persists a hash and returns its credential only once', async () => {
  let storedHash: unknown;
  const db = database(async (sql, values) => {
    assert.ok(sql.includes('token_hash'));
    storedHash = values?.[3];
    return { rows: [{ id: 'device-id', name: 'sensor' }] };
  });
  const result = await new DevicesController(db).create(request('admin'), { name: 'sensor' });
  assert.equal(result.token.length, 64);
  assert.notEqual(result.token, storedHash);
});
