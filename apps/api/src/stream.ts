import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { Database } from './database';

export type StreamEvent = { type: 'telemetry' | 'device_status'; data: Record<string, unknown> };
type Session = { owner?: string; alive: boolean; timer: NodeJS.Timeout };

@Injectable()
export class StreamService implements OnModuleDestroy {
  private readonly logger = new Logger(StreamService.name);
  private readonly server = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
  private readonly sessions = new Map<WebSocket, Session>();
  private heartbeat?: NodeJS.Timeout;
  private http?: Server;
  constructor(private readonly jwt: JwtService, private readonly db: Database) {}

  attach(http: Server) {
    if (this.http) throw new Error('Stream is already attached');
    this.http = http;
    http.on('upgrade', this.handleUpgrade);
    this.heartbeat = setInterval(() => {
      for (const [socket, session] of this.sessions) {
        if (!session.alive) { socket.terminate(); continue; }
        session.alive = false;
        socket.ping();
      }
    }, 30000);
    this.heartbeat.unref();
  }

  private readonly handleUpgrade = (request: import('node:http').IncomingMessage, socket: import('node:stream').Duplex, head: Buffer) => {
    socket.on('error', () => socket.destroy());
    // Do not accept tokens in URLs, which commonly end up in access logs.
    if (request.url !== '/stream') { socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n'); return; }
    if (this.sessions.size >= 1000) { socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n'); return; }
    this.server.handleUpgrade(request, socket, head, ws => this.connect(ws));
  };

  private connect(socket: WebSocket) {
    const session: Session = { alive: true, timer: setTimeout(() => socket.close(4401, 'Authentication required'), 5000) };
    this.sessions.set(socket, session);
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => { session.alive = true; });
    socket.on('close', () => { clearTimeout(session.timer); this.sessions.delete(socket); });
    // One auth frame only: clients reconnect with a new token after expiration.
    socket.once('message', (data, binary) => { void this.authenticate(socket, session, data.toString(), binary); });
  }

  private async authenticate(socket: WebSocket, session: Session, raw: string, binary: boolean) {
    try {
      if (binary) throw new Error('Text frame required');
      const message = JSON.parse(raw);
      if (message.type !== 'auth' || typeof message.token !== 'string') throw new Error('Authentication required');
      const payload = await this.jwt.verifyAsync<{ sub: string; exp: number }>(message.token, { algorithms: ['HS256'], issuer: 'fleetsync', audience: 'fleetsync-clients' });
      if (typeof payload.sub !== 'string' || !Number.isFinite(payload.exp)) throw new Error('Invalid token');
      const user = await this.db.pool.query('SELECT id FROM users WHERE id::text=$1', [payload.sub]);
      if (!user.rows[0]) throw new Error('Unknown user');
      const remaining = payload.exp * 1000 - Date.now();
      if (socket.readyState !== WebSocket.OPEN || remaining <= 0) return socket.close(4401, 'Token expired');
      clearTimeout(session.timer);
      session.owner = user.rows[0].id;
      session.timer = setTimeout(() => socket.close(4401, 'Token expired'), Math.min(remaining, 2147483647));
      socket.send(JSON.stringify({ type: 'ready' }));
    } catch {
      socket.close(4401, 'Authentication failed');
    }
  }

  publish(owner: string, event: StreamEvent) {
    const frame = JSON.stringify(event);
    for (const [socket, session] of this.sessions) {
      if (session.owner !== owner || socket.readyState !== WebSocket.OPEN) continue;
      if (socket.bufferedAmount > 1024 * 1024) { socket.close(4408, 'Consumer too slow'); continue; }
      socket.send(frame, error => { if (error) { this.logger.warn('Stream delivery failed'); socket.terminate(); } });
    }
  }

  onModuleDestroy() {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.http?.off('upgrade', this.handleUpgrade);
    for (const [socket, session] of this.sessions) { clearTimeout(session.timer); socket.terminate(); }
    this.sessions.clear();
    this.server.close();
  }
}
