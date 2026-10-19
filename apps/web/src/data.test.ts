import { describe, it, expect } from 'vitest';
import { mergeReadings } from './data';
import type { Reading } from './types';
const row = (id: string, ts: string, device = 'a') => ({ message_id: id, device_id: device, ts, received_at: ts, battery: 80, temperature: 24, status: 'ok' } as Reading);
describe('reconciling history and live data', () => {
  it('deduplicates overlapping live messages and sorts by timestamp', () => {
    const a = row('a', '2026-10-17T00:00:00Z');
    const b = row('b', '2026-10-17T01:00:00Z');
    expect(mergeReadings([b], [a, b], 'a', 0, Infinity)).toEqual([a, b]);
  });
  it('excludes other devices and readings outside the selected window', () => {
    const a = row('a', '2026-10-17T00:00:00Z');
    expect(mergeReadings([], [a, row('b', a.ts, 'b')], 'a', Date.parse(a.ts), Date.parse(a.ts))).toEqual([a]);
    expect(mergeReadings([], [a], 'a', Date.parse(a.ts) + 1, Infinity)).toEqual([]);
  });
  it('bounds the buffer to the latest 1000 readings', () => {
    const rows = Array.from({length: 1002}, (_, i) => row(String(i), new Date(i * 1000).toISOString()));
    const merged = mergeReadings([], rows, 'a', 0, Infinity);
    expect(merged).toHaveLength(1000);
    expect(merged[0].message_id).toBe('2');
  });
});
