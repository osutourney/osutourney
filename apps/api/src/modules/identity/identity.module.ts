import { hasBillingActivity } from '@osutourney/billing';
import { hasOperationsActivity } from '@osutourney/operations';
import { hasRosterActivity } from '@osutourney/roster';
import { desktopCodeSchema, desktopRefreshSchema, devLoginSchema } from '@osutourney/contracts/api-inputs';
import {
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
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Database } from '@osutourney/database';
import { createAuditWriter } from '@osutourney/audit';
import { loadApiEnv, trustedOriginList } from '@osutourney/config';
import { createUserApiKeySchema, updateUserPreferencesSchema } from '@osutourney/contracts';
import { isDomainError } from '@osutourney/domain-kit';
import { createRedisConnection } from '@osutourney/queue';
import {
  assertTrustedOrigin,
  clearAuthCookies,
  clearOAuthNonceCookie,
  createApiKey,
  createRefreshDenylist,
  decodeOAuthState,
  discordOAuth,
  createApiKeyRepository,
  createUserRepository,
  encodeOAuthState,
  extractRefreshTokenFromRequest,
  getMe,
  jwtRemainingTtlSeconds,
  listApiKeys,
  matchesOAuthNonce,
  osuOAuth,
  regenerateApiKey,
  registerOrUpsertDiscordUser,
  revokeApiKey,
  setAuthCookies,
  setOAuthNonceCookie,
  signAuthJwtPair,
  signWsTicket,
  updateUserPreferences,
  verifyRefreshJwt,
  type ApiKeyRow,
  type OAuthState,
} from '@osutourney/identity';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { GuildAdminModule } from '../discord-bot/guild-admin.module.js';
import { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';
import { assertNotApiKeyAuth, resolveApiKeyTournamentIds } from './api-key-access.js';
import type { AuthRequest } from './auth-request.js';
import { JwtAuthGuard, OptionalJwtAuthGuard, ProtectedRoutesGuard } from './identity.guards.js';
import { createDesktopCodeStore } from './desktop-codes.js';
import { temporaryAccessUser } from './temporary-access.js';
import { isDesktopAuthRedirect, resolveFrontendRedirect } from './redirects.js';

export type { AuthRequest } from './auth-request.js';
export { JwtAuthGuard, OptionalJwtAuthGuard, ProtectedRoutesGuard } from './identity.guards.js';

const env = loadApiEnv();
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

type OAuthProvider = 'osu' | 'discord';
type OAuthCallbackQuery = { code?: unknown; state?: unknown; error?: unknown };

/** `authError` code the web turns into a translated toast; details stay in the log. */
function oauthErrorCode(provider: OAuthProvider, error: unknown): string {
  const message = error instanceof Error ? error.message : 'OAuth failed';
  identityLogger.warn(`${provider} OAuth failed: ${message}`);
  if (isDomainError(error) && error.domainKind === 'conflict') return `${provider}_in_use`;
  if (message.includes('is not configured') || message.includes('TOKEN_ENCRYPTION_KEY')) {
    return `${provider}_misconfigured`;
  }
  return `${provider}_rejected`;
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
    @Body() body: unknown,
    @Res() response: Response,
  ) {
    if (loadApiEnv().NODE_ENV === 'production') throw new UnauthorizedException('Dev login is disabled');
    const input = devLoginSchema.parse(body);
    const repo = this.users();
    const user = await registerOrUpsertDiscordUser(repo, createAuditWriter(this.dbWrite), {
      discordId: input.discordId, username: input.username ?? `dev-${input.discordId}`,
    });
    const tokens = await signAuthJwtPair(user.id);
    setAuthCookies(response, tokens);
    return response.json({ user, token: tokens.accessToken, ...tokens });
  }

  /**
   * The session cookie belongs to the API host and never reaches the realtime one: the web asks
   * for this each time it connects.
   */
  @Post('ws-ticket')
  @UseGuards(JwtAuthGuard)
  async wsTicket(@Req() request: AuthRequest) {
    assertNotApiKeyAuth(request);
    return { ticket: await signWsTicket(request.userId!) };
  }

  /** TEMPORARY, see temporary-access.ts. */
  @Post('temporary-access')
  async temporaryAccess(@Req() request: Request, @Res() response: Response) {
    const user = await temporaryAccessUser(this.dbRead, (request.body as { secret?: unknown } | undefined)?.secret);
    if (!user) throw new UnauthorizedException('Not available');
    identityLogger.warn(`temporary access used for user ${user.id}`);
    const tokens = await signAuthJwtPair(user.id);
    setAuthCookies(response, tokens);
    return response.json({ userId: user.id, ...tokens });
  }

  /** Sign in. `/auth/discord` stays as an alias so installed referee apps keep working. */
  @Get(['osu', 'osu/authorize', 'discord', 'discord/authorize'])
  signIn(
    @Query('redirect') redirect: string | undefined,
    @Query('returnTo') returnTo: string | undefined,
    @Res() response: Response,
  ) {
    return this.startOAuth(response, 'osu', { intent: 'login', redirect: redirect || returnTo });
  }

  /** Accounts created with Discord, before osu! became the sign-in provider. */
  @Get('osu/link')
  @UseGuards(JwtAuthGuard)
  osuLink(
    @Req() request: AuthRequest,
    @Query('returnTo') returnTo: string | undefined,
    @Res() response: Response,
  ) {
    return this.startOAuth(response, 'osu', { intent: 'link', userId: request.userId, redirect: returnTo });
  }

  @Get('discord/link')
  @UseGuards(JwtAuthGuard)
  discordLink(
    @Req() request: AuthRequest,
    @Query('returnTo') returnTo: string | undefined,
    @Res() response: Response,
  ) {
    return this.startOAuth(response, 'discord', { intent: 'link', userId: request.userId, redirect: returnTo });
  }

  @Get('osu/callback')
  osuCallback(@Query() query: OAuthCallbackQuery, @Req() request: Request, @Res() response: Response) {
    return this.finishOAuth('osu', query, request, response);
  }

  @Get('discord/callback')
  discordCallback(@Query() query: OAuthCallbackQuery, @Req() request: Request, @Res() response: Response) {
    return this.finishOAuth('discord', query, request, response);
  }

  private startOAuth(
    response: Response,
    provider: OAuthProvider,
    input: { intent: 'login' | 'link'; userId?: string; redirect?: string },
  ) {
    const nonce = crypto.randomUUID();
    const state = encodeOAuthState({ ...input, provider, nonce });
    const url = this.oauth(provider).authUrl(state);
    setOAuthNonceCookie(response, nonce);
    return response.redirect(url);
  }

  private async finishOAuth(
    provider: OAuthProvider, query: OAuthCallbackQuery, request: Request, response: Response,
  ) {
    const state = typeof query.state === 'string' ? decodeOAuthState(query.state) : null;
    const fail = (code: string) => {
      const target = new URL(resolveFrontendRedirect(state?.redirect));
      target.searchParams.set('authError', code);
      return response.redirect(target.toString());
    };
    if (query.error) {
      identityLogger.warn(`${provider} OAuth denied: ${String(query.error)}`);
      return fail(query.error === 'access_denied' ? `${provider}_denied` : `${provider}_rejected`);
    }
    if (typeof query.code !== 'string' || !query.code || !query.state) return fail(`${provider}_invalid`);
    if (!state || state.provider !== provider || !matchesOAuthNonce(request, state.nonce)) {
      return fail(`${provider}_state`);
    }
    clearOAuthNonceCookie(response);
    try {
      const user = await this.completeOAuth(provider, state, query.code);
      if (user.disabled) return fail('account_disabled');
      if (state.redirect && isDesktopAuthRedirect(state.redirect)) {
        const target = new URL(state.redirect);
        target.searchParams.set('desktopCode', await desktopCodes.issue(user.id));
        return response.redirect(target.toString());
      }
      // Linking can land on an older account (see linkDiscordAccount): always re-issue the session.
      setAuthCookies(response, await signAuthJwtPair(user.id));
      return response.redirect(resolveFrontendRedirect(state.redirect));
    } catch (error) {
      return fail(oauthErrorCode(provider, error));
    }
  }

  private completeOAuth(provider: OAuthProvider, state: OAuthState, code: string) {
    if (state.intent === 'link' && state.userId) return this.oauth(provider).linkAccount(code, state.userId);
    if (provider === 'osu' && state.intent === 'login') return this.oauth('osu').signIn(code);
    throw new UnauthorizedException('Invalid OAuth state');
  }

  private users() {
    const db = this.dbWrite;
    return createUserRepository(db, this.dbRead, async (userId) => (await Promise.all(
      [hasRosterActivity, hasBillingActivity, hasOperationsActivity].map((has) => has(db, userId)),
    )).some(Boolean));
  }

  private oauth(provider: 'osu'): ReturnType<typeof osuOAuth>;
  private oauth(provider: OAuthProvider): ReturnType<typeof osuOAuth> | ReturnType<typeof discordOAuth>;
  private oauth(provider: OAuthProvider) {
    const audit = createAuditWriter(this.dbWrite);
    return provider === 'osu' ? osuOAuth(this.users(), audit) : discordOAuth(this.users(), audit);
  }

  @Post('desktop/exchange')
  async desktopExchange(@Body() body: unknown) {
    const input = desktopCodeSchema.safeParse(body);
    if (!input.success) throw new UnauthorizedException('Desktop code required');
    const { code } = input.data;
    const userId = await desktopCodes.consume(code);
    if (!userId) throw new UnauthorizedException('Invalid or expired desktop code');
    const user = await getMe(this.users(), String(userId));
    if (user.disabled) throw new UnauthorizedException('User is disabled');
    const pair = await signAuthJwtPair(userId);
    return { accessToken: pair.accessToken, refreshToken: pair.refreshToken };
  }

  @Post('desktop/refresh')
  async desktopRefresh(@Body() body: unknown) {
    const input = desktopRefreshSchema.safeParse(body);
    if (!input.success) throw new UnauthorizedException('Refresh token required');
    const { refreshToken } = input.data;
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
      const user = await getMe(this.users(), verified.userId);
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

  @Get('me')
  @UseGuards(JwtAuthGuard)
  getCurrentUser(@Req() request: AuthRequest) {
    return getMe(this.users(), request.userId!);
  }

  @Patch('me/preferences')
  @UseGuards(JwtAuthGuard)
  updatePreferences(@Req() request: AuthRequest, @Body() body: unknown) {
    const input = updateUserPreferencesSchema.parse(body ?? {});
    return updateUserPreferences(
      this.users(),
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
      createApiKeyRepository(this.dbWrite, this.dbRead),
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
      createApiKeyRepository(this.dbWrite, this.dbRead),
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
      createApiKeyRepository(this.dbWrite, this.dbRead),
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
      createApiKeyRepository(this.dbWrite, this.dbRead),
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
