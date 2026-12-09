import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from 'class-validator';
import { AlertsService } from '../src/alerts/alerts.service';
import { Database } from '../src/database';
import { StreamService } from '../src/stream';
import { TelemetryInput, TelemetryService, HistoryQuery } from '../src/telemetry';

const reading = { message_id: 'de305d54-75b4-431b-adb2-eb6b9e546014', ts: new Date().toISOString(), battery: 80, temperature: 24, status: 'ok' as const };
function fixture(options: { authorized?: boolean; duplicate?: boolean; failInsert?: boolean; failAlerts?: boolean } = {}) {
  const calls: string[] = [];
  const events: unknown[] = [];
  const client = {
    async query(sql: string) {
      calls.push(sql);
      if (sql.includes('SELECT id, owner_id')) return { rows: options.authorized === false ? [] : [{ id: 'device', owner_id: 'owner', status: 'offline' }] };
      if (sql.includes('INSERT INTO telemetry')) {
        if (options.failInsert) throw new Error('database failure');
        return { rows: options.duplicate ? [] : [{ device_id: 'device', ...reading }] };
      }
      if (sql.includes('UPDATE devices SET status')) return { rows: [{ last_seen_at: new Date().toISOString() }] };
      if (sql.includes('UPDATE alert_rules') && options.failAlerts) throw new Error('alert write failed');
      return { rows: [] };
    },
    release() { calls.push('RELEASE'); },
  };
  const db = { pool: { connect: async () => client } } as unknown as Database;
  const stream = { publish(owner: string, event: unknown) { assert.equal(owner, 'owner'); assert.ok(calls.includes('COMMIT')); events.push(event); } } as unknown as StreamService;
  return { service: new TelemetryService(db, stream, new AlertsService(db)), calls, events };
}

test('telemetry validation rejects invalid ranges and timestamps without a timezone', async () => {
  const input = Object.assign(new TelemetryInput(), reading, { battery: 101, temperature: Infinity, ts: '2026-10-17' });
  assert.equal((await validate(input)).length, 3);
  assert.equal((await validate(Object.assign(new TelemetryInput(), reading))).length, 0);
});
test('telemetry commits before broadcasting a reading and online transition', async () => {
  const { service, calls, events } = fixture();
  assert.deepEqual(await service.ingest('device', 'a'.repeat(64), reading), { accepted: true, duplicate: false });
  assert.equal(events.length, 2);
  assert.equal(calls.at(-1), 'RELEASE');
});
test('unknown device credentials roll back without inserting or publishing', async () => {
  const { service, calls, events } = fixture({ authorized: false });
  await assert.rejects(service.ingest('device', 'a'.repeat(64), reading), { status: 401 });
  assert.ok(calls.includes('ROLLBACK'));
  assert.ok(!calls.some(sql => sql.includes('INSERT INTO telemetry')));
  assert.equal(events.length, 0);
});
test('duplicate message IDs do not update liveness or broadcast again', async () => {
  const { service, calls, events } = fixture({ duplicate: true });
  assert.deepEqual(await service.ingest('device', 'a'.repeat(64), reading), { accepted: true, duplicate: true });
  assert.ok(!calls.some(sql => sql.includes('UPDATE devices')));
  assert.ok(!calls.some(sql => sql.includes('UPDATE alert_rules')));
  assert.equal(events.length, 0);
});
test('alert failures roll back telemetry and liveness without publishing', async () => {
  const { service, calls, events } = fixture({ failAlerts: true });
  await assert.rejects(service.ingest('device', 'a'.repeat(64), reading), /alert write failed/);
  assert.ok(calls.includes('ROLLBACK'));
  assert.ok(!calls.includes('COMMIT'));
  assert.equal(events.length, 0);
});
test('database errors roll back and never broadcast', async () => {
  const { service, calls, events } = fixture({ failInsert: true });
  await assert.rejects(service.ingest('device', 'a'.repeat(64), reading), /database failure/);
  assert.ok(calls.includes('ROLLBACK'));
  assert.equal(calls.at(-1), 'RELEASE');
  assert.equal(events.length, 0);
});
test('historical data cannot be read by another owner', async () => {
  const db = { pool: { query: async () => ({ rows: [] }) } } as unknown as Database;
  const service = new TelemetryService(db, {} as StreamService, new AlertsService(db));
  await assert.rejects(service.history('other-owner', 'device', new HistoryQuery()), { status: 404 });
});
test('history rejects reversed time ranges', async () => {
  const service = new TelemetryService({} as Database, {} as StreamService, {} as AlertsService);
  await assert.rejects(service.history('owner', 'device', { from: '2026-10-17T12:00:00Z', to: '2026-10-16T12:00:00Z', limit: 100 }), { status: 400 });
});

test('future timestamps and malformed credentials fail before opening a transaction', async () => {
  const service = new TelemetryService({} as Database, {} as StreamService, {} as AlertsService);
  await assert.rejects(service.ingest('device', undefined, reading), { status: 401 });
  await assert.rejects(service.ingest('device', 'a'.repeat(64), { ...reading, ts: new Date(Date.now() + 600000).toISOString() }), { status: 400 });
});

test('history bounds its result and reports truncation', async () => {
  const db = { pool: { query: async (sql: string, values: unknown[]) => {
    if (sql.startsWith('SELECT id')) return { rows: [{ id: 'device' }] };
    assert.equal(values[1], 'owner');
    assert.equal(values[4], 2);
    return { rows: [{ message_id: 'first' }, { message_id: 'second' }] };
  } } } as unknown as Database;
  const result = await new TelemetryService(db, {} as StreamService, new AlertsService(db)).history('owner', 'device', { limit: 1 });
  assert.equal(result.items.length, 1);
  assert.equal(result.truncated, true);
});

test('offline sweep publishes owner-scoped transitions returned by the database', async () => {
  const events: unknown[] = [];
  const db = { pool: { query: async (sql: string) => {
    assert.ok(sql.includes("interval '60 seconds'"));
    return { rows: [{ id: 'device', owner_id: 'owner', last_seen_at: reading.ts }] };
  } } } as unknown as Database;
  const stream = { publish(owner: string, event: unknown) { assert.equal(owner, 'owner'); events.push(event); } } as unknown as StreamService;
  await new TelemetryService(db, stream, new AlertsService(db)).markOffline();
  assert.deepEqual(events, [{ type: 'device_status', data: { device_id: 'device', status: 'offline', last_seen_at: reading.ts } }]);
});
