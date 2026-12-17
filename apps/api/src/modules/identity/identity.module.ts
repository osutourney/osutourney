import {
  BadGatewayException,
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  Logger,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { tournaments, type Database } from '@osutourney/database';
import { createAuditWriter } from '@osutourney/audit';
import { DESKTOP_CORS_ORIGINS, loadEnv, trustedOriginList } from '@osutourney/config';
import { createUserApiKeySchema, updateUserPreferencesSchema } from '@osutourney/contracts';
import { createRedisConnection } from '@osutourney/queue';
import { and, eq, inArray } from 'drizzle-orm';
import {
  assertTrustedOrigin,
  clearAuthCookies,
  createApiKey,
  createRefreshDenylist,
  decodeOAuthState,
  discordOAuth,
  DrizzleApiKeyRepository,
  DrizzleUserRepository,
  encodeOAuthState,
  extractApiKeyFromRequest,
  extractRefreshTokenFromRequest,
  extractTokenFromRequest,
  getMe,
  isApiKeyDeniedPath,
  isApiKeyToken,
  jwtRemainingTtlSeconds,
  listApiKeys,
  osuOAuth,
  regenerateApiKey,
  registerOrUpsertDiscordUser,
  resolveApiKeyAuth,
  revokeApiKey,
  setAuthCookies,
  signAuthJwtPair,
  updateUserPreferences,
  verifyAccessJwt,
  verifyRefreshJwt,
  type ApiKeyRow,
} from '@osutourney/identity';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { GuildAdminModule } from '../discord-bot/guild-admin.module.js';
import { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';
import type { AuthRequest } from './auth-request.js';

export type { AuthRequest } from './auth-request.js';

const env = loadEnv();
const refreshDenylist = createRefreshDenylist(createRedisConnection(env.REDIS_URL));

const identityLogger = new Logger('IdentityController');

function requireTrustedOrigin(request: Request) {
  try {
    assertTrustedOrigin(
      {
        origin: typeof request.headers.origin === 'string' ? request.headers.origin : undefined,
        referer: typeof request.headers.referer === 'string' ? request.headers.referer : undefined,
      },
      trustedOriginList(env),
    );
  } catch (error) {
    throw new UnauthorizedException(error instanceof Error ? error.message : 'Origin not allowed');
  }
}

/** Map provider/config/DB failures to 4xx/5xx without leaking secrets as raw 500s. */
function mapOAuthFailure(error: unknown, provider: string): never {
  const message = error instanceof Error ? error.message : `${provider} OAuth failed`;
  identityLogger.warn(`${provider} OAuth failed: ${message}`);
  if (
    message.includes('is not configured')
    || message.includes('TOKEN_ENCRYPTION_KEY')
  ) {
    throw new ServiceUnavailableException(`${provider} authentication is misconfigured`);
  }
  if (message.includes('User not found')) {
    throw new UnauthorizedException('User not found for account linking');
  }
  if (message.includes('OAuth request failed')) {
    const status = Number(/\((\d+)\)/.exec(message)?.[1] ?? 502);
    if (status >= 400 && status < 500) {
      throw new UnauthorizedException(`${provider} rejected the authorization`);
    }
    throw new BadGatewayException(`${provider} provider error`);
  }
  throw new BadGatewayException(`${provider} authentication failed`);
}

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

function serializeApiKey(row: ApiKeyRow) {
  return {
    id: String(row.id),
    user_id: row.user_id == null ? null : String(row.user_id),
    name: row.name,
    guild_id: row.guild_id,
    access_mode: row.accessMode,
    tournament_ids: row.tournamentIds,
    scopes: row.scopes,
    lastUsedAt: row.lastUsedAt,
    expiresAt: row.expiresAt,
    revoked: row.revoked,
    createdAt: row.createdAt,
  };
}

/** Tauri loopback listener: `http://127.0.0.1:<ephemeral>/auth/callback`. */
const DESKTOP_LOOPBACK_RE = /^http:\/\/127\.0\.0\.1:\d{2,5}\/auth\/callback$/;
const desktopCodes = new Map<string, { userId: number; expiresAt: number }>();

function issueDesktopCode(userId: number): string {
  const now = Date.now();
  for (const [k, v] of desktopCodes) {
    if (v.expiresAt <= now) desktopCodes.delete(k);
  }
  const code = `${crypto.randomUUID()}-${crypto.randomUUID()}`;
  desktopCodes.set(code, { userId, expiresAt: now + 60_000 });
  return code;
}

function consumeDesktopCode(code: string): number | null {
  const entry = desktopCodes.get(code);
  if (!entry) return null;
  desktopCodes.delete(code);
  if (entry.expiresAt <= Date.now()) return null;
  return entry.userId;
}

/** Loopback callback or referee Vite / Tauri webview origins → one-shot desktopCode. */
function isDesktopAuthRedirect(redirect: string): boolean {
  if (DESKTOP_LOOPBACK_RE.test(redirect)) return true;
  try {
    const origin = new URL(redirect).origin;
    return (DESKTOP_CORS_ORIGINS as readonly string[]).includes(origin);
  } catch {
    return false;
  }
}

@Controller('auth')
class IdentityController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
    private readonly guildAdmin: GuildAdminAccessService,
  ) {}

  @Post('dev-login')
  async devLogin(
    @Body() body: { discordId?: string; username?: string },
    @Res() response: Response,
  ) {
    if (process.env.NODE_ENV === 'production') throw new UnauthorizedException('Dev login is disabled');
    if (!body.discordId) throw new UnauthorizedException('discordId is required');
    const repo = new DrizzleUserRepository(this.dbRead, this.dbWrite);
    const user = await registerOrUpsertDiscordUser(repo, createAuditWriter(this.dbWrite), {
      discordId: body.discordId, username: body.username ?? `dev-${body.discordId}`,
    });
    const tokens = await signAuthJwtPair(user.id);
    setAuthCookies(response, tokens);
    return response.json({ user, token: tokens.accessToken, ...tokens });
  }

  @Get(['discord', 'discord/authorize'])
  discordAuthorize(
    @Query('redirect') redirect: string | undefined,
    @Query('returnTo') returnTo: string | undefined,
    @Res() response: Response,
  ) {
    const state = encodeOAuthState({ redirect: redirect || returnTo });
    const service = discordOAuth(
      new DrizzleUserRepository(this.dbRead, this.dbWrite),
      createAuditWriter(this.dbWrite),
    );
    return response.redirect(service.authUrl(state));
  }

  @Get('discord/callback')
  async discordCallback(
    @Query('code') code: string | undefined,
    @Query('state') stateToken: string | undefined,
    @Query('error') oauthError: string | undefined,
    @Res() response: Response,
  ) {
    const state = stateToken ? decodeOAuthState(stateToken) : null;
    const redirectAuthError = (codeName: string) => {
      const target = new URL(resolveFrontendRedirect(state?.redirect));
      target.searchParams.set('authError', codeName);
      return response.redirect(target.toString());
    };
    if (oauthError) {
      identityLogger.warn(`Discord OAuth denied: ${oauthError}`);
      return redirectAuthError(oauthError === 'access_denied' ? 'discord_denied' : 'discord_rejected');
    }
    if (!code || !stateToken) {
      return redirectAuthError('discord_invalid');
    }
    if (!state) {
      return redirectAuthError('discord_state');
    }
    try {
      const { user } = await discordOAuth(
        new DrizzleUserRepository(this.dbRead, this.dbWrite),
        createAuditWriter(this.dbWrite),
      ).exchangeCode(code);
      if (state.redirect && isDesktopAuthRedirect(state.redirect)) {
        const target = new URL(state.redirect);
        target.searchParams.set('desktopCode', issueDesktopCode(user.id));
        return response.redirect(target.toString());
      }
      setAuthCookies(response, await signAuthJwtPair(user.id));
      return response.redirect(resolveFrontendRedirect(state.redirect));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Discord OAuth failed';
      identityLogger.warn(`Discord OAuth failed: ${message}`);
      if (message.includes('is not configured') || message.includes('TOKEN_ENCRYPTION_KEY')) {
        return redirectAuthError('discord_misconfigured');
      }
      return redirectAuthError('discord_rejected');
    }
  }

  @Post('desktop/exchange')
  async desktopExchange(@Body() body: { code?: string }) {
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    if (!code) throw new UnauthorizedException('Desktop code required');
    const userId = consumeDesktopCode(code);
    if (!userId) throw new UnauthorizedException('Invalid or expired desktop code');
    const user = await getMe(new DrizzleUserRepository(this.dbRead, this.dbWrite), String(userId));
    if (user.disabled) throw new UnauthorizedException('User is disabled');
    const pair = await signAuthJwtPair(userId);
    return { accessToken: pair.accessToken, refreshToken: pair.refreshToken };
  }

  @Post('desktop/refresh')
  async desktopRefresh(@Body() body: { refreshToken?: string }) {
    const refreshToken = typeof body?.refreshToken === 'string' ? body.refreshToken.trim() : '';
    if (!refreshToken) throw new UnauthorizedException('Refresh token required');
    try {
      const verified = await verifyRefreshJwt(refreshToken, refreshDenylist);
      if (verified.jti) {
        await refreshDenylist.revoke(verified.jti, jwtRemainingTtlSeconds(verified.payload));
      }
      const user = await getMe(new DrizzleUserRepository(this.dbRead, this.dbWrite), verified.userId);
      if (user.disabled) throw new Error('User is disabled');
      const pair = await signAuthJwtPair(verified.userId);
      return { accessToken: pair.accessToken, refreshToken: pair.refreshToken };
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  @Post('discord/refresh')
  async refresh(@Req() request: Request, @Res() response: Response) {
    requireTrustedOrigin(request);
    const refreshToken = extractRefreshTokenFromRequest(request);
    if (!refreshToken) throw new UnauthorizedException('Refresh token required');
    try {
      const verified = await verifyRefreshJwt(refreshToken, refreshDenylist);
      if (verified.jti) {
        await refreshDenylist.revoke(verified.jti, jwtRemainingTtlSeconds(verified.payload));
      }
      const user = await getMe(new DrizzleUserRepository(this.dbRead, this.dbWrite), verified.userId);
      if (user.disabled) throw new Error('User is disabled');
      setAuthCookies(response, await signAuthJwtPair(verified.userId));
      return response.json({ success: true });
    } catch {
      clearAuthCookies(response);
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  @Post('discord/logout')
  async logout(@Req() request: Request, @Res() response: Response) {
    requireTrustedOrigin(request);
    const refreshToken = extractRefreshTokenFromRequest(request);
    if (refreshToken) {
      try {
        const verified = await verifyRefreshJwt(refreshToken, refreshDenylist);
        if (verified.jti) {
          await refreshDenylist.revoke(verified.jti, jwtRemainingTtlSeconds(verified.payload));
        }
      } catch {
        // ignore invalid token on logout
      }
    }
    clearAuthCookies(response);
    return response.json({ success: true });
  }

  @Get(['osu', 'osu/authorize'])
  @UseGuards(JwtAuthGuard)
  osuAuthorize(
    @Req() request: AuthRequest,
    @Query('redirect') redirect: string | undefined,
    @Query('returnTo') returnTo: string | undefined,
    @Res() response: Response,
  ) {
    const state = encodeOAuthState({ userId: request.userId, redirect: redirect || returnTo });
    const service = osuOAuth(
      new DrizzleUserRepository(this.dbRead, this.dbWrite),
      createAuditWriter(this.dbWrite),
    );
    return response.redirect(service.authUrl(state));
  }

  @Get('osu/callback')
  async osuCallback(
    @Query('code') code: string | undefined,
    @Query('state') stateToken: string | undefined,
    @Res() response: Response,
  ) {
    if (!code || !stateToken) throw new BadRequestException('OAuth code and state are required');
    const state = decodeOAuthState(stateToken);
    if (!state || typeof state.userId !== 'string') {
      throw new UnauthorizedException('Invalid or expired OAuth state');
    }
    try {
      const { user } = await osuOAuth(
        new DrizzleUserRepository(this.dbRead, this.dbWrite),
        createAuditWriter(this.dbWrite),
      ).exchangeCode(code, state.userId);
      setAuthCookies(response, await signAuthJwtPair(user.id));
      return response.redirect(resolveFrontendRedirect(state.redirect));
    } catch (error) {
      mapOAuthFailure(error, 'osu!');
    }
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  getCurrentUser(@Req() request: AuthRequest) {
    return getMe(new DrizzleUserRepository(this.dbRead, this.dbWrite), request.userId!);
  }

  @Patch('me/preferences')
  @UseGuards(JwtAuthGuard)
  updatePreferences(@Req() request: AuthRequest, @Body() body: unknown) {
    const input = updateUserPreferencesSchema.parse(body ?? {});
    return updateUserPreferences(
      new DrizzleUserRepository(this.dbRead, this.dbWrite),
      createAuditWriter(this.dbWrite),
      request.userId!,
      input,
    );
  }

  @Get('api-keys')
  @UseGuards(JwtAuthGuard)
  async listKeys(@Req() request: AuthRequest) {
    if (request.auth?.kind === 'apiKey') {
      throw new ForbiddenException('API key cannot manage API keys');
    }
    const rows = await listApiKeys(
      new DrizzleApiKeyRepository(this.dbWrite, this.dbRead),
      request.userId!,
    );
    return rows.map(serializeApiKey);
  }

  @Post('api-keys')
  @UseGuards(JwtAuthGuard)
  async createKey(@Req() request: AuthRequest, @Body() body: unknown) {
    if (request.auth?.kind === 'apiKey') {
      throw new ForbiddenException('API key cannot manage API keys');
    }
    const input = createUserApiKeySchema.parse(body ?? {});
    const allowed = await this.guildAdmin.isGuildAdmin(request.userId, input.guild_id);
    if (!allowed) {
      throw new ForbiddenException('Only Discord guild admins can create API keys for that server');
    }
    let tournamentIds: number[] | null = null;
    if (input.tournament_ids !== 'all') {
      const ids = [...new Set(input.tournament_ids.map(Number))].filter((id) => Number.isInteger(id) && id > 0);
      if (ids.length === 0) throw new BadRequestException('tournament_ids must be non-empty');
      const rows = await this.dbRead.select({ id: tournaments.id })
        .from(tournaments)
        .where(and(eq(tournaments.guild_id, input.guild_id), inArray(tournaments.id, ids)));
      if (rows.length !== ids.length) {
        throw new BadRequestException('tournament_ids must belong to the selected guild');
      }
      tournamentIds = ids;
    }
    const created = await createApiKey(
      new DrizzleApiKeyRepository(this.dbWrite, this.dbRead),
      createAuditWriter(this.dbWrite),
      request.userId!,
      {
        name: input.name,
        guild_id: input.guild_id,
        accessMode: input.access_mode,
        tournamentIds,
      },
    );
    return { id: String(created.id), key: created.key };
  }

  @Post('api-keys/:id/regenerate')
  @UseGuards(JwtAuthGuard)
  async regenerateKey(@Req() request: AuthRequest, @Param('id') id: string) {
    if (request.auth?.kind === 'apiKey') {
      throw new ForbiddenException('API key cannot manage API keys');
    }
    const created = await regenerateApiKey(
      new DrizzleApiKeyRepository(this.dbWrite, this.dbRead),
      createAuditWriter(this.dbWrite),
      request.userId!,
      id,
    );
    return { id: String(created.id), key: created.key };
  }

  @Delete('api-keys/:id')
  @UseGuards(JwtAuthGuard)
  async revokeKey(@Req() request: AuthRequest, @Param('id') id: string) {
    if (request.auth?.kind === 'apiKey') {
      throw new ForbiddenException('API key cannot manage API keys');
    }
    const row = await revokeApiKey(
      new DrizzleApiKeyRepository(this.dbWrite, this.dbRead),
      createAuditWriter(this.dbWrite),
      request.userId!,
      id,
    );
    return serializeApiKey(row);
  }
}

function resolveFrontendRedirect(value: unknown): string {
  const frontend = process.env.FRONTEND_URL || 'http://localhost:5173';
  if (typeof value !== 'string' || !value) return frontend;
  try {
    const target = new URL(value, frontend);
    const allowedOrigin = new URL(frontend).origin;
    const isDesktopLoopback = target.hostname === 'localhost' || target.hostname === '127.0.0.1';
    return target.origin === allowedOrigin || isDesktopLoopback ? target.toString() : frontend;
  } catch {
    return frontend;
  }
}

@Module({
  imports: [GuildAdminModule],
  controllers: [IdentityController],
  providers: [JwtAuthGuard, OptionalJwtAuthGuard, ProtectedRoutesGuard],
  exports: [JwtAuthGuard, OptionalJwtAuthGuard, ProtectedRoutesGuard],
})
export class IdentityModule {}
