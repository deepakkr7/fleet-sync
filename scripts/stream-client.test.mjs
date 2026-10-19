import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectStream } from './stream-client.mjs';

test('client authenticates again after disconnect and stops retrying on close', { timeout: 2000 }, async () => {
  const sockets = [];
  let tokens = 0;
  let ready;
  const secondConnection = new Promise(resolve => { ready = resolve; });
  class FakeSocket {
    constructor() {
      sockets.push(this);
      queueMicrotask(() => this.onopen());
    }
    send(raw) {
      assert.equal(JSON.parse(raw).token, `token-${sockets.length}`);
      this.onmessage({ data: '{"type":"ready"}' });
      if (sockets.length === 1) this.onclose();
      else ready();
    }
    close() { this.onclose(); }
  }
  const client = connectStream('ws://test/stream', async () => `token-${++tokens}`, { WebSocketImpl: FakeSocket, retryDelay: () => 0 });
  await secondConnection;
  client.close();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(tokens, 2);
  assert.equal(sockets.length, 2);
});
