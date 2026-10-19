import { useId } from 'react';
import type { Reading } from './types';
export function Chart({ rows, metric }: { rows: Reading[]; metric: 'temperature' | 'battery' }) {
  const gradient = useId().replaceAll(':', '');
  if (!rows.length) return <div className="chart-empty"><span className="empty-symbol">⌁</span><strong>No readings in this range</strong><p>Connect this device or choose a different time range.</p></div>;
  const data = rows.map(row => row[metric]);
  const low = metric === 'battery' ? 0 : Math.floor(Math.min(...data) - 3);
  const high = metric === 'battery' ? 100 : Math.ceil(Math.max(...data) + 3);
  const start = Date.parse(rows[0].ts), end = Math.max(start + 1, Date.parse(rows.at(-1)!.ts));
  const x = (row: Reading) => 50 + (Date.parse(row.ts) - start) / (end - start) * 690;
  const y = (value: number) => 190 - (value - low) / (high - low) * 160;
  const points = rows.map(row => `${x(row)},${y(row[metric])}`).join(' ');
  const unit = metric === 'battery' ? '%' : '°C';
  const time = (ts: string) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return <svg className="chart" viewBox="0 0 770 230" role="img" aria-label={`${metric} chart, ${rows.length} readings, latest ${data.at(-1)} ${unit}`}>
    <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#159b88" stopOpacity=".18"/><stop offset="100%" stopColor="#159b88" stopOpacity="0"/></linearGradient></defs>
    {[0, 1, 2, 3, 4].map(i => { const value = low + (high - low) * i / 4; return <g key={i}><line x1="50" y1={y(value)} x2="740" y2={y(value)} stroke="#e6eceb" strokeDasharray="3 5"/><text x="38" y={y(value) + 4} textAnchor="end">{Math.round(value)}</text></g>; })}
    <polygon points={`50,190 ${points} ${x(rows.at(-1)!)},190`} fill={`url(#${gradient})`}/><polyline points={points} fill="none" stroke="#168f7c" strokeWidth="2.5" strokeLinejoin="round"/>
    <circle cx={x(rows.at(-1)!)} cy={y(data.at(-1)!)} r="4" fill="#168f7c" stroke="white" strokeWidth="2"/>
    <text x="50" y="218">{time(rows[0].ts)}</text><text x="740" y="218" textAnchor="end">{time(rows.at(-1)!.ts)}</text>
  </svg>;
}
