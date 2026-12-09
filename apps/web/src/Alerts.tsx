import { useEffect, useRef, useState } from 'react';
import type { Alert, AlertsClient, Metric, Rule, Snapshot } from './alerts-model';

export function Alerts({ client, device, admin }: { client: AlertsClient; device: string; admin: boolean }) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const saving = useRef(false);
  const revision = useRef(0);
  useEffect(() => {
    let live = true, loading = false;
    active.current = true;
    async function refresh() {
      if (loading || saving.current) return;
      loading = true;
      const version = revision.current;
      try {
        const result = await client.load(device);
        if (live && version === revision.current) { setSnapshot(result); setError(''); }
      } catch (e) { if (live && version === revision.current) setError(e instanceof Error ? e.message : 'Could not load alerts.'); }
      finally { loading = false; }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => { live = false; active.current = false; clearInterval(timer); };
  }, [client, device]);
  async function save(metric: Metric, threshold: number, enabled: boolean) {
    if (!admin || saving.current) return;
    revision.current++;
    saving.current = true; setBusy(true); setError('');
    try {
      await client.save(device, metric, threshold, enabled);
      const result = await client.load(device);
      if (active.current) setSnapshot(result);
    } catch (e) { if (active.current) setError(e instanceof Error ? e.message : 'Could not save. Retry the same settings.'); }
    finally { saving.current = false; if (active.current) setBusy(false); }
  }
  return <section className="panel alerts-panel" aria-label="Threshold alerts">
    <h2>Threshold alerts</h2><p>Refreshes every 5 seconds. Changes apply to the next newer reading. Offline devices keep active alerts.</p>
    {error && <p role="alert" className="error">{error}</p>}
    {!snapshot && !error && <p role="status">Loading alerts…</p>}
    {snapshot && <>
      {(['battery', 'temperature'] as const).map(metric => {
        const rule = snapshot.rules.find(item => item.metric === metric);
        return admin ? <RuleForm key={`${metric}:${rule?.threshold}:${rule?.enabled}`} metric={metric} rule={rule} busy={busy} save={save}/> : <p key={metric}>{metric}: {rule ? `${rule.enabled ? 'Enabled' : 'Disabled'} at ${rule.threshold}` : 'Not configured'}</p>;
      })}
      {!admin && <p>Viewer access. Only administrators can configure thresholds.</p>}
      <h3>Active alerts</h3>{!snapshot.active.length && <p>No active alerts.</p>}
      <AlertList alerts={snapshot.active}/>
      <h3>Alert history</h3>{!snapshot.history.length && <p>No resolved alerts yet.</p>}
      {snapshot.truncated && <p>Showing the latest 100 resolved alerts.</p>}
      <AlertList alerts={snapshot.history}/>
    </>}
  </section>;
}
function RuleForm({ metric, rule, busy, save }: { metric: Metric; rule?: Rule; busy: boolean; save: (metric: Metric, threshold: number, enabled: boolean) => Promise<void> }) {
  const [threshold, setThreshold] = useState(String(rule?.threshold ?? (metric === 'battery' ? 20 : 35)));
  const [enabled, setEnabled] = useState(rule?.enabled ?? false);
  return <form className="alert-rule" onSubmit={event => { event.preventDefault(); const value = Number(threshold); if (threshold.trim() && Number.isFinite(value)) void save(metric, value, enabled); }}>
    <label>{metric === 'battery' ? 'Battery below (%)' : 'Temperature above (°C)'}<input type="number" required step="any" min={metric === 'battery' ? 0 : -100} max={metric === 'battery' ? 100 : 200} value={threshold} disabled={busy} onChange={event => setThreshold(event.target.value)}/></label>
    <label><input type="checkbox" checked={enabled} disabled={busy} onChange={event => setEnabled(event.target.checked)}/>Enable {metric}</label>
    <button className="secondary" disabled={busy}>Save {metric}</button>
  </form>;
}
function AlertList({ alerts }: { alerts: Alert[] }) {
  return <ul>{alerts.map(alert => <li key={alert.id}><strong>{alert.metric === 'battery' ? 'Low battery' : 'High temperature'}: {alert.value}{alert.metric === 'battery' ? '%' : ' °C'}</strong> · threshold {alert.threshold} · triggered {new Date(alert.triggered_at).toLocaleString()}{alert.resolved_at && <> · {alert.resolution === 'recovered' ? 'Recovered' : 'Configuration changed'} {new Date(alert.resolved_at).toLocaleString()}</>}</li>)}</ul>;
}
