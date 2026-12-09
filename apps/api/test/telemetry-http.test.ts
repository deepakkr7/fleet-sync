import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Module, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { TelemetryController, TelemetryService } from '../src/telemetry';
import { AuthGuard } from '../src/auth.guard';
import { Database } from '../src/database';

test('HTTP telemetry routes enforce DTOs, device credentials, and user authentication', { timeout: 10000 }, async () => {
  const service = new TelemetryService({} as Database, { publish() {} } as never, {} as never);
  let ingested = false;
  service.ingest = async (_id, token) => {
    if (token !== 'a'.repeat(64)) {
      const { UnauthorizedException } = await import('@nestjs/common');
      throw new UnauthorizedException();
    }
    ingested = true;
    return { accepted: true, duplicate: false };
  };
  @Module({
    controllers: [TelemetryController],
    providers: [
      AuthGuard,
      { provide: TelemetryService, useValue: service },
      { provide: JwtService, useValue: new JwtService({ secret: 'test-secret' }) },
      { provide: Database, useValue: { pool: { query: async () => ({ rows: [] }) } } },
    ],
  })
  class HttpTestModule {}
  const app = await NestFactory.create(HttpTestModule, { logger: false });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const path = '/devices/de305d54-75b4-431b-adb2-eb6b9e546014/telemetry';
  const reading = { message_id: 'de305d54-75b4-431b-adb2-eb6b9e546015', ts: new Date().toISOString(), battery: 50, temperature: 23, status: 'ok' };
  const post = (body: unknown, token = 'a'.repeat(64)) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  try {
    assert.equal((await post({ ...reading, battery: 101 })).status, 400);
    assert.equal(ingested, false);
    assert.equal((await post({ ...reading, owner_id: 'spoof' })).status, 400);
    assert.equal((await post(reading, 'wrong')).status, 401);
    const response = await post(reading);
    assert.equal(response.status, 202);
    assert.deepEqual(await response.json(), { accepted: true, duplicate: false });
    assert.equal((await fetch(base + path)).status, 401);
    assert.equal((await fetch(base + path, { headers: { Authorization: 'Bearer forged' } })).status, 401);
  } finally { await app.close(); }
});
