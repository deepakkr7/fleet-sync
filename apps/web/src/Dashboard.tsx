import { useEffect, useRef, useState } from 'react';
import { Brand } from './App';
import { Chart } from './Chart';
import { Alerts } from './Alerts';
import { lastSeen, mergeReadings } from './data';
import type { Client, Device, Reading, Session, StreamEvent } from './types';

type Range = { mode: 'live' | 'custom'; from: number; to: number };
type Action = { kind: 'create' } | { kind: 'rename' | 'delete'; device: Device };
const initialRange = (): Range => ({ mode: 'live', from: Date.now() - 3600000, to: Date.now() });
const dateInput = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const formatValue = (value: number | undefined, unit: string) => value === undefined ? '—' : `${value.toFixed(1)}${unit}`;

export function Dashboard({ client, session, logout }: { client: Client; session: Session; logout: () => void }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [selected, setSelected] = useState('');
  const [rows, setRows] = useState<Reading[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [truncated, setTruncated] = useState(false);
  const [connection, setConnection] = useState('connecting');
  const [range, setRange] = useState<Range>(initialRange);
  const [from, setFrom] = useState(dateInput(Date.now() - 3600000));
  const [to, setTo] = useState(dateInput(Date.now()));
  const [rangeError, setRangeError] = useState('');
  const [page, setPage] = useState<'overview' | 'devices' | 'activity'>('overview');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [metric, setMetric] = useState<'temperature' | 'battery'>('temperature');
  const [events, setEvents] = useState<(StreamEvent & { key: number })[]>([]);
  const [action, setAction] = useState<Action | null>(null);
  const live = useRef<Reading[]>([]);
  const statusUpdates = useRef(new Map<string, Partial<Device>>());
  const latestSelection = useRef({ selected, range });
  latestSelection.current = { selected, range };
  useEffect(() => {
    let active = true;
    const connection = client.subscribe(event => {
      if (!active) return;
      setEvents(current => [{ ...event, key: performance.now() + Math.random() }, ...current].slice(0, 50));
      const data = event.data;
      const update: Partial<Device> = event.type === 'telemetry' ? { status: 'online', last_seen_at: event.data.received_at } : { status: event.data.status, last_seen_at: event.data.last_seen_at };
      statusUpdates.current.set(data.device_id, update);
      setDevices(current => current.map(device => device.id === data.device_id ? { ...device, ...update } : device));
      if (event.type === 'telemetry') {
        live.current = [...live.current, event.data].slice(-2000);
        const { selected, range } = latestSelection.current;
        const end = range.mode === 'live' ? Date.now() + 300000 : range.to;
        const start = range.mode === 'live' ? Date.now() - 3600000 : range.from;
        setRows(current => mergeReadings(current, [event.data], selected, start, end));
      }
    }, state => { if (active) { setConnection(state); if (state === 'connected') setRefresh(current => current + 1); } });
    return () => { active = false; connection.close(); };
  }, [client]);
  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    statusUpdates.current.clear();
    client.devices().then(list => {
      if (!active) return;
      setDevices(list.map(device => ({ ...device, ...statusUpdates.current.get(device.id) })));
      setSelected(current => list.some(device => device.id === current) ? current : list[0]?.id ?? '');
    }).catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [client, refresh]);
  useEffect(() => {
    let active = true;
    setRows([]); setTruncated(false); setHistoryError('');
    if (!selected) { setHistoryLoading(false); return; }
    setHistoryLoading(true);
    const end = range.mode === 'live' ? Date.now() : range.to;
    const start = range.mode === 'live' ? end - 3600000 : range.from;
    client.history(selected, new Date(start).toISOString(), new Date(end).toISOString()).then(history => {
      if (!active) return;
      setRows(mergeReadings(history.items, live.current, selected, start, range.mode === 'live' ? Date.now() + 300000 : end));
      setTruncated(history.truncated);
    }).catch(error => { if (active) setHistoryError(error.message); }).finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [client, selected, range, refresh]);
  const device = devices.find(item => item.id === selected);
  const latest = rows.at(-1);
  const online = devices.filter(item => item.status === 'online').length;
  const visible = devices.filter(item => item.name.toLowerCase().includes(search.toLowerCase()) && (filter === 'all' || item.status === filter));
  function applyRange(event: React.FormEvent) {
    event.preventDefault();
    const start = new Date(from).getTime(), end = new Date(to).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || end - start > 31 * 86400000) { setRangeError('Choose an ordered range of no more than 31 days.'); return; }
    setRangeError(''); setRange({ mode: 'custom', from: start, to: end });
  }
  return <div className="app-shell"><aside className="sidebar"><Brand/><span className="nav-label">WORKSPACE</span><nav aria-label="Main navigation">{([['overview', '▦', 'Fleet overview'], ['devices', '▤', 'Device registry'], ['activity', '⌁', 'Live activity']] as const).map(([key, icon, label]) => <button key={key} className={page === key ? 'nav-item active' : 'nav-item'} aria-current={page === key ? 'page' : undefined} onClick={() => setPage(key)}><span aria-hidden="true">{icon}</span>{label}{key === 'devices' && <small>{devices.length}</small>}</button>)}</nav><div className="sidebar-bottom"><div className="connection-card"><span className={`dot ${connection === 'connected' ? 'online' : 'offline'}`}/><div><strong>{connection === 'connected' ? session.demo ? 'Demo stream active' : 'Stream connected' : 'Reconnecting…'}</strong><small>{session.demo ? 'Generated sample readings' : 'Live device updates'}</small></div></div><div className="profile"><span className="avatar">{session.email[0].toUpperCase()}</span><div><strong>{session.demo ? 'Demo workspace' : session.email.split('@')[0]}</strong><small>{session.role === 'admin' ? 'Administrator' : 'Viewer'}</small></div></div></div></aside>
    <div className="workspace"><header className="topbar"><span>Workspace <span className="breadcrumb">/</span> <strong>{page === 'overview' ? 'Overview' : page === 'devices' ? 'Devices' : 'Activity'}</strong></span><span className="topbar-right"><span className="timezone">{Intl.DateTimeFormat().resolvedOptions().timeZone}</span><span className="workspace-tag">{session.demo ? 'DEMO' : 'MY FLEET'}</span><button className="text-button" onClick={logout}>Sign out</button></span></header><main className="main-content">
      {session.demo && <div className="demo-banner"><span><strong>Demo workspace</strong> · Sample data, updating every 5 seconds. Changes reset when you leave.</span><button onClick={logout}>Connect your fleet →</button></div>}
      <div className="page-heading"><div><span className="eyebrow">YOUR CONNECTED OPERATIONS</span><h1>{page === 'overview' ? 'Fleet overview' : page === 'devices' ? 'Device registry' : 'Live activity'}<span className="heading-dot">.</span></h1><p className="muted">{page === 'activity' ? 'The latest signals from your connected devices.' : 'A clear view of every device. All in one place.'}</p></div><div className="heading-actions"><button className="secondary" disabled={loading} onClick={() => setRefresh(value => value + 1)}>↻ Refresh</button>{session.role === 'admin' && <button className="primary" onClick={() => setAction({ kind: 'create' })}>＋ Add device</button>}</div></div>
      {error && <div className="error" role="alert">{error} <button className="text-button" onClick={() => setRefresh(value => value + 1)}>Retry</button></div>}
      <div className="stats"><Stat label="TOTAL DEVICES" value={devices.length} detail="In your workspace" icon="▦"/><Stat label="ONLINE NOW" value={online} detail="Receiving telemetry" icon="↗" green/><Stat label="OFFLINE" value={devices.length - online} detail="Awaiting a connection" icon="◷"/><Stat label="STREAM STATUS" value={connection === 'connected' ? 'Connected' : 'Reconnecting'} detail={session.demo ? 'Sample data stream' : 'Automatic reconnect enabled'} icon="⌁" green={connection === 'connected'}/></div>
      {page === 'overview' && selected && (client.alerts ? <Alerts key={selected} client={client.alerts} device={selected} admin={session.role === 'admin'}/> : <p>Threshold alerts are available when connected to the API.</p>)}
      {page === 'overview' && <section className="panel telemetry-panel"><div className="panel-heading"><div><span className="eyebrow">DEVICE INSIGHTS</span><h2>Telemetry at a glance</h2></div><label className="device-select"><span className="sr-only">Selected device</span><select value={selected} onChange={event => setSelected(event.target.value)}><option value="" disabled>Select a device</option>{devices.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label></div>
        <div className="telemetry-layout"><div className="chart-area"><div className="chart-toolbar"><div className="segmented" aria-label="Chart metric"><button aria-pressed={metric === 'temperature'} className={metric === 'temperature' ? 'chosen' : ''} onClick={() => setMetric('temperature')}>Temperature</button><button aria-pressed={metric === 'battery'} className={metric === 'battery' ? 'chosen' : ''} onClick={() => setMetric('battery')}>Battery</button></div><button className={`range-chip ${range.mode === 'live' ? 'live' : ''}`} onClick={() => { setRange(initialRange()); setRangeError(''); }}><span className="dot online"/> Live · 1 hour</button></div>
          {historyError ? <div className="error" role="alert">{historyError}</div> : historyLoading ? <div className="chart-empty" role="status">Loading readings…</div> : <Chart rows={rows} metric={metric}/>}
          {truncated && <p className="notice">This range has more than 1,000 readings. Narrow the range to see a complete chart.</p>}
          <form className="range-form" onSubmit={applyRange}><label>From<input type="datetime-local" required value={from} onChange={event => setFrom(event.target.value)}/></label><span className="range-arrow">→</span><label>To<input type="datetime-local" required value={to} onChange={event => setTo(event.target.value)}/></label><button className="secondary" disabled={!selected}>Apply range</button></form>{rangeError && <p className="error" role="alert">{rangeError}</p>}
        </div><aside className="reading-summary"><div className="summary-label">{range.mode === 'live' ? 'LATEST IN WINDOW' : 'LATEST IN RANGE'}<span className={`dot ${device?.status ?? 'offline'}`}/></div><span className="reading-caption">Temperature</span><strong className="reading-number">{formatValue(latest?.temperature, '°')}<span>C</span></strong><div className="battery-row"><span>Battery level</span><strong>{formatValue(latest?.battery, '%')}</strong></div><div className="battery-track"><span style={{ width: `${latest?.battery ?? 0}%` }}/></div><dl><div><dt>Device health</dt><dd>{latest?.status ?? 'No reading'}</dd></div><div><dt>Readings shown</dt><dd>{rows.length}</dd></div><div><dt>Latest timestamp</dt><dd>{latest ? new Date(latest.ts).toLocaleTimeString() : '—'}</dd></div></dl><span className="summary-foot">{device ? device.name : 'Choose a device to view insights'}</span></aside></div></section>}
      {page !== 'activity' && <section className="panel device-panel"><div className="panel-heading"><div><h2>Your devices <span className="count-tag">{devices.length}</span></h2><p className="muted small">Monitor connections and manage your fleet.</p></div><div className="table-controls"><label className="search"><span aria-hidden="true">⌕</span><input aria-label="Search devices" placeholder="Search devices…" value={search} onChange={event => setSearch(event.target.value)}/></label><select aria-label="Filter status" value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All statuses</option><option value="online">Online</option><option value="offline">Offline</option></select></div></div><div className="table-scroll"><table><thead><tr><th>DEVICE</th><th>CONNECTION</th><th>LAST SEEN</th><th>DEVICE ID</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{visible.map(item => <tr key={item.id} className={selected === item.id ? 'selected-row' : ''}><td><button className="device-name" onClick={() => { setSelected(item.id); setPage('overview'); }}><span className="device-icon">▣</span>{item.name}</button></td><td><span className={`status-pill ${item.status}`}><span className={`dot ${item.status}`}/>{item.status}</span></td><td className="muted">{lastSeen(item.last_seen_at)}</td><td className="mono">{item.id.slice(0, 12)}</td><td className="row-actions">{session.role === 'admin' ? <><button aria-label={`Rename ${item.name}`} onClick={() => setAction({ kind: 'rename', device: item })}>Rename</button><button aria-label={`Delete ${item.name}`} onClick={() => setAction({ kind: 'delete', device: item })}>Delete</button></> : <span className="muted small">View only</span>}</td></tr>)}</tbody></table></div>{!visible.length && <div className="empty-state"><strong>{loading ? 'Loading your devices…' : devices.length ? 'No matching devices' : 'Your fleet starts here'}</strong><p>{devices.length ? 'Try another name or status filter.' : session.role === 'admin' ? 'Add a device, then connect it to start receiving readings.' : 'There are no devices assigned to your account. Ask an administrator for access.'}</p></div>}<div className="table-footer">Showing {visible.length} of {devices.length} devices <span>Registry returns up to 100 devices</span></div></section>}
      {page === 'activity' && <section className="panel activity"><div className="panel-heading"><h2>Incoming signals</h2><span className="count-tag">Latest 50 events</span></div>{events.length ? events.map(event => <div className="activity-row" key={event.key}><span className="device-icon">⌁</span><div><strong>{devices.find(device => device.id === event.data.device_id)?.name ?? event.data.device_id}</strong><p>{event.type === 'telemetry' ? `${event.data.temperature}°C · ${event.data.battery}% battery · ${event.data.status}` : `Device is ${event.data.status}`}</p></div><span className="muted small">{new Date(event.type === 'telemetry' ? event.data.received_at : event.data.last_seen_at).toLocaleTimeString()}</span></div>) : <div className="empty-state"><strong>Listening for your next signal</strong><p>New telemetry and connection changes will appear here.</p></div>}</section>}
      <footer className="page-footer"><span><span className="dot online"/> FleetSync / Device monitoring</span><span>All timestamps shown in your local timezone</span></footer>
    </main></div>{action && <DeviceDialog action={action} client={client} close={() => setAction(null)} changed={() => setRefresh(value => value + 1)} demo={session.demo}/>}</div>;
}

function Stat({ label, value, detail, icon, green = false }: { label: string; value: string | number; detail: string; icon: string; green?: boolean }) { return <section className="stat"><div className="stat-top"><span>{label}</span><span className={green ? 'stat-icon green' : 'stat-icon'}>{icon}</span></div><strong className={typeof value === 'string' ? 'stat-value text' : 'stat-value'}>{value.toString().padStart(typeof value === 'number' ? 2 : 0, '0')}</strong><small>{green && <span className="dot online"/>}{detail}</small></section>; }

function DeviceDialog({ action, client, close, changed, demo }: { action: Action; client: Client; close: () => void; changed: () => void; demo: boolean }) {
  const [name, setName] = useState(action.kind === 'create' ? '' : action.device.name);
  const [credential, setCredential] = useState<{ id: string; token: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    dialog.current?.querySelector<HTMLElement>('input, button')?.focus();
    return () => previous?.focus();
  }, []);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      if (action.kind === 'create') { const created = await client.create(name.trim()); setCredential({ id: created.id, token: created.token }); changed(); }
      else { if (action.kind === 'rename') await client.rename(action.device.id, name.trim()); else await client.remove(action.device.id); changed(); close(); }
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  return <div className="modal-backdrop"><div className="modal" ref={dialog} role="dialog" aria-modal="true" aria-labelledby="dialog-title" onKeyDown={event => {
    if (event.key === 'Escape' && !busy && !credential) close();
    if (event.key === 'Tab') { const controls = [...dialog.current!.querySelectorAll<HTMLElement>('button:not(:disabled), input, textarea')]; const first = controls[0], last = controls.at(-1); if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); } }
  }}><span className="eyebrow">DEVICE REGISTRY</span><h2 id="dialog-title">{credential ? 'Your device is ready' : action.kind === 'create' ? 'Add a device' : action.kind === 'rename' ? 'Rename device' : 'Delete this device?'}</h2>{error && <p className="error" role="alert">{error}</p>}{credential ? <><p>{demo ? 'This is a sample credential for demo mode.' : 'Save this token now. It is shown only once and is required to connect your device.'}</p><label>Device ID<input readOnly value={credential.id}/></label><label>Device token<textarea readOnly rows={3} value={credential.token}/></label><button className="primary wide" onClick={close}>I’ve saved the credentials</button></> : <form onSubmit={submit}>{action.kind === 'delete' ? <p><strong>{action.device.name}</strong> and all its telemetry history will be permanently removed. This cannot be undone.</p> : <label>Device name<input required maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Warehouse sensor"/></label>}<div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={close}>Cancel</button><button className={action.kind === 'delete' ? 'danger' : 'primary'} disabled={busy || (action.kind !== 'delete' && !name.trim())}>{busy ? 'Saving…' : action.kind === 'create' ? 'Create device' : action.kind === 'rename' ? 'Save changes' : 'Delete device'}</button></div></form>}</div></div>;
}
