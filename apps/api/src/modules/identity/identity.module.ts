import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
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
import type { Database } from '@osutourney/database';
import { createAuditWriter } from '@osutourney/audit';
import { loadEnv, trustedOriginList } from '@osutourney/config';
import { createUserApiKeySchema, updateUserPreferencesSchema } from '@osutourney/contracts';
import { createRedisConnection } from '@osutourney/queue';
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
  extractRefreshTokenFromRequest,
  getMe,
  jwtRemainingTtlSeconds,
  listApiKeys,
  osuOAuth,
  regenerateApiKey,
  registerOrUpsertDiscordUser,
  revokeApiKey,
  setAuthCookies,
  signAuthJwtPair,
  updateUserPreferences,
  verifyRefreshJwt,
  type ApiKeyRow,
} from '@osutourney/identity';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { GuildAdminModule } from '../discord-bot/guild-admin.module.js';
import { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';
import { assertNotApiKeyAuth, resolveApiKeyTournamentIds } from './api-key-access.js';
import type { AuthRequest } from './auth-request.js';
import { JwtAuthGuard, OptionalJwtAuthGuard, ProtectedRoutesGuard } from './identity.guards.js';
import { createDesktopCodeStore } from './desktop-codes.js';
import { isDesktopAuthRedirect, resolveFrontendRedirect } from './redirects.js';

export type { AuthRequest } from './auth-request.js';
export { JwtAuthGuard, OptionalJwtAuthGuard, ProtectedRoutesGuard } from './identity.guards.js';

const env = loadEnv();
const redis = createRedisConnection(env.REDIS_URL);
const refreshDenylist = createRefreshDenylist(redis);
const desktopCodes = createDesktopCodeStore(redis);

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
        target.searchParams.set('desktopCode', await desktopCodes.issue(user.id));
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
    const userId = await desktopCodes.consume(code);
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
    const userId = await this.rotateRefreshSession(refreshToken);
    const pair = await signAuthJwtPair(userId);
    return { accessToken: pair.accessToken, refreshToken: pair.refreshToken };
  }

  @Post('discord/refresh')
  async refresh(@Req() request: Request, @Res() response: Response) {
    requireTrustedOrigin(request);
    const refreshToken = extractRefreshTokenFromRequest(request);
    if (!refreshToken) throw new UnauthorizedException('Refresh token required');
    try {
      const userId = await this.rotateRefreshSession(refreshToken);
      setAuthCookies(response, await signAuthJwtPair(userId));
      return response.json({ success: true });
    } catch (error) {
      clearAuthCookies(response);
      throw error;
    }
  }

  /** Revokes the presented refresh token and returns its (enabled) owner; any failure is a 401. */
  private async rotateRefreshSession(refreshToken: string): Promise<string> {
    try {
      const verified = await verifyRefreshJwt(refreshToken, refreshDenylist);
      if (verified.jti) {
        await refreshDenylist.revoke(verified.jti, jwtRemainingTtlSeconds(verified.payload));
      }
      const user = await getMe(new DrizzleUserRepository(this.dbRead, this.dbWrite), verified.userId);
      if (user.disabled) throw new UnauthorizedException('User is disabled');
      return verified.userId;
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) {
        identityLogger.warn(`Refresh rejected: ${error instanceof Error ? error.message : String(error)}`);
      }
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
    assertNotApiKeyAuth(request);
    const rows = await listApiKeys(
      new DrizzleApiKeyRepository(this.dbWrite, this.dbRead),
      request.userId!,
    );
    return rows.map(serializeApiKey);
  }

  @Post('api-keys')
  @UseGuards(JwtAuthGuard)
  async createKey(@Req() request: AuthRequest, @Body() body: unknown) {
    assertNotApiKeyAuth(request);
    const input = createUserApiKeySchema.parse(body ?? {});
    const allowed = await this.guildAdmin.isGuildAdmin(request.userId, input.guild_id);
    if (!allowed) {
      throw new ForbiddenException('Only Discord guild admins can create API keys for that server');
    }
    const tournamentIds = await resolveApiKeyTournamentIds(this.dbRead, input.guild_id, input.tournament_ids);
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
    assertNotApiKeyAuth(request);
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
    assertNotApiKeyAuth(request);
    const row = await revokeApiKey(
      new DrizzleApiKeyRepository(this.dbWrite, this.dbRead),
      createAuditWriter(this.dbWrite),
      request.userId!,
      id,
    );
    return serializeApiKey(row);
  }
}

@Module({
  imports: [GuildAdminModule],
  controllers: [IdentityController],
  providers: [JwtAuthGuard, OptionalJwtAuthGuard, ProtectedRoutesGuard],
  exports: [JwtAuthGuard, OptionalJwtAuthGuard, ProtectedRoutesGuard],
})
export class IdentityModule {}
