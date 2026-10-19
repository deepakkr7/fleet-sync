// Execution is idempotent for the supported ping/set_interval operations.
export async function pollCommands(api, device, state, signal, fetcher = fetch) {
  const headers = { Authorization: `Bearer ${device.token}`, 'Content-Type': 'application/json' };
  const response = await fetcher(new URL(`/devices/${device.id}/commands/pending`, api), { headers, signal });
  if (!response.ok) throw new Error(`Command poll failed (${response.status})`);
  for (const command of await response.json()) {
    let success = state.completed.get(command.id);
    if (success === undefined) {
      success = command.type === 'ping';
      if (command.type === 'set_interval') {
        const seconds = command.payload.interval_seconds;
        success = Number.isInteger(seconds) && seconds >= 1 && seconds <= 3600;
        if (success) state.interval = seconds * 1000;
      }
      state.completed.set(command.id, success);
      if (state.completed.size > 1000) state.completed.delete(state.completed.keys().next().value);
    }
    const ack = await fetcher(new URL(`/devices/${device.id}/commands/${command.id}/ack`, api), { method: 'POST', headers, body: JSON.stringify({ success }), signal });
    if (!ack.ok && ack.status !== 409) throw new Error(`Command acknowledgment failed (${ack.status})`);
  }
}
