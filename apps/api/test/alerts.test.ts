import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from 'class-validator';
import { AlertRuleInput, validateThreshold, breached } from '../src/alerts/alert-policy';
import { AlertsService } from '../src/alerts/alerts.service';
import { Database } from '../src/database';

test('thresholds have metric-specific bounds and strict comparisons', async () => {
  assert.equal(breached('battery', 20, 20), false);
  assert.equal(breached('battery', 19, 20), true);
  assert.equal(breached('temperature', 35, 35), false);
  assert.equal(breached('temperature', 36, 35), true);
  assert.throws(() => validateThreshold('battery', 101), { status: 400 });
  assert.throws(() => validateThreshold('temperature', -101), { status: 400 });
  assert.throws(() => validateThreshold('unknown', 10), { status: 400 });
  assert.throws(() => validateThreshold('battery', NaN), { status: 400 });
  assert.equal((await validate(Object.assign(new AlertRuleInput(), { threshold: null, enabled: 'true' }))).length, 2);
});

test('viewers cannot configure thresholds and outsiders cannot read alerts', async () => {
  const db = { pool: { query: async () => ({ rows: [] }) } } as unknown as Database;
  const service = new AlertsService(db);
  await assert.rejects(service.configure({ id: 'owner', role: 'viewer' }, 'device', 'battery', { threshold: 20, enabled: true }), { status: 403 });
  await assert.rejects(service.snapshot('outsider', 'device'), { status: 404 });
});
