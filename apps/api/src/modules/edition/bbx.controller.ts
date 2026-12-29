import { BadRequestException, Controller, Get, Inject, NotFoundException, Param, Query, Req, Res, UseGuards } from '@nestjs/common';
import { editionGenerationKey, tournamentGenerationKey } from '@osutourney/realtime';
import { BBX_SITE_ACTIONS } from '@osutourney/contracts/bbx-actions';
import {
  BBX_CONTEXT_VERSION,
  BBX_EDITION_VIEWS,
  BBX_PAGE_SIZE,
  BBX_SUPPORTED_BBXLANG,
  bbxContextRoots,
  bbxEditionContextJsonSchema,
  bbxEditionContextQuerySchema,
  bbxEditionViewSchema,
  bbxMessagesQuerySchema,
  bbxSchemaQuerySchema,
  bbxSourceSchema,
  bbxTournamentContextQuerySchema,
  type BbxEditionContext,
  type BbxEditionContextQuery,
  type BbxTheme,
} from '@osutourney/contracts/bbx-context';
import { resolveEditionBrandColor, resolveEditionBrandMedia } from '@osutourney/contracts/branding';
import type { Database } from '@osutourney/database';
import { DrizzleEditionRepository, getEditionViewer } from '@osutourney/edition';
import { sheetMessages } from '@osutourney/i18n';
import { LadderService } from '@osutourney/ladder';
import { MappoolService } from '@osutourney/mappool';
import { createCoalescer } from '@osutourney/coalesce';
import { createLogger } from '@osutourney/observability';
import type { RedisConnection } from '@osutourney/queue';
import {
  EditionResolverService,
  RosterService,
  ScreeningAppealService,
  StaffCapability,
  StaffPermissionService,
} from '@osutourney/roster';
import { StatsService } from '@osutourney/stats';
import { resolveEditionId } from '@osutourney/tournament';
import type { Response } from 'express';
import { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';
import { DB_READ, DB_WRITE } from '../data.module.js';
import type { AuthRequest } from '../identity/auth-request.js';
import { OptionalJwtAuthGuard } from '../identity/identity.module.js';
import { viewerHasCapability } from '../roster/viewer-capability.js';
import { requireEntityId } from '../../entity-id.js';
import {
  buildBbxEditionContext,
  buildBbxMe,
  buildBbxTournamentContext,
  editionBaseUrl,
  type BbxContextDeps,
} from './build-bbx-context.js';
import { buildTeamAgenda } from './team-agenda.js';

export const BBX_REDIS = Symbol('BBX_REDIS');
export const BBX_FRONTEND_URL = Symbol('BBX_FRONTEND_URL');

const EDITION_TTL_SECONDS = 300;
const TOURNAMENT_TTL_SECONDS = 120;
/** Bump when the context gains or loses fields: a deploy must not serve cached old shapes. */
const CONTEXT_SHAPE = 'v8';
/** Theme of the bbxlang line the context is checked against (`^0.8.0` → `0.8`). */
const STYLESHEET_URL = `https://cdn.jsdelivr.net/npm/@bbxlang/html@${BBX_SUPPORTED_BBXLANG.replace(/^\^(\d+\.\d+)\..*$/, '$1')}/dist/bbxlang.css`;

const logger = createLogger('api.bbx');

/** Parses the query of a request; a wrong value (unknown `view`, `lng`…) answers 400. */
function parseQuery<T>(
  schema: { safeParse(raw: unknown): { success: true; data: T } | { success: false; error: { issues: Array<{ path: PropertyKey[]; message: string }> } } },
  raw: unknown,
): T {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  throw new BadRequestException(parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '));
}

/**
 * `/bbx/*`: data contexts for bbxlang sheets. Public data only (drafts are never served);
 * readable anonymously, with a session, or with a client token (`otc_`, 180/min).
 * Shared contexts are cached in Redis under the edition generation counter, so any audited
 * change to the edition invalidates them. Redis down → computed on every request.
 */
@Controller('bbx')
export class BbxController {
  private readonly coalesce = createCoalescer<unknown>();

  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
    @Inject(BBX_REDIS) private readonly redis: RedisConnection,
    @Inject(BBX_FRONTEND_URL) private readonly frontendUrl: string,
    private readonly roster: RosterService,
    private readonly mappools: MappoolService,
    private readonly ladder: LadderService,
    private readonly stats: StatsService,
    private readonly appeals: ScreeningAppealService,
    private readonly permissions: StaffPermissionService,
    private readonly editions: EditionResolverService,
    private readonly guildAdmin: GuildAdminAccessService,
  ) {}

  private deps(): BbxContextDeps {
    return {
      dbRead: this.dbRead,
      dbWrite: this.dbWrite,
      roster: this.roster,
      mappools: this.mappools,
      ladder: this.ladder,
      stats: this.stats,
      frontendUrl: this.frontendUrl,
    };
  }

  /** Reads through Redis; any Redis failure degrades to computing the value. */
  private async cached<T>(key: string, ttlSeconds: number, compute: () => Promise<T>): Promise<T> {
    try {
      const hit = await this.redis.get(key);
      if (hit) return JSON.parse(hit) as T;
    } catch (error) {
      logger.warn('bbx.cache.read_failed', { error: error instanceof Error ? error.message : String(error) });
    }
    // A realtime event makes every open page ask again at once: compute it once.
    return this.coalesce(key, async () => {
      const value = await compute();
      try {
        await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
      } catch (error) {
        logger.warn('bbx.cache.write_failed', { error: error instanceof Error ? error.message : String(error) });
      }
      return value;
    }) as Promise<T>;
  }

  private async generation(key: string): Promise<string> {
    try {
      return (await this.redis.get(key)) ?? '0';
    } catch (error) {
      logger.warn('bbx.cache.generation_failed', { error: error instanceof Error ? error.message : String(error) });
      return `nocache-${Date.now()}`;
    }
  }

  private async editionContext(editionId: number, query: BbxEditionContextQuery): Promise<BbxEditionContext> {
    const gen = await this.generation(editionGenerationKey(editionId));
    const params = (BBX_EDITION_VIEWS[query.view].params ?? []).map((name) => query[name] ?? '-').join(':');
    const key = `ot:bbx:${CONTEXT_SHAPE}:ctx:${editionId}:${gen}:${query.view}:${query.lng}:${query.page}:${query.id ?? '-'}:${params}`;
    return this.cached(key, EDITION_TTL_SECONDS, () => buildBbxEditionContext(this.deps(), editionId, query));
  }

  private async requireEdition(id: string): Promise<number> {
    const editionId = await resolveEditionId(this.dbRead, requireEntityId(id, 'Edition'));
    if (!editionId) throw new NotFoundException('Edition not found');
    return editionId;
  }

  /** Signed-in user's relation to the edition. Never with client tokens, never cached. */
  private async me(request: AuthRequest, editionId: number, context: BbxEditionContext, urlLng: BbxEditionContextQuery['lng']) {
    if (request.auth?.kind !== 'jwt') return null;
    const me = await buildBbxMe(
      { dbRead: this.dbRead, roster: this.roster, appeals: this.appeals },
      editionId,
      Number(request.auth.userId),
      {
        lng: context.lng,
        base: editionBaseUrl(this.frontendUrl, urlLng, context.tournament.id, editionId),
        screening: context.view === 'screening',
        invites: context.view === 'my_team',
      },
    );
    if (!me || context.view !== 'my_team') return me;
    return { ...me, ...await buildTeamAgenda(this.dbRead, editionId, me, context) };
  }

  /** `?preview=1` from staff with dashboard access: drafts included, never cached. */
  private async canPreview(request: AuthRequest, editionId: number): Promise<boolean> {
    if (request.auth?.kind !== 'jwt') return false;
    return viewerHasCapability(
      { permissions: this.permissions, editions: this.editions, guildAdmin: this.guildAdmin },
      editionId,
      String(request.auth.userId),
      StaffCapability.ReadDashboard,
    );
  }

  @Get('manifest')
  manifest() {
    return {
      contextVersion: BBX_CONTEXT_VERSION,
      bbxlang: BBX_SUPPORTED_BBXLANG,
      pageSize: BBX_PAGE_SIZE,
      sources: bbxSourceSchema.options,
      views: Object.fromEntries(bbxEditionViewSchema.options.map((view) => [view, {
        ...BBX_EDITION_VIEWS[view],
        roots: bbxContextRoots(view),
        params: [
          'lng',
          ...(BBX_EDITION_VIEWS[view].paginated ? ['page'] : []),
          ...(BBX_EDITION_VIEWS[view].entity ? ['id'] : []),
          ...(BBX_EDITION_VIEWS[view].params ?? []),
        ],
      }])),
      tournamentViews: { home: { roots: ['contextVersion', 'view', 'lng', 'generatedAt', 'tournament', 'editions'], params: ['lng'] } },
      /** Named actions the site registers for sheets. */
      actions: BBX_SITE_ACTIONS,
    };
  }

  /** Texts of the sheets: the `t` block, and what every `labelKey` of a context names. */
  @Get('messages')
  messages(@Res({ passthrough: true }) response: Response, @Query() raw: Record<string, string>) {
    const { lng } = parseQuery(bbxMessagesQuerySchema, raw);
    response.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
    return { lng, messages: sheetMessages(lng) };
  }

  @Get('editions/:id/context')
  @UseGuards(OptionalJwtAuthGuard)
  async editionContextRoute(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
    @Param('id') id: string,
    @Query() raw: Record<string, string>,
  ) {
    const query = parseQuery(bbxEditionContextQuerySchema, raw);
    const editionId = await this.requireEdition(id);
    const preview = Boolean(query.preview) && await this.canPreview(request, editionId);
    const context = preview
      ? await buildBbxEditionContext(this.deps(), editionId, query, new Date(), true)
      : await this.editionContext(editionId, query);
    const me = await this.me(request, editionId, context, query.lng);
    if (!me && !preview) {
      response.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
      return context;
    }
    response.setHeader('Cache-Control', 'private, no-store');
    return { ...context, me };
  }

  @Get('tournaments/:id/context')
  async tournamentContextRoute(
    @Res({ passthrough: true }) response: Response,
    @Param('id') id: string,
    @Query() raw: Record<string, string>,
  ) {
    const query = parseQuery(bbxTournamentContextQuerySchema, raw);
    const tournamentId = requireEntityId(id, 'Tournament');
    response.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    const gen = await this.generation(tournamentGenerationKey(tournamentId));
    return this.cached(
      `ot:bbx:${CONTEXT_SHAPE}:tctx:${tournamentId}:${gen}:${query.view}:${query.lng}`,
      TOURNAMENT_TTL_SECONDS,
      () => buildBbxTournamentContext(this.deps(), tournamentId, query.lng),
    );
  }

  /** JSON Schema of the context (zod/v4) + the roots of `view` + a real example. */
  @Get('editions/:id/schema')
  async schema(@Param('id') id: string, @Query() raw: Record<string, string>) {
    const { view } = parseQuery(bbxSchemaQuerySchema, raw);
    const editionId = await this.requireEdition(id);
    return {
      view,
      roots: bbxContextRoots(view),
      schema: bbxEditionContextJsonSchema(),
      example: await this.editionContext(editionId, bbxEditionContextQuerySchema.parse({ view })),
    };
  }

  /** Branding as `--bbx-*` variables, for renderers outside the site. */
  @Get('editions/:id/theme')
  async theme(@Param('id') id: string): Promise<BbxTheme> {
    const editionId = await this.requireEdition(id);
    const viewer = await getEditionViewer(new DrizzleEditionRepository(this.dbRead, this.dbWrite), editionId, {
      includeDrafts: false,
      canViewDrafts: false,
    }) as Record<string, unknown> & { tournament: { logoUrl?: unknown; settings?: unknown } };
    const input = { status: viewer.status, editionSettings: viewer.settings, tournament: viewer.tournament };
    const media = resolveEditionBrandMedia(input);
    const color = resolveEditionBrandColor(input);
    return {
      variables: typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? { '--bbx-primary': color } : {},
      stylesheetUrl: STYLESHEET_URL,
      bannerUrl: media.banner ?? media.cover,
      logoUrl: media.icon,
    };
  }
}
