// Browser-compatible reconnect helper. getToken is called on every connection.
export function connectStream(url, getToken, { onEvent = () => {}, onState = () => {}, WebSocketImpl = globalThis.WebSocket, retryDelay = attempt => Math.min(30000, 1000 * 2 ** Math.min(attempt, 5)) + Math.random() * 250 } = {}) {
  let stopped = false;
  let socket;
  let timer;
  let handshake;
  let attempt = 0;
  function retry() {
    if (!stopped) timer = setTimeout(open, retryDelay(attempt++));
  }
  async function open() {
    if (stopped) return;
    onState('connecting');
    try {
      const token = await getToken();
      if (stopped) return;
      socket = new WebSocketImpl(url);
      handshake = setTimeout(() => socket.close(), 7000);
      socket.onopen = () => socket.send(JSON.stringify({ type: 'auth', token }));
      socket.onmessage = event => {
        let frame;
        try { frame = JSON.parse(event.data); } catch { return; }
        if (frame.type === 'ready') { clearTimeout(handshake); attempt = 0; onState('connected'); }
        else onEvent(frame);
      };
      socket.onerror = () => {}; // close schedules the retry.
      socket.onclose = () => { clearTimeout(handshake); onState('disconnected'); retry(); };
    } catch { onState('disconnected'); retry(); }
  }
  void open();
  return { close() { stopped = true; clearTimeout(timer); clearTimeout(handshake); socket?.close(); } };
}
