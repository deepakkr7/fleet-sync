// Real PostgreSQL/API verification; uses disposable records on the local stack only.
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString || !['127.0.0.1', 'localhost'].includes(new URL(connectionString).hostname)) {
  throw new Error('Alert acceptance requires a loopback DATABASE_URL.');
}
const db = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
const users = [];
let child;
async function request(path, token, method = 'GET', body, status = 200) {
  const response = await fetch(`http://127.0.0.1:3000${path}`, {
    method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, status, `${method} ${path}`);
  return response.json();
}
async function account() {
  const credentials = { email: `alerts-${randomUUID()}@example.test`, password: randomBytes(24).toString('hex') };
  const user = await request('/auth/register', null, 'POST', credentials, 201);
  users.push(user.id);
  const token = (await request('/auth/login', null, 'POST', credentials, 201)).access_token;
  return { ...user, token };
}
try {
  const owner = await account(), other = await account();
  await db.query("UPDATE users SET role='admin' WHERE id=$1", [owner.id]);
  const device = await request('/devices', owner.token, 'POST', { name: 'Alert acceptance' }, 201);
  const path = `/devices/${device.id}`;
  const configure = (metric, threshold, enabled = true) => request(`${path}/alerts/rules/${metric}`, owner.token, 'PUT', { threshold, enabled });
  const snapshot = () => request(`${path}/alerts`, owner.token);
  await request(`${path}/alerts`, null, 'GET', undefined, 401);
  await request(`${path}/alerts`, other.token, 'GET', undefined, 404);
  await request(`${path}/alerts/rules/battery`, other.token, 'PUT', { threshold: 20, enabled: true }, 403);
  await db.query("UPDATE users SET role='admin' WHERE id=$1", [other.id]);
  await request(`${path}/alerts/rules/battery`, other.token, 'PUT', { threshold: 20, enabled: true }, 404);
  await request(`${path}/alerts/rules/battery`, owner.token, 'PUT', { threshold: 101, enabled: true }, 400);
  await request(`${path}/alerts/rules/battery`, owner.token, 'PUT', { threshold: null, enabled: true }, 400);
  await request(`${path}/alerts/rules/battery`, owner.token, 'PUT', { threshold: 20, enabled: 'true' }, 400);
  await request(`${path}/alerts/rules/battery`, owner.token, 'PUT', { threshold: 20, enabled: true, owner_id: other.id }, 400);
  await configure('battery', 20); await configure('temperature', 35);
  let sequence = 0;
  const baseTime = Date.now() - 120000;
  const reading = (battery, temperature) => ({ message_id: randomUUID(), ts: new Date(baseTime + ++sequence * 1000).toISOString(), battery, temperature, status: 'ok' });
  const send = value => request(`${path}/telemetry`, device.token, 'POST', value, 202);
  await send(reading(80, 25)); assert.equal((await snapshot()).active.length, 0);
  const breach = reading(10, 45);
  await Promise.all([send(breach), send(breach)]);
  let state = await snapshot();
  assert.equal(state.active.length, 2);
  const ids = state.active.map(a => a.id).sort();
  await send(reading(10, 45));
  await send({ ...reading(80, 25), ts: new Date(baseTime).toISOString() });
  assert.deepEqual((await snapshot()).active.map(a => a.id).sort(), ids);
  // Equal timestamp and stale samples cannot resolve an episode.
  await send({ ...reading(80, 25), ts: breach.ts });
  assert.equal((await snapshot()).active.length, 2);
  await configure('battery', 20);
  assert.equal((await snapshot()).active.length, 2); // idempotent retry preserves episode
  await send(reading(20, 35));
  state = await snapshot(); assert.equal(state.active.length, 0);
  assert.equal(state.history.length, 2);
  assert.ok(state.history.every(a => a.resolution === 'recovered'));
  await send(reading(10, 45));
  await configure('battery', 20, false);
  await configure('temperature', 50);
  state = await snapshot(); assert.equal(state.active.length, 0);
  assert.equal(state.history.filter(a => a.resolution === 'configuration_changed').length, 2);
  await send(reading(10, 45)); assert.equal((await snapshot()).active.length, 0);
  await configure('battery', 20);
  await send(reading(10, 45)); assert.equal((await snapshot()).active.length, 1);
  // Viewers retain read access but cannot write their own rules.
  await db.query("UPDATE users SET role='viewer' WHERE id=$1", [owner.id]);
  assert.equal((await snapshot()).active.length, 1);
  await request(`${path}/alerts/rules/battery`, owner.token, 'PUT', { threshold: 30, enabled: true }, 403);
  await db.query("UPDATE users SET role='admin' WHERE id=$1", [owner.id]);
  console.log('PASS: ownership, roles, validation, concurrent duplicates, stale samples, equality, recovery, configuration and re-arming');

  const simulated = await request('/devices', owner.token, 'POST', { name: 'Deterministic alert simulator' }, 201);
  for (const [metric, threshold] of [['battery', 20], ['temperature', 35]]) {
    await request(`/devices/${simulated.id}/alerts/rules/${metric}`, owner.token, 'PUT', { threshold, enabled: true });
  }
  child = spawn(process.execPath, ['scripts/simulator.mjs'], {
    env: { ...process.env, API_URL: 'http://127.0.0.1:3000', SIM_DEVICE_ID: simulated.id, SIM_DEVICE_TOKEN: simulated.token,
      SIM_DEVICES_FILE: '', SIM_PROFILE: 'alerts', SIM_INTERVAL_MS: '1000', SIM_DISCONNECT_RATE: '0', SIM_COMMANDS: '0' },
    stdio: 'ignore', windowsHide: true,
  });
  let spawnError;
  child.on('error', error => { spawnError = error; });
  const deadline = Date.now() + 25000;
  let recovered = false;
  while (Date.now() < deadline) {
    if (spawnError) throw spawnError;
    assert.equal(child.exitCode, null, 'Simulator exited prematurely');
    const rows = (await db.query('SELECT resolved_at,resolution FROM alerts WHERE device_id=$1', [simulated.id])).rows;
    if (rows.length === 2 && rows.every(row => row.resolution === 'recovered')) { recovered = true; break; }
    await delay(250);
  }
  assert.equal(recovered, true, 'Simulator did not trigger and recover both alerts');
  console.log('PASS: actual simulator sends healthy, sustained breach, and recovery; two persisted episodes, no duplicates');
} finally {
  if (child && child.exitCode === null && child.signalCode === null && child.pid) {
    const stopped = once(child, 'exit'); child.kill(); await stopped;
  }
  for (const id of users) {
    await db.query('DELETE FROM devices WHERE owner_id=$1', [id]);
    await db.query('DELETE FROM users WHERE id=$1', [id]);
  }
  await db.end();
}
