import type { Reading } from './types';
export function mergeReadings(existing: Reading[], incoming: Reading[], device: string, from: number, to: number): Reading[] {
  const rows = new Map<string, Reading>();
  for (const row of [...existing, ...incoming]) {
    const ts = Date.parse(row.ts);
    if (row.device_id === device && ts >= from && ts <= to) rows.set(row.message_id, row);
  }
  return [...rows.values()].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts) || a.message_id.localeCompare(b.message_id)).slice(-1000);
}
export function lastSeen(value: string | null) {
  if (!value) return 'Never connected';
  const seconds = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 1000));
  return seconds < 60 ? `${seconds}s ago` : seconds < 3600 ? `${Math.floor(seconds / 60)}m ago` : `${Math.floor(seconds / 3600)}h ago`;
}
