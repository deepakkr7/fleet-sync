import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commandPayload, CommandsService } from '../src/commands';
import { Database } from '../src/database';
test('command payload allows only bounded supported operations', () => {
  assert.deepEqual(commandPayload({ type: 'ping', request_id: 'id' }), {});
  assert.deepEqual(commandPayload({ type: 'set_interval', interval_seconds: 5, request_id: 'id' }), { interval_seconds: 5 });
  assert.throws(() => commandPayload({ type: 'set_interval', interval_seconds: 0, request_id: 'id' }), { status: 400 });
  assert.throws(() => commandPayload({ type: 'ping', interval_seconds: 5, request_id: 'id' }), { status: 400 });
});
test('viewers cannot enqueue a command', async () => {
  const service = new CommandsService({} as Database);
  await assert.rejects(service.create({ id: 'owner', role: 'viewer' }, 'device', { type: 'ping', request_id: 'id' }), { status: 403 });
});
test('another owner cannot inspect commands', async () => {
  const db = { pool: { query: async () => ({ rows: [] }) } } as unknown as Database;
  await assert.rejects(new CommandsService(db).list('owner', 'device'), { status: 404 });
});
test('invalid device credentials roll back before polling commands', async () => {
  const calls: string[] = [];
  const client = { query: async (sql: string) => { calls.push(sql); return { rows: [] }; }, release() { calls.push('RELEASE'); } };
  const db = { pool: { connect: async () => client } } as unknown as Database;
  await assert.rejects(new CommandsService(db).poll('device', 'a'.repeat(64)), { status: 401 });
  assert.ok(calls.includes('ROLLBACK'));
  assert.equal(calls.at(-1), 'RELEASE');
  assert.ok(!calls.some(sql => sql.includes('UPDATE commands')));
});

function ackFixture(status: string) {
  const calls: string[] = [];
  const client = { query: async (sql: string) => {
    calls.push(sql);
    if (sql.startsWith('SELECT id FROM devices')) return { rows: [{ id: 'device' }] };
    if (sql.startsWith('SELECT * FROM commands')) return { rows: [{ id: 'command', status }] };
    if (sql.startsWith('UPDATE commands SET status=$1')) return { rows: [{ id: 'command', status: 'acked' }] };
    return { rows: [] };
  }, release() {} };
  return { calls, service: new CommandsService({ pool: { connect: async () => client } } as unknown as Database) };
}
test('acknowledgment advances delivered commands and commits', async () => {
  const { calls, service } = ackFixture('delivered');
  assert.equal((await service.ack('device', 'command', 'a'.repeat(64), { success: true })).status, 'acked');
  assert.ok(calls.includes('COMMIT'));
});
test('duplicate acknowledgment is idempotent', async () => {
  const { calls, service } = ackFixture('acked');
  assert.equal((await service.ack('device', 'command', 'a'.repeat(64), { success: true })).status, 'acked');
  assert.ok(!calls.some(sql => sql.startsWith('UPDATE commands SET status=$1')));
});
test('expired commands reject acknowledgments without rolling back expiration', async () => {
  const { calls, service } = ackFixture('timeout');
  await assert.rejects(service.ack('device', 'command', 'a'.repeat(64), { success: true }), { status: 409 });
  assert.ok(calls.includes('COMMIT'));
  assert.ok(!calls.includes('ROLLBACK'));
});
