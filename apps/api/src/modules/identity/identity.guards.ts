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
  createApiKeyRepository,
  createClientTokenRepository,
  clientTokenAllowsOrigin,
  extractApiKeyFromRequest,
  extractClientTokenFromRequest,
  isClientTokenAllowed,
  resolveClientTokenAuth,
  extractRefreshTokenFromRequest,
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
    const clientToken = extractClientTokenFromRequest(request);
    if (clientToken) {
      if (!isClientTokenAllowed(path, request.method || 'GET')) {
        throw new ForbiddenException('Client token cannot access this path');
      }
      const auth = await resolveClientTokenAuth(
        createClientTokenRepository(this.dbWrite, this.dbRead),
        clientToken,
      );
      if (!auth) throw new UnauthorizedException('Invalid client token');
      const origin = typeof request.headers.origin === 'string' ? request.headers.origin : undefined;
      if (!clientTokenAllowsOrigin(auth, origin)) {
        throw new ForbiddenException('Origin not allowed for this client token');
      }
      // Client tokens never act as a user: no userId, so user-only handlers stay closed.
      request.auth = auth;
      return true;
    }

    const apiKeyToken = extractApiKeyFromRequest(request);
    if (apiKeyToken) {
      if (isApiKeyDeniedPath(path)) {
        throw new ForbiddenException('API key cannot access this path');
      }
      const auth = await resolveApiKeyAuth(
        createApiKeyRepository(this.dbWrite, this.dbRead),
        apiKeyToken,
      );
      if (!auth) throw new UnauthorizedException('Invalid API key');
      request.auth = auth;
      request.userId = auth.userId;
      return true;
    }

    const token = extractTokenFromRequest(request);
    if (!token) {
      throw new UnauthorizedException({
        statusCode: 401,
        message: 'Authentication token required',
        error: 'Unauthorized',
        // Nothing to renew either: the client skips the refresh call that would also answer 401.
        ...(extractRefreshTokenFromRequest(request) ? {} : { code: 'NO_SESSION' }),
      });
    }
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
    if (
      !extractClientTokenFromRequest(request)
      && !extractApiKeyFromRequest(request)
      && !extractTokenFromRequest(request)
    ) return true;
    return super.canActivate(context);
  }
}

@Injectable()
export class ProtectedRoutesGuard extends JwtAuthGuard {
  override async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    // The router ignores case (`/Dashboard` reaches `/dashboard`), so compare lowercased.
    const path = (request.path || request.url.split('?')[0] || '/').toLowerCase();
    const requiresAuth = path === '/dashboard'
      || path.startsWith('/dashboard/')
      || path === '/ops'
      || path.startsWith('/ops/')
      || ((path === '/user' || path.startsWith('/user/')) && request.method !== 'GET');
    if (!requiresAuth) {
      // Still resolve API keys and client tokens so scope guards can use them.
      if (
        extractClientTokenFromRequest(request)
        || extractApiKeyFromRequest(request)
        || isApiKeyToken(extractTokenFromRequest(request))
      ) {
        return super.canActivate(context);
      }
      return true;
    }
    return super.canActivate(context);
  }
}
