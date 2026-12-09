import { Body, Controller, Delete, Get, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, UnauthorizedException, UseGuards, ConflictException } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { IsEmail, IsString, Length, Matches, MaxLength } from 'class-validator';
import { AuthGuard, AuthRequest } from './auth.guard';
import { StreamService } from './stream';
import { TelemetryController, TelemetryService } from './telemetry';
import { CommandsController, CommandsService } from './commands';
import { AlertsController } from './alerts/alerts.controller';
import { AlertsService } from './alerts/alerts.service';
import { randomUUID } from 'node:crypto';
import { Database } from './database';
import { deviceToken, hashPassword, requireAdmin, verifyPassword } from './security';

export class Credentials {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @Length(12, 128) password!: string;
}
export class DeviceInput {
  @IsString() @Length(1, 100) @Matches(/\S/) name!: string;
}
@Controller('auth')
export class AuthController {
  constructor(private readonly db: Database, private readonly jwt: JwtService) {}
  @Get('me') @UseGuards(AuthGuard)
  me(@Req() req: AuthRequest) { return req.user; }
  @Post('register')
  async register(@Body() input: Credentials) {
    const id = randomUUID();
    try {
      await this.db.pool.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)', [id, input.email.toLowerCase(), await hashPassword(input.password)]);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw new ConflictException('Email already registered');
      throw error;
    }
    return { id, email: input.email.toLowerCase(), role: 'viewer' };
  }
  @Post('login')
  async login(@Body() input: Credentials) {
    const result = await this.db.pool.query('SELECT * FROM users WHERE email=$1', [input.email.toLowerCase()]);
    const user = result.rows[0];
    // Derive a hash on unknown accounts to reduce account enumeration via timing.
    const hash = user?.password_hash ?? await hashPassword('unavailable-account');
    const valid = await verifyPassword(input.password, hash);
    if (!user || !valid) throw new UnauthorizedException('Invalid credentials');
    return { access_token: await this.jwt.signAsync({ sub: user.id }), token_type: 'Bearer', expires_in: 900 };
  }
}

@UseGuards(AuthGuard)
@Controller('devices')
export class DevicesController {
  constructor(private readonly db: Database) {}
  @Get()
  async list(@Req() req: AuthRequest) {
    return (await this.db.pool.query('SELECT id,name,owner_id,status,last_seen_at,created_at FROM devices WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 100', [req.user.id])).rows;
  }
  @Post()
  async create(@Req() req: AuthRequest, @Body() input: DeviceInput) {
    requireAdmin(req.user);
    const credential = deviceToken();
    const result = await this.db.pool.query('INSERT INTO devices(id,name,owner_id,token_hash) VALUES($1,$2,$3,$4) RETURNING id,name,owner_id,status,last_seen_at,created_at', [randomUUID(), input.name.trim(), req.user.id, credential.hash]);
    return { ...result.rows[0], token: credential.token };
  }
  @Patch(':id')
  async update(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() input: DeviceInput) {
    requireAdmin(req.user);
    const result = await this.db.pool.query('UPDATE devices SET name=$1 WHERE id=$2 AND owner_id=$3 RETURNING id,name,owner_id,status,last_seen_at,created_at', [input.name.trim(), id, req.user.id]);
    if (!result.rows[0]) throw new NotFoundException('Device not found');
    return result.rows[0];
  }
  @Delete(':id')
  async remove(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    requireAdmin(req.user);
    const result = await this.db.pool.query('DELETE FROM devices WHERE id=$1 AND owner_id=$2', [id, req.user.id]);
    if (!result.rowCount) throw new NotFoundException('Device not found');
    return { deleted: true };
  }
}

@Controller('health')
export class HealthController {
  constructor(private readonly db: Database) {}
  @Get() async health() { await this.db.pool.query('SELECT 1'); return { status: 'ok' }; }
}

@Module({
  imports: [JwtModule.register({ secret: process.env.JWT_SECRET, signOptions: { expiresIn: '15m', algorithm: 'HS256', issuer: 'fleetsync', audience: 'fleetsync-clients' } }), ThrottlerModule.forRoot([{ ttl: 60000, limit: 30 }])],
  controllers: [AuthController, DevicesController, HealthController, TelemetryController, CommandsController, AlertsController],
  providers: [Database, AuthGuard, StreamService, TelemetryService, CommandsService, AlertsService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
