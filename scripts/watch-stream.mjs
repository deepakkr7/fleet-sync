import { connectStream } from './stream-client.mjs';

const api = process.env.API_URL ?? 'http://localhost:3000';
const streamUrl = new URL('/stream', api);
streamUrl.protocol = streamUrl.protocol === 'https:' ? 'wss:' : 'ws:';
if (!process.env.WATCH_EMAIL || !process.env.WATCH_PASSWORD) throw new Error('Set WATCH_EMAIL and WATCH_PASSWORD to a registered owner account');
const client = connectStream(streamUrl.href, async () => {
  const response = await fetch(new URL('/auth/login', api), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.WATCH_EMAIL, password: process.env.WATCH_PASSWORD }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Login failed (${response.status})`);
  return (await response.json()).access_token;
}, {
  onEvent: event => console.log(JSON.stringify(event)),
  onState: state => console.log(`Stream: ${state}`),
});
process.on('SIGINT', () => { client.close(); });
process.on('SIGTERM', () => { client.close(); });
