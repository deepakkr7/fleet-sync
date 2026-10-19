import { BadRequestException, Body, ConflictException, Controller, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { Throttle } from '@nestjs/throttler';
import { createHash, randomUUID } from 'node:crypto';
import { PoolClient } from 'pg';
import { Request } from 'express';
import { AuthGuard, AuthRequest } from './auth.guard';
import { Principal, requireAdmin } from './security';
import { Database } from './database';

export class CommandInput {
  @IsUUID() request_id!: string;
  @IsIn(['ping', 'set_interval']) type!: 'ping' | 'set_interval';
  @IsOptional() @IsInt() @Min(1) @Max(3600) interval_seconds?: number;
}
export class AckInput { @IsBoolean() success!: boolean; }
export function commandPayload(input: CommandInput) {
  if (input.type === 'ping' && input.interval_seconds === undefined) return {};
  if (input.type === 'set_interval' && Number.isInteger(input.interval_seconds) && input.interval_seconds! >= 1 && input.interval_seconds! <= 3600) return { interval_seconds: input.interval_seconds };
  throw new BadRequestException('ping has no interval; set_interval requires 1–3600 seconds');
}
const expireSql = `UPDATE commands SET status='timeout' WHERE device_id=$1 AND status IN ('pending','delivered')
  AND (expires_at <= clock_timestamp() OR (attempts >= 3 AND next_attempt_at <= clock_timestamp()))`;
function token(req: Request) { const header = req.headers.authorization; return header?.startsWith('Bearer ') ? header.slice(7) : undefined; }

@Injectable()
export class CommandsService {
  constructor(private readonly db: Database) {}
  private async transaction<T>(work: (client: PoolClient) => Promise<T>) {
    const client = await this.db.pool.connect();
    try { await client.query('BEGIN'); const result = await work(client); await client.query('COMMIT'); return result; }
    catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
  private async authenticate(client: PoolClient, id: string, credential?: string) {
    if (!credential || !/^[a-f0-9]{64}$/.test(credential)) throw new UnauthorizedException();
    const hash = createHash('sha256').update(credential).digest('hex');
    const found = await client.query('SELECT id FROM devices WHERE id=$1 AND token_hash=$2 FOR UPDATE', [id, hash]);
    if (!found.rows[0]) throw new UnauthorizedException('Invalid device credentials');
  }
  async create(user: Principal, device: string, input: CommandInput) {
    requireAdmin(user);
    const payload = commandPayload(input);
    return this.transaction(async client => {
      const owned = await client.query('SELECT id FROM devices WHERE id=$1 AND owner_id=$2 FOR UPDATE', [device, user.id]);
      if (!owned.rows[0]) throw new NotFoundException('Device not found');
      const existing = await client.query('SELECT * FROM commands WHERE device_id=$1 AND request_id=$2', [device, input.request_id]);
      if (existing.rows[0]) {
        const row = existing.rows[0];
        if (row.type !== input.type || JSON.stringify(row.payload) !== JSON.stringify(payload)) throw new ConflictException('Request ID already used with a different command');
        return row;
      }
      await client.query(expireSql, [device]);
      const count = await client.query("SELECT count(*)::int AS count FROM commands WHERE device_id=$1 AND status IN ('pending','delivered')", [device]);
      if (count.rows[0].count >= 100) throw new ConflictException('Command queue is full');
      return (await client.query('INSERT INTO commands(id,device_id,request_id,type,payload) VALUES($1,$2,$3,$4,$5) RETURNING *', [randomUUID(), device, input.request_id, input.type, JSON.stringify(payload)])).rows[0];
    });
  }
  async list(owner: string, device: string) {
    if (!(await this.db.pool.query('SELECT id FROM devices WHERE id=$1 AND owner_id=$2', [device, owner])).rows[0]) throw new NotFoundException('Device not found');
    await this.db.pool.query(expireSql, [device]);
    return (await this.db.pool.query('SELECT * FROM commands WHERE device_id=$1 ORDER BY created_at DESC LIMIT 100', [device])).rows;
  }
  async poll(device: string, credential?: string) {
    return this.transaction(async client => {
      await this.authenticate(client, device, credential);
      await client.query(expireSql, [device]);
      const result = await client.query(`UPDATE commands SET status='delivered', attempts=attempts+1,
        next_attempt_at=clock_timestamp() + interval '10 seconds'
        WHERE id=(SELECT id FROM commands WHERE device_id=$1 AND status IN ('pending','delivered')
          AND next_attempt_at <= clock_timestamp() AND expires_at > clock_timestamp() AND attempts < 3
          ORDER BY created_at,id LIMIT 1 FOR UPDATE) RETURNING *`, [device]);
      return result.rows;
    });
  }
  async ack(device: string, command: string, credential: string | undefined, input: AckInput) {
    // Return terminal errors after commit so expired command state is retained.
    const result = await this.transaction(async client => {
      await this.authenticate(client, device, credential);
      await client.query(expireSql, [device]);
      const row = (await client.query('SELECT * FROM commands WHERE id=$1 AND device_id=$2 FOR UPDATE', [command, device])).rows[0];
      if (!row) return { error: 404 };
      const status = input.success ? 'acked' : 'failed';
      if (row.status === status) return { row };
      if (row.status !== 'delivered') return { error: 409 };
      return { row: (await client.query('UPDATE commands SET status=$1,acked_at=clock_timestamp() WHERE id=$2 RETURNING *', [status, command])).rows[0] };
    });
    if (result.error === 404) throw new NotFoundException('Command not found');
    if (result.error) throw new ConflictException('Command is not awaiting acknowledgment');
    return result.row;
  }
}

@Controller('devices/:id/commands')
export class CommandsController {
  constructor(private readonly service: CommandsService) {}
  @Post() @UseGuards(AuthGuard)
  create(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() input: CommandInput) { return this.service.create(req.user, id, input); }
  @Get() @UseGuards(AuthGuard) @Throttle({ default: { limit: 120, ttl: 60000 } })
  list(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.service.list(req.user.id, id); }
  @Get('pending') @Throttle({ default: { limit: 600, ttl: 60000 } })
  poll(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) { return this.service.poll(id, token(req)); }
  @Post(':command/ack') @Throttle({ default: { limit: 600, ttl: 60000 } })
  ack(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Param('command', ParseUUIDPipe) command: string, @Body() input: AckInput) { return this.service.ack(id, command, token(req), input); }
}
