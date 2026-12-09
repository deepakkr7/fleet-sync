export type Device = { id: string; name: string; owner_id: string; status: 'online' | 'offline'; last_seen_at: string | null; created_at: string };
export type Reading = { device_id: string; message_id: string; ts: string; received_at: string; battery: number; temperature: number; status: 'ok' | 'warning' | 'error' };
export type StreamEvent = { type: 'telemetry'; data: Reading } | { type: 'device_status'; data: { device_id: string; status: Device['status']; last_seen_at: string } };
export type History = { items: Reading[]; truncated: boolean };
export type Session = { token: string; email: string; role: 'admin' | 'viewer'; expires: number; demo: boolean };
export type Client = {
  alerts?: import('./alerts-model').AlertsClient;
  devices(): Promise<Device[]>;
  history(id: string, from: string, to: string): Promise<History>;
  create(name: string): Promise<Device & { token: string }>;
  rename(id: string, name: string): Promise<Device>;
  remove(id: string): Promise<void>;
  subscribe(event: (event: StreamEvent) => void, state: (state: string) => void): { close(): void };
};
