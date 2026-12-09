// Opt-in acceptance suite for the local Compose stack, never a production target.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { Pool } from 'pg';
import WebSocket from 'ws';
import { connectStream } from './stream-client.mjs';
import { pollCommands } from './command-worker.mjs';

const api = 'http://127.0.0.1:3000';
const web = 'http://127.0.0.1:8080';
const restart = process.argv.includes('--restart');
const connectionString = process.env.DATABASE_URL;
if (!connectionString || !['localhost', '127.0.0.1'].includes(new URL(connectionString).hostname)) {
  throw new Error('Acceptance requires a loopback DATABASE_URL for the local Compose stack.');
}
const db = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
db.on('error', () => {}); // Restart checks deliberately close idle server connections.
const users = [];
const streams = [];
let simulator;
let simulatorFailure;
let passed = 0;
const progress = setInterval(() => console.log('Acceptance checks still running (waiting for real timers/restarts)…'), 30000);

async function request(path, { token, body, method = body ? 'POST' : 'GET', status = 200 } = {}) {
  const response = await fetch(`${api}${path}`, {
    method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, status, `${method} ${path}: expected ${status}, received ${response.status}`);
  return response.json();
}
async function until(check, message, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (simulatorFailure) throw simulatorFailure;
    if (await check()) return;
    await delay(250);
  }
  throw new Error(message);
}
function pass(message) { console.log(`PASS ${++passed}: ${message}`); }
async function register() {
  const email = `acceptance-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('hex');
  const user = await request('/auth/register', { body: { email, password }, status: 201 });
  users.push(user.id);
  assert.equal(user.role, 'viewer');
  return { ...user, password };
}
async function login(user) {
  return (await request('/auth/login', { body: { email: user.email, password: user.password }, status: 201 })).access_token;
}
async function stream(token, url) {
  const events = [], states = [];
  const client = connectStream(url, async () => token, {
    WebSocketImpl: WebSocket, retryDelay: () => 500,
    onEvent: event => events.push(event), onState: state => states.push(state),
  });
  streams.push(client);
  await until(() => states.includes('connected'), 'WebSocket did not authenticate');
  return { events, states };
}
async function stopSimulator() {
  if (!simulator) return;
  const child = simulator;
  simulator = undefined;
  if (child.exitCode === null && child.signalCode === null) {
    const stopped = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await stopped;
  }
}
async function compose(...args) {
  await promisify(execFile)(process.env.DOCKER_BIN ?? 'docker', ['compose', ...args], { timeout: 90000, windowsHide: true });
}

try {
  assert.equal((await request('/health')).status, 'ok');
  const html = await fetch(web);
  assert.equal(html.status, 200);
  assert.match(await html.text(), /FleetSync/);
  const proxy = await fetch(`${web}/api/health`);
  assert.equal(proxy.status, 200);
  assert.equal((await proxy.json()).status, 'ok');
  const migrations = (await db.query('SELECT name,applied_at FROM schema_migrations ORDER BY name')).rows;
  assert.deepEqual(migrations.map(row => row.name), ['002_telemetry.sql', '003_commands.sql', '004_alerts.sql']);
  pass('PostgreSQL health, migrations, dashboard, and Nginx API proxy');

  const owner = await register();
  const outsider = await register();
  const viewerToken = await login(owner);
  const outsiderToken = await login(outsider);
  await request('/devices', { status: 401 });
  await request('/devices', { token: viewerToken, body: { name: 'Forbidden' }, status: 403 });
  await request('/auth/register', { body: { email: owner.email, password: owner.password }, status: 409 });
  await request('/auth/login', { body: { email: owner.email, password: 'incorrect-password' }, status: 401 });
  await db.query("UPDATE users SET role='admin' WHERE id=$1", [owner.id]);
  const token = await login(owner);
  assert.equal((await request('/auth/me', { token })).role, 'admin');
  const device = await request('/devices', { token, body: { name: 'Acceptance sensor' }, status: 201 });
  const path = `/devices/${device.id}`;
  const listed = await request('/devices', { token });
  assert.equal(Object.hasOwn(listed.find(row => row.id === device.id), 'token'), false);
  assert.equal(Object.hasOwn(listed.find(row => row.id === device.id), 'token_hash'), false);
  const stored = (await db.query('SELECT token_hash FROM devices WHERE id=$1', [device.id])).rows[0];
  assert.equal(stored.token_hash !== device.token, true);
  await request(path, { token, method: 'PATCH', body: { name: 'Acceptance renamed' } });
  await request(`${path}/telemetry`, { token: outsiderToken, status: 404 });
  pass('Registration/login, viewer restrictions, owner isolation, device CRUD and token privacy');

  const ownStream = await stream(token, 'ws://127.0.0.1:8080/stream');
  const otherStream = await stream(outsiderToken, 'ws://127.0.0.1:3000/stream');
  const reading = { message_id: randomUUID(), ts: new Date().toISOString(), battery: 82, temperature: 24, status: 'ok' };
  assert.equal((await request(`${path}/telemetry`, { token: device.token, body: reading, status: 202 })).duplicate, false);
  await until(() => ownStream.events.some(event => event.data?.message_id === reading.message_id), 'Telemetry event not received through Nginx');
  assert.equal((await request(`${path}/telemetry`, { token: device.token, body: { ...reading, temperature: 30 }, status: 202 })).duplicate, true);
  await request(`${path}/telemetry`, { token: '0'.repeat(64), body: reading, status: 401 });
  const history = await request(`${path}/telemetry`, { token });
  assert.equal(history.items.length, 1);
  assert.equal(history.items[0].temperature, 24);
  await delay(500);
  assert.equal(ownStream.events.filter(event => event.data?.message_id === reading.message_id).length, 1);
  assert.equal(otherStream.events.length, 0);
  pass('Real telemetry persistence, duplicate protection, device auth, owner-isolated WebSockets');

  const ping = { request_id: randomUUID(), type: 'ping' };
  await request(`${path}/commands`, { token: outsiderToken, body: ping, status: 403 });
  const command = await request(`${path}/commands`, { token, body: ping, status: 201 });
  assert.equal((await request(`${path}/commands`, { token, body: ping, status: 201 })).id, command.id);
  await request(`${path}/commands`, { token, body: { ...ping, type: 'set_interval', interval_seconds: 2 }, status: 409 });
  const worker = { interval: 5000, completed: new Map() };
  await pollCommands(api, device, worker, AbortSignal.timeout(10000));
  assert.equal((await request(`${path}/commands`, { token }))[0].status, 'acked');
  await request(`${path}/commands/${command.id}/ack`, { token: device.token, body: { success: true }, status: 201 });
  await request(`${path}/commands/${command.id}/ack`, { token: device.token, body: { success: false }, status: 409 });
  const intervalCommand = await request(`${path}/commands`, { token, body: { request_id: randomUUID(), type: 'set_interval', interval_seconds: 2 }, status: 201 });
  await pollCommands(api, device, worker, AbortSignal.timeout(10000));
  assert.equal(worker.interval, 2000);
  assert.equal((await request(`${path}/commands`, { token })).find(row => row.id === intervalCommand.id).status, 'acked');
  pass('Command creation, idempotency/conflict, simulator worker execution and acknowledgments');

  // Run the actual simulator process, including its command loop.
  simulator = spawn(process.execPath, ['scripts/simulator.mjs'], {
    env: { ...process.env, API_URL: api, SIM_DEVICE_ID: device.id, SIM_DEVICE_TOKEN: device.token, SIM_DEVICES_FILE: '', SIM_INTERVAL_MS: '1000', SIM_DISCONNECT_RATE: '0', SIM_COMMANDS: '1' },
    stdio: 'ignore', windowsHide: true,
  });
  simulator.on('error', () => { simulatorFailure = new Error('Simulator process could not start'); });
  const simCommand = await request(`${path}/commands`, { token, body: { request_id: randomUUID(), type: 'ping' }, status: 201 });
  await until(async () => (await db.query('SELECT status FROM commands WHERE id=$1', [simCommand.id])).rows[0]?.status === 'acked', 'Simulator did not acknowledge ping');
  await until(async () => Number((await db.query('SELECT count(*) FROM telemetry WHERE device_id=$1', [device.id])).rows[0].count) >= 3, 'Simulator did not persist readings');
  assert.equal((await request(`${path}/telemetry?limit=1`, { token })).truncated, true);
  pass('Actual simulator process sends readings, executes commands, and history reports truncation');

  if (restart) {
    const connections = ownStream.states.filter(state => state === 'connected').length;
    await compose('restart', 'api');
    await until(async () => { try { return (await request('/health')).status === 'ok'; } catch { return false; } }, 'API did not recover', 45000);
    await until(() => ownStream.states.filter(state => state === 'connected').length > connections, 'WebSocket did not reconnect after API restart', 30000);
    const count = Number((await db.query('SELECT count(*) FROM telemetry WHERE device_id=$1', [device.id])).rows[0].count);
    await until(async () => Number((await db.query('SELECT count(*) FROM telemetry WHERE device_id=$1', [device.id])).rows[0].count) > count, 'Simulator did not resume ingestion');
    await stopSimulator();
    const persistedCount = Number((await db.query('SELECT count(*) FROM telemetry WHERE device_id=$1', [device.id])).rows[0].count);
    await compose('restart', 'db');
    await until(async () => { try { await db.query('SELECT 1'); return true; } catch { return false; } }, 'Database did not recover', 45000);
    await compose('restart', 'api');
    await until(async () => { try { return (await request('/health')).status === 'ok'; } catch { return false; } }, 'API did not recover after database restart', 45000);
    assert.equal(Number((await db.query('SELECT count(*) FROM telemetry WHERE device_id=$1', [device.id])).rows[0].count), persistedCount);
    assert.deepEqual((await db.query('SELECT name,applied_at FROM schema_migrations ORDER BY name')).rows, migrations);
    pass('API reconnect, resumed simulator ingestion, database restart durability, migrations not reapplied');
  } else {
    await stopSimulator();
    console.log('SKIP restart checks (add --restart to restart the local API and database)');
  }

  // Real time-based transitions; no SQL manipulation of production timestamps.
  const retryCommand = await request(`${path}/commands`, { token, body: { request_id: randomUUID(), type: 'ping' }, status: 201 });
  for (let attempt = 1; attempt <= 3; attempt++) {
    const delivered = await request(`${path}/commands/pending`, { token: device.token });
    assert.equal(delivered[0]?.id, retryCommand.id);
    assert.equal(delivered[0].attempts, attempt);
    assert.deepEqual(await request(`${path}/commands/pending`, { token: device.token }), []);
    await delay(10200);
  }
  assert.equal((await request(`${path}/commands`, { token })).find(row => row.id === retryCommand.id).status, 'timeout');
  await request(`${path}/commands/${retryCommand.id}/ack`, { token: device.token, body: { success: true }, status: 409 });
  pass('Real delivery leases, three attempts, timeout, and rejection of late acknowledgment');
  await until(async () => (await db.query('SELECT status FROM devices WHERE id=$1', [device.id])).rows[0].status === 'offline', 'Offline sweep did not run', 85000);
  const resumed = { ...reading, message_id: randomUUID(), ts: new Date().toISOString() };
  await request(`${path}/telemetry`, { token: device.token, body: resumed, status: 202 });
  assert.equal((await db.query('SELECT status FROM devices WHERE id=$1', [device.id])).rows[0].status, 'online');
  pass('Offline detection after stopped telemetry and return to online on a new reading');

  await request(path, { token, method: 'DELETE' });
  assert.equal(Number((await db.query('SELECT count(*) FROM telemetry WHERE device_id=$1', [device.id])).rows[0].count), 0);
  assert.equal(Number((await db.query('SELECT count(*) FROM commands WHERE device_id=$1', [device.id])).rows[0].count), 0);
  pass('Device deletion cascades to telemetry and commands');
  console.log(`Acceptance complete: ${passed} groups passed.`);
} finally {
  clearInterval(progress);
  await stopSimulator();
  for (const client of streams) client.close();
  try {
    await db.query('DELETE FROM devices WHERE owner_id = ANY($1::uuid[])', [users]);
    await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [users]);
  } finally { await db.end(); }
}
