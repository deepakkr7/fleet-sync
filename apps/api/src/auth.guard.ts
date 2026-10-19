import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { Database } from './database';
import { Principal } from './security';

export type AuthRequest = Request & { user: Principal };

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly db: Database) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException();
    let payload: { sub: string };
    try { payload = await this.jwt.verifyAsync(header.slice(7), { algorithms: ['HS256'], issuer: 'fleetsync', audience: 'fleetsync-clients' }); }
    catch { throw new UnauthorizedException(); }
    if (typeof payload.sub !== 'string') throw new UnauthorizedException();
    const result = await this.db.pool.query('SELECT id, role FROM users WHERE id::text = $1', [payload.sub]);
    if (!result.rows[0]) throw new UnauthorizedException();
    request.user = result.rows[0];
    return true;
  }
}
