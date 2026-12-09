import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PoolClient } from 'pg';
import { Database } from '../database';
import { Principal, requireAdmin } from '../security';
import { AlertMetric, AlertRuleInput, breached, validateThreshold } from './alert-policy';

@Injectable()
export class AlertsService {
  constructor(private readonly db: Database) {}

  async snapshot(owner: string, device: string) {
    // One statement gives a consistent snapshot and keeps every row owner-scoped.
    const result = await this.db.pool.query(`SELECT
      (SELECT coalesce(json_agg(r ORDER BY metric), '[]') FROM alert_rules r WHERE r.device_id=d.id) AS rules,
      (SELECT coalesce(json_agg(a ORDER BY created_at DESC,id), '[]') FROM alerts a WHERE a.device_id=d.id AND resolved_at IS NULL) AS active,
      (SELECT coalesce(json_agg(h ORDER BY created_at DESC,id), '[]') FROM
        (SELECT * FROM alerts WHERE device_id=d.id AND resolved_at IS NOT NULL ORDER BY created_at DESC,id LIMIT 101) h) AS history
      FROM devices d WHERE d.id=$1 AND d.owner_id=$2`, [device, owner]);
    const row = result.rows[0];
    if (!row) throw new NotFoundException('Device not found');
    return { rules: row.rules, active: row.active, history: row.history.slice(0, 100), truncated: row.history.length > 100 };
  }

  async configure(user: Principal, device: string, metric: string, input: AlertRuleInput) {
    requireAdmin(user);
    validateThreshold(metric, input.threshold);
    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');
      const owned = await client.query('SELECT id FROM devices WHERE id=$1 AND owner_id=$2 FOR UPDATE', [device, user.id]);
      if (!owned.rows[0]) throw new NotFoundException('Device not found');
      const old = (await client.query('SELECT threshold,enabled FROM alert_rules WHERE device_id=$1 AND metric=$2', [device, metric])).rows[0];
      if (!old || old.threshold !== input.threshold || old.enabled !== input.enabled) {
        await client.query(`UPDATE alerts SET resolved_at=clock_timestamp(),resolution='configuration_changed'
          WHERE device_id=$1 AND metric=$2 AND resolved_at IS NULL`, [device, metric]);
        await client.query(`INSERT INTO alert_rules(device_id,metric,threshold,enabled) VALUES($1,$2,$3,$4)
          ON CONFLICT(device_id,metric) DO UPDATE SET threshold=$3,enabled=$4,updated_at=clock_timestamp()`,
        [device, metric, input.threshold, input.enabled]);
      }
      await client.query('COMMIT');
      return { saved: true };
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }

  // The caller holds the device lock. Alert changes commit atomically with telemetry.
  async evaluate(client: PoolClient, device: string, reading: { ts: string; battery: number; temperature: number }) {
    const rules = await client.query(`UPDATE alert_rules SET last_evaluated_at=$2
      WHERE device_id=$1 AND (last_evaluated_at IS NULL OR last_evaluated_at < $2::timestamptz)
      RETURNING metric,threshold,enabled`, [device, reading.ts]);
    for (const rule of rules.rows as { metric: AlertMetric; threshold: number; enabled: boolean }[]) {
      if (!rule.enabled) continue;
      const value = reading[rule.metric];
      if (breached(rule.metric, value, rule.threshold)) {
        await client.query(`INSERT INTO alerts(id,device_id,metric,threshold,value,triggered_at)
          VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(device_id,metric) WHERE resolved_at IS NULL DO NOTHING`,
        [randomUUID(), device, rule.metric, rule.threshold, value, reading.ts]);
      } else {
        await client.query(`UPDATE alerts SET resolved_at=clock_timestamp(),resolution='recovered'
          WHERE device_id=$1 AND metric=$2 AND resolved_at IS NULL`, [device, rule.metric]);
      }
    }
  }
}
