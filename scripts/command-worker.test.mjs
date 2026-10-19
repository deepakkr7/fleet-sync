import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pollCommands } from './command-worker.mjs';
test('command worker applies an interval once and acknowledges redelivery', async () => {
  const state = { interval: 5000, completed: new Map() };
  const acknowledgments = [];
  const fetcher = async (_url, options) => {
    if (options.method === 'POST') { acknowledgments.push(JSON.parse(options.body)); return { ok: true }; }
    return { ok: true, json: async () => [{ id: 'command', type: 'set_interval', payload: { interval_seconds: 10 } }] };
  };
  await pollCommands('http://localhost', { id: 'device', token: 'secret' }, state, undefined, fetcher);
  assert.equal(state.interval, 10000);
  state.interval = 20000;
  await pollCommands('http://localhost', { id: 'device', token: 'secret' }, state, undefined, fetcher);
  assert.equal(state.interval, 20000);
  assert.deepEqual(acknowledgments, [{ success: true }, { success: true }]);
});
test('command worker rejects unsupported operations without applying them', async () => {
  const state = { interval: 5000, completed: new Map() };
  await pollCommands('http://localhost', { id: 'device', token: 'secret' }, state, undefined, async (_url, options) => {
    if (options.method === 'POST') { assert.deepEqual(JSON.parse(options.body), { success: false }); return { ok: true }; }
    return { ok: true, json: async () => [{ id: 'command', type: 'set_interval', payload: { interval_seconds: -1 } }] };
  });
  assert.equal(state.interval, 5000);
});
