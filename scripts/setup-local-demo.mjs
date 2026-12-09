// Creates a usable local demo; credentials stay in the ignored .env file.
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { Pool } from 'pg';

const api = process.env.API_URL ?? 'http://localhost:3000';
if (!['localhost', '127.0.0.1'].includes(new URL(api).hostname) ||
    !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) {
  throw new Error('Demo setup is limited to the local development stack.');
}
async function save(values) {
  let contents = await readFile('.env', 'utf8');
  for (const [key, value] of Object.entries(values)) {
    const line = new RegExp(`^${key}=.*$`, 'm');
    contents = line.test(contents) ? contents.replace(line, () => `${key}=${value}`) : `${contents.trimEnd()}\n${key}=${value}\n`;
  }
  await writeFile('.env', contents);
}
const email = process.env.WATCH_EMAIL || `developer-${randomBytes(5).toString('hex')}@example.test`;
const password = process.env.WATCH_PASSWORD || randomBytes(24).toString('hex');
if (process.env.WATCH_EMAIL && !process.env.WATCH_PASSWORD) throw new Error('Existing WATCH_EMAIL requires its password; credentials will not be reset.');
await save({ WATCH_EMAIL: email, WATCH_PASSWORD: password });
async function call(path, body, token, statuses = [200, 201]) {
  const response = await fetch(new URL(path, api), {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000),
  });
  if (!statuses.includes(response.status)) throw new Error(`${path} failed (${response.status})`);
  return response.json();
}
await call('/auth/register', { email, password }, undefined, [201, 409]);
const token = (await call('/auth/login', { email, password })).access_token;
const user = await call('/auth/me', undefined, token);
const db = new Pool({ connectionString: process.env.DATABASE_URL });
try { await db.query("UPDATE users SET role='admin' WHERE id=$1", [user.id]); }
finally { await db.end(); }
const devices = await call('/devices', undefined, token);
let id = process.env.SIM_DEVICE_ID;
let credential = process.env.SIM_DEVICE_TOKEN;
if (!id || !devices.some(device => device.id === id)) {
  const device = await call('/devices', { name: 'Local simulator' }, token);
  id = device.id; credential = device.token;
} else if (!credential) {
  throw new Error('Existing simulator device has no saved token. Choose a new registration; tokens cannot be recovered.');
}
await save({ SIM_DEVICE_ID: id, SIM_DEVICE_TOKEN: credential, SIM_COMMANDS: '1', SIM_DISCONNECT_RATE: '0' });
await writeFile('apps/mobile/.env.acceptance.json', JSON.stringify({
  API_URL: 'http://127.0.0.1:3000', TEST_EMAIL: email, TEST_PASSWORD: password, TEST_DEVICE_ID: id,
}, null, 2));
console.log('Local admin and simulator device are ready. Login credentials are in .env (WATCH_EMAIL / WATCH_PASSWORD).');
console.log('Ignored Flutter test configuration written to apps/mobile/.env.acceptance.json.');
