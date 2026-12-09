import { connectStream } from '../../../scripts/stream-client.mjs';
import type { Client, Device, History, StreamEvent } from './types';
export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
export async function request<T>(path: string, token = '', method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  } catch { throw new ApiError('Cannot reach FleetSync. Check your connection and try again.', 0); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status === 429 ? 'Too many requests. Wait a minute, then try again.' : Array.isArray(data.message) ? data.message.join('. ') : data.message || `Request failed (${response.status})`, response.status);
  return data as T;
}
export function apiClient(token: string, unauthorized: () => void): Client {
  async function call<T>(path: string, method = 'GET', body?: unknown) {
    try { return await request<T>(path, token, method, body); }
    catch (error) { if (error instanceof ApiError && error.status === 401) unauthorized(); throw error; }
  }
  return {
    alerts: {
      load: id => call<import('./alerts-model').Snapshot>(`/devices/${id}/alerts`),
      save: async (id, metric, threshold, enabled) => { await call(`/devices/${id}/alerts/rules/${metric}`, 'PUT', { threshold, enabled }); },
    },
    devices: () => call<Device[]>('/devices'),
    history: (id, from, to) => call<History>(`/devices/${id}/telemetry?${new URLSearchParams({ from, to, limit: '1000' })}`),
    create: name => call<Device & { token: string }>('/devices', 'POST', { name }),
    rename: (id, name) => call<Device>(`/devices/${id}`, 'PATCH', { name }),
    remove: async id => { await call(`/devices/${id}`, 'DELETE'); },
    subscribe: (event, state) => connectStream(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/stream`, async () => token, { onEvent: (frame: StreamEvent) => event(frame), onState: state }),
  };
}
