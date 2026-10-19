import type { Client, Device, Reading, StreamEvent } from './types';
export function demoClient(): Client {
  const now = Date.now();
  let devices: Device[] = ['Warehouse sensor', 'Cold storage · A', 'Loading bay', 'Delivery unit · 04', 'Workshop monitor', 'Cold storage · B'].map((name, index) => ({ id: `demo-${index + 1}`, name, owner_id: 'demo', status: index === 3 ? 'offline' : 'online', last_seen_at: new Date(now - (index === 3 ? 7200000 : 4000)).toISOString(), created_at: new Date(now - 86400000 * 12).toISOString() }));
  const values = new Map<string, Reading[]>();
  function reading(device: Device, timestamp: number, index: number): Reading {
    const temperature = +(23 + Math.sin(index * 0.6) * 2 + (device.id === 'demo-2' ? -16 : 0)).toFixed(1);
    return { device_id: device.id, message_id: crypto.randomUUID(), ts: new Date(timestamp).toISOString(), received_at: new Date(timestamp).toISOString(), temperature, battery: +(89 - index * 0.04).toFixed(1), status: 'ok' };
  }
  devices.forEach(device => values.set(device.id, Array.from({length: 60}, (_, i) => reading(device, now - (59 - i) * 60000, i))));
  return {
    devices: async () => devices.map(device => ({ ...device })),
    history: async (id, from, to) => ({ items: (values.get(id) ?? []).filter(row => row.ts >= from && row.ts <= to), truncated: false }),
    create: async name => {
      const device: Device = { id: crypto.randomUUID(), name, owner_id: 'demo', status: 'offline', last_seen_at: null, created_at: new Date().toISOString() };
      devices = [device, ...devices];
      return { ...device, token: 'demo-credential-not-valid-on-the-api' };
    },
    rename: async (id, name) => { devices = devices.map(device => device.id === id ? { ...device, name } : device); return devices.find(device => device.id === id)!; },
    remove: async id => { devices = devices.filter(device => device.id !== id); values.delete(id); },
    subscribe: (event, state) => {
      state('connected');
      let step = 60;
      const timer = setInterval(() => {
        step++;
        for (const device of devices.filter(item => item.status === 'online')) {
          const row = reading(device, Date.now(), step);
          device.last_seen_at = row.received_at;
          values.set(device.id, [...(values.get(device.id) ?? []), row].slice(-1000));
          event({ type: 'telemetry', data: row } as StreamEvent);
        }
      }, 5000);
      return { close: () => clearInterval(timer) };
    },
  };
}
