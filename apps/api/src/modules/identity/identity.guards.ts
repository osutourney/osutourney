import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Database } from '@osutourney/database';
import {
  DrizzleApiKeyRepository,
  extractApiKeyFromRequest,
  extractTokenFromRequest,
  isApiKeyDeniedPath,
  isApiKeyToken,
  resolveApiKeyAuth,
  verifyAccessJwt,
} from '@osutourney/identity';
import { DB_READ, DB_WRITE } from '../data.module.js';
import type { AuthRequest } from './auth-request.js';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const path = request.path || request.url.split('?')[0] || '/';
    const apiKeyToken = extractApiKeyFromRequest(request);
    if (apiKeyToken) {
      if (isApiKeyDeniedPath(path)) {
        throw new ForbiddenException('API key cannot access this path');
      }
      const auth = await resolveApiKeyAuth(
        new DrizzleApiKeyRepository(this.dbWrite, this.dbRead),
        apiKeyToken,
      );
      if (!auth) throw new UnauthorizedException('Invalid API key');
      request.auth = auth;
      request.userId = auth.userId;
      return true;
    }

    const token = extractTokenFromRequest(request);
    if (!token) throw new UnauthorizedException('Authentication token required');
    if (isApiKeyToken(token)) {
      // Bearer ot_ without X-Api-Key already handled above; treat leftover as invalid JWT.
      throw new UnauthorizedException('Invalid authentication token');
    }
    try {
      const userId = (await verifyAccessJwt(token)).userId;
      request.userId = userId;
      request.auth = { kind: 'jwt', userId };
      return true;
    } catch {
      throw new UnauthorizedException('Invalid authentication token');
    }
  }
}

@Injectable()
export class OptionalJwtAuthGuard extends JwtAuthGuard {
  override async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    if (!extractApiKeyFromRequest(request) && !extractTokenFromRequest(request)) return true;
    return super.canActivate(context);
  }
}

@Injectable()
export class ProtectedRoutesGuard extends JwtAuthGuard {
  override async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const path = request.path || request.url.split('?')[0] || '/';
    const requiresAuth = path === '/dashboard'
      || path.startsWith('/dashboard/')
      || path === '/ops'
      || path.startsWith('/ops/')
      || ((path === '/user' || path.startsWith('/user/')) && request.method !== 'GET');
    if (!requiresAuth) {
      // Still resolve API key when present so rate limits / scope guards can use it.
      if (extractApiKeyFromRequest(request) || isApiKeyToken(extractTokenFromRequest(request))) {
        return super.canActivate(context);
      }
      return true;
    }
    return super.canActivate(context);
  }
}
