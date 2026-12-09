import { BadRequestException, Body, Controller, Get, HttpCode, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Param, ParseUUIDPipe, Post, Query, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { IsIn, IsISO8601, IsInt, IsNumber, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { createHash } from 'node:crypto';
import { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard, AuthRequest } from './auth.guard';
import { Database } from './database';
import { StreamService } from './stream';
import { AlertsService } from './alerts/alerts.service';

const timezone = /T.*(?:Z|[+-]\d{2}:\d{2})$/;
export class TelemetryInput {
  @IsUUID() message_id!: string;
  @IsISO8601({ strict: true, strictSeparator: true }) @Matches(timezone) ts!: string;
  @IsNumber() @Min(0) @Max(100) battery!: number;
  @IsNumber() @Min(-100) @Max(200) temperature!: number;
  @IsIn(['ok', 'warning', 'error']) status!: 'ok' | 'warning' | 'error';
}
export class HistoryQuery {
  @IsOptional() @IsISO8601({ strict: true, strictSeparator: true }) @Matches(timezone) from?: string;
  @IsOptional() @IsISO8601({ strict: true, strictSeparator: true }) @Matches(timezone) to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) limit = 100;
}

@Injectable()
export class TelemetryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelemetryService.name);
  private timer?: NodeJS.Timeout;
  private sweeping = false;
  constructor(private readonly db: Database, private readonly stream: StreamService, private readonly alerts: AlertsService) {}

  onModuleInit() {
    this.timer = setInterval(() => { void this.markOffline(); }, 15000);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async ingest(id: string, token: string | undefined, input: TelemetryInput) {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new UnauthorizedException('Invalid device credentials');
    const ts = Date.parse(input.ts);
    if (!Number.isFinite(ts) || ts > Date.now() + 300000 || ts < Date.now() - 31 * 86400000) throw new BadRequestException('Timestamp must be within the past 31 days and no more than 5 minutes in the future');
    const hash = createHash('sha256').update(token).digest('hex');
    const client = await this.db.pool.connect();
    let device: { owner_id: string; status: string };
    let saved: Record<string, unknown>;
    let lastSeen: unknown;
    try {
      await client.query('BEGIN');
      const result = await client.query('SELECT id, owner_id, status FROM devices WHERE id=$1 AND token_hash=$2 FOR UPDATE', [id, hash]);
      if (!result.rows[0]) throw new UnauthorizedException('Invalid device credentials');
      device = result.rows[0];
      const inserted = await client.query(`INSERT INTO telemetry(device_id,message_id,ts,battery,temperature,status)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(device_id,message_id) DO NOTHING
        RETURNING device_id,message_id,ts,battery,temperature,status,received_at`, [id, input.message_id, input.ts, input.battery, input.temperature, input.status]);
      if (!inserted.rows[0]) {
        await client.query('COMMIT');
        return { accepted: true, duplicate: true };
      }
      saved = inserted.rows[0];
      const updated = await client.query("UPDATE devices SET status='online',last_seen_at=clock_timestamp() WHERE id=$1 RETURNING last_seen_at", [id]);
      lastSeen = updated.rows[0].last_seen_at;
      await this.alerts.evaluate(client, id, input);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
    this.stream.publish(device.owner_id, { type: 'telemetry', data: saved });
    if (device.status !== 'online') this.stream.publish(device.owner_id, { type: 'device_status', data: { device_id: id, status: 'online', last_seen_at: lastSeen } });
    return { accepted: true, duplicate: false };
  }

  async history(owner: string, id: string, query: HistoryQuery) {
    const to = query.to ? Date.parse(query.to) : Date.now();
    const from = query.from ? Date.parse(query.from) : to - 86400000;
    if (!Number.isFinite(from) || !Number.isFinite(to) || from > to || to - from > 31 * 86400000) throw new BadRequestException('Use an ordered time range of at most 31 days');
    const device = await this.db.pool.query('SELECT id FROM devices WHERE id=$1 AND owner_id=$2', [id, owner]);
    if (!device.rows[0]) throw new NotFoundException('Device not found');
    const limit = query.limit ?? 100;
    const result = await this.db.pool.query(`SELECT t.device_id,t.message_id,t.ts,t.battery,t.temperature,t.status,t.received_at
      FROM telemetry t JOIN devices d ON d.id=t.device_id
      WHERE t.device_id=$1 AND d.owner_id=$2 AND t.ts >= $3 AND t.ts <= $4
      ORDER BY t.ts,t.message_id LIMIT $5`, [id, owner, new Date(from).toISOString(), new Date(to).toISOString(), limit + 1]);
    return { items: result.rows.slice(0, limit), truncated: result.rows.length > limit, from: new Date(from).toISOString(), to: new Date(to).toISOString() };
  }

  async markOffline() {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const result = await this.db.pool.query(`UPDATE devices SET status='offline'
        WHERE status='online' AND last_seen_at < clock_timestamp() - interval '60 seconds'
        RETURNING id,owner_id,last_seen_at`);
      for (const device of result.rows) this.stream.publish(device.owner_id, { type: 'device_status', data: { device_id: device.id, status: 'offline', last_seen_at: device.last_seen_at } });
    } catch { this.logger.error('Offline sweep failed; retrying on next interval'); }
    finally { this.sweeping = false; }
  }
}

@Controller('devices/:id/telemetry')
export class TelemetryController {
  constructor(private readonly service: TelemetryService) {}
  @Post() @HttpCode(202) @Throttle({ default: { limit: 600, ttl: 60000 } })
  ingest(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request, @Body() input: TelemetryInput) {
    const header = req.headers.authorization;
    return this.service.ingest(id, header?.startsWith('Bearer ') ? header.slice(7) : undefined, input);
  }
  @Get() @UseGuards(AuthGuard)
  history(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthRequest, @Query() query: HistoryQuery) {
    return this.service.history(req.user.id, id, query);
  }
}
