import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { pollCommands } from './command-worker.mjs';
import { simulatedValues } from './simulator-readings.mjs';

const api = process.env.API_URL ?? 'http://localhost:3000';
const interval = Number(process.env.SIM_INTERVAL_MS ?? 5000);
const disconnectRate = Number(process.env.SIM_DISCONNECT_RATE ?? 0.05);
const profile = process.env.SIM_PROFILE ?? 'random';
if (!['random', 'alerts'].includes(profile)) throw new Error('SIM_PROFILE must be random or alerts');
const devices = process.env.SIM_DEVICES_FILE
  ? JSON.parse(await readFile(process.env.SIM_DEVICES_FILE, 'utf8'))
  : [{ id: process.env.SIM_DEVICE_ID, token: process.env.SIM_DEVICE_TOKEN }];
if (!Number.isFinite(interval) || interval < 1000) throw new Error('SIM_INTERVAL_MS must be at least 1000');
if (!Number.isFinite(disconnectRate) || disconnectRate < 0 || disconnectRate > 1) throw new Error('SIM_DISCONNECT_RATE must be between 0 and 1');
if (!Array.isArray(devices) || !devices.length || devices.length > 100) throw new Error('Provide 1–100 devices');
for (const device of devices) {
  if (typeof device.id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(device.id) || typeof device.token !== 'string' || !/^[a-f0-9]{64}$/.test(device.token)) throw new Error('Set valid SIM_DEVICE_ID and SIM_DEVICE_TOKEN, or provide SIM_DEVICES_FILE');
}
const abort = new AbortController();
process.on('SIGINT', () => abort.abort());
process.on('SIGTERM', () => abort.abort());

async function send(device, reading) {
  for (let attempt = 0; attempt < 5 && !abort.signal.aborted; attempt++) {
    try {
      const response = await fetch(new URL(`/devices/${device.id}/telemetry`, api), {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${device.token}` },
        body: JSON.stringify(reading), signal: AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]),
      });
      if (response.ok) { console.log(`${device.id}: accepted ${reading.message_id}`); return; }
      if (response.status < 500 && response.status !== 429) throw new Error(`Fatal HTTP ${response.status}`);
      console.warn(`${device.id}: HTTP ${response.status}; retrying`);
    } catch (error) {
      if (abort.signal.aborted) return;
      if (error.message.startsWith('Fatal')) throw error;
      console.warn(`${device.id}: connection failed; retrying`);
    }
    await delay(Math.min(30000, 1000 * 2 ** attempt), undefined, { signal: abort.signal });
  }
  console.warn(`${device.id}: abandoned reading after retry limit`);
}
async function simulate(device) {
  let step = 0;
  const state = { interval, completed: new Map(), disconnected: false };
  async function commands() {
    if (process.env.SIM_COMMANDS !== '1') return;
    while (!abort.signal.aborted) {
      if (!state.disconnected) {
        try { await pollCommands(api, device, state, AbortSignal.any([abort.signal, AbortSignal.timeout(10000)])); }
        catch { if (!abort.signal.aborted) console.warn(`${device.id}: command connection failed; retrying`); }
      }
      await delay(3000, undefined, { signal: abort.signal });
    }
  }
  const commandTask = commands();
  // Handle cancellation immediately, then await cleanup below.
  commandTask.catch(() => {});
  try {
  while (!abort.signal.aborted) {
    if (Math.random() < disconnectRate) {
      console.log(`${device.id}: simulating 75-second disconnection`);
      state.disconnected = true;
      await delay(75000, undefined, { signal: abort.signal });
      state.disconnected = false;
    }
    await send(device, { message_id: randomUUID(), ts: new Date().toISOString(), ...simulatedValues(profile, step++) });
    await delay(state.interval, undefined, { signal: abort.signal });
  }
  } finally { abort.abort(); await commandTask.catch(() => {}); }
}
try { await Promise.all(devices.map(simulate)); }
catch (error) {
  abort.abort();
  if (error.name !== 'AbortError') { console.error(error.message); process.exitCode = 1; }
}
