export type Metric = 'battery' | 'temperature';
export type Rule = { metric: Metric; threshold: number; enabled: boolean };
export type Alert = { id: string; metric: Metric; threshold: number; value: number; triggered_at: string; resolved_at: string | null; resolution: string | null };
export type Snapshot = { rules: Rule[]; active: Alert[]; history: Alert[]; truncated: boolean };
export type AlertsClient = { load(device: string): Promise<Snapshot>; save(device: string, metric: Metric, threshold: number, enabled: boolean): Promise<void> };
