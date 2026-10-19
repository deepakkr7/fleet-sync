import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { JwtService } from '@nestjs/jwt';
import { WebSocket } from 'ws';
import { StreamService } from '../src/stream';
import { Database } from '../src/database';

test('real WebSocket connections authenticate and isolate owner events', { timeout: 10000 }, async () => {
  const jwt = new JwtService({ secret: 'test-secret-at-least-32-characters', signOptions: { issuer: 'fleetsync', audience: 'fleetsync-clients', expiresIn: '1m' } });
  const db = { pool: { query: async (_sql: string, values: string[]) => ({ rows: [{ id: values[0] }] }) } } as unknown as Database;
  const service = new StreamService(jwt, db);
  const server = createServer();
  service.attach(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as { port: number };
  const clients: WebSocket[] = [];
  try {
    const connect = async (owner: string) => {
      const socket = new WebSocket(`ws://127.0.0.1:${address.port}/stream`);
      clients.push(socket);
      await once(socket, 'open');
      const ready = once(socket, 'message');
      socket.send(JSON.stringify({ type: 'auth', token: await jwt.signAsync({ sub: owner }) }));
      assert.equal(JSON.parse((await ready)[0].toString()).type, 'ready');
      return socket;
    };
    const a = await connect('owner-a');
    const b = await connect('owner-b');
    const framesA: unknown[] = [];
    const framesB: unknown[] = [];
    a.on('message', data => framesA.push(JSON.parse(data.toString())));
    b.on('message', data => framesB.push(JSON.parse(data.toString())));
    const deliveredA = once(a, 'message');
    service.publish('owner-a', { type: 'telemetry', data: { device_id: 'sensor-a' } });
    await deliveredA;
    const deliveredB = once(b, 'message');
    service.publish('owner-b', { type: 'device_status', data: { device_id: 'sensor-b', status: 'online' } });
    await deliveredB;
    assert.deepEqual(framesA, [{ type: 'telemetry', data: { device_id: 'sensor-a' } }]);
    assert.deepEqual(framesB, [{ type: 'device_status', data: { device_id: 'sensor-b', status: 'online' } }]);
    const bad = new WebSocket(`ws://127.0.0.1:${address.port}/stream`);
    clients.push(bad);
    await once(bad, 'open');
    const rejected = once(bad, 'close');
    bad.send(JSON.stringify({ type: 'auth', token: 'forged-token' }));
    assert.equal((await rejected)[0], 4401);
  } finally {
    clients.forEach(socket => socket.terminate());
    service.onModuleDestroy();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
