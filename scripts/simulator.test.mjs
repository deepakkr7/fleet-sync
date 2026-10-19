import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';

test('simulator retries the same message after a server failure and stops cleanly', { timeout: 10000 }, async () => {
  const readings = [];
  let accepted;
  const sent = new Promise(resolve => { accepted = resolve; });
  const token = 'b'.repeat(64);
  const server = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, `Bearer ${token}`);
    let body = '';
    for await (const chunk of req) body += chunk;
    readings.push(JSON.parse(body));
    res.writeHead(readings.length === 1 ? 500 : 202);
    res.end('{}');
    if (readings.length === 2) accepted();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const child = spawn(process.execPath, ['scripts/simulator.mjs'], {
    env: { ...process.env, API_URL: `http://127.0.0.1:${server.address().port}`, SIM_DEVICE_ID: 'de305d54-75b4-431b-adb2-eb6b9e546014', SIM_DEVICE_TOKEN: token, SIM_INTERVAL_MS: '1000', SIM_DISCONNECT_RATE: '0', SIM_DEVICES_FILE: '', SIM_COMMANDS: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', chunk => { logs += chunk; });
  child.stderr.on('data', chunk => { logs += chunk; });
  try {
    await Promise.race([sent, once(child, 'exit').then(() => { throw new Error(`Simulator exited early: ${logs}`); })]);
    assert.deepEqual(readings[0], readings[1]);
    assert.ok(!logs.includes(token));
  } finally {
    child.kill('SIGTERM');
    await once(child, 'exit');
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
