import { EditionGates } from '../platform/edition-gates.js';
import { discordBotSources, shiftSources } from '@osutourney/wiring';
import { guildOfEdition } from '@osutourney/wiring';
import { communitySources } from '../community/community-sources.js';
import { createCommunityStore, FollowService, StaffShiftService } from '@osutourney/community';
import { botCommandRegistrationSchema, guildMemberSearchSchema } from '@osutourney/contracts/api-inputs';
import { RosterObserver } from '../roster/roster-observer.js';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Module,
  Param,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
  forwardRef,
  type RawBodyRequest,
} from '@nestjs/common';
import { loadApiEnv } from '@osutourney/config';
import { QUEUE_NAMES } from '@osutourney/contracts';
import { parseUserId } from '@osutourney/contracts/ids';
import type { Database } from '@osutourney/database';
import {
  DiscordBotService,
  DiscordGuildService,
  discordIconUrl,
  getBotCommandCatalog,
  pageBotCommandCatalog,
  isDiscordAdminPermissions,
  registerDiscordApplicationCommands,
  toDiscordRegistrationPayloads,
  verifyDiscordInteractionRequest,
  type AccessibleGuildDto,
  type DiscordInteraction,
} from '@osutourney/discord-bot';
import { createUserRepository, getDiscordAccessToken, readUser } from '@osutourney/identity';
import { DISCORD_BOT_PERMISSIONS } from '@osutourney/rules/discord-setup';
import { createQueue } from '@osutourney/queue';
import { listStaffGuildRows, RosterService, StaffPermissionService } from '@osutourney/roster';
import type { Request, Response } from 'express';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { IdentityModule, JwtAuthGuard } from '../identity/identity.module.js';
import { resolveFrontendRedirect } from '../identity/redirects.js';
import { PlatformModule } from '../platform/platform.module.js';
import { PlatformAdminOnly } from '../platform/platform-admin.decorator.js';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';
import { RosterModule } from '../roster/roster.module.js';
import { createDiscordBotActions } from './discord-bot-actions.js';
import { GuildAccessGuard } from './guild-access.guard.js';
import { GuildAdminModule } from './guild-admin.module.js';
import { DiscordCommandSyncService } from './discord-command-sync.service.js';

type AuthRequest = Request & { userId?: string };

@Controller()
class DiscordBotController {
  private readonly env = loadApiEnv();
  private readonly token = this.env.DISCORD_BOT_TOKEN;
  private readonly applicationId = this.env.DISCORD_CLIENT_ID;

  constructor(
    private readonly bot: DiscordBotService,
    private readonly guilds: DiscordGuildService,
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
  ) {}

  @Get('bot-commands')
  commands(@Query() query: Record<string, string>) {
    return pageBotCommandCatalog(query.lang || 'en', query);
  }

  /** Discord Application Command registration payloads matching the catalog. */
  @Get('bot-commands/registration')
  registration() {
    return { commands: toDiscordRegistrationPayloads() };
  }

  /**
   * PUT catalog slash commands (with typed options) to Discord.
   * Body optional: `{ "guildId": "…" }` for instant guild-scoped sync.
   */
  @Post('bot-commands/registration')
  @PlatformAdminOnly('owner', 'operations')
  async syncRegistration(@Body() body?: unknown) {
    const { guildId } = botCommandRegistrationSchema.parse(body ?? {});
    this.requireToken();
    if (!this.applicationId) {
      throw new BadRequestException('DISCORD_CLIENT_ID (application id) is not configured');
    }
    return registerDiscordApplicationCommands({
      botToken: this.token,
      applicationId: this.applicationId,
      guildId: guildId || undefined,
    });
  }

  @Post('discord/interactions')
  @HttpCode(200)
  interactions(
    @Body() body: DiscordInteraction,
    @Headers('x-signature-ed25519') signature: string | undefined,
    @Headers('x-signature-timestamp') timestamp: string | undefined,
    @Req() request: RawBodyRequest<Request>,
  ) {
    const publicKey = this.env.DISCORD_PUBLIC_KEY.trim();
    if (!publicKey) {
      throw new ServiceUnavailableException('DISCORD_PUBLIC_KEY is not configured');
    }
    const rawBody = request.rawBody;
    if (
      !signature ||
      !timestamp ||
      !rawBody ||
      !verifyDiscordInteractionRequest({
        publicKeyHex: publicKey,
        signatureHex: signature,
        timestamp,
        rawBody,
      })
    ) {
      throw new UnauthorizedException('Invalid Discord interaction signature');
    }
    return this.bot.handleInteraction(body);
  }

  @Get('discord/guilds/:guildId/roles')
  @UseGuards(JwtAuthGuard, GuildAccessGuard)
  roles(@Param('guildId') guildId: string, @Query('q') q = '') {
    this.requireToken();
    return this.guilds.roles(guildId, q);
  }

  @Get('discord/guilds/:guildId/roles/:id')
  @UseGuards(JwtAuthGuard, GuildAccessGuard)
  async role(@Param('guildId') guildId: string, @Param('id') id: string) {
    this.requireToken();
    return (await this.guilds.roles(guildId)).find((row) => row.id === id) ?? null;
  }

  @Get('discord/guilds/:guildId/channels')
  @UseGuards(JwtAuthGuard, GuildAccessGuard)
  channels(@Param('guildId') guildId: string, @Query('q') q = '', @Query('forums') forums?: string) {
    this.requireToken();
    return this.guilds.channels(guildId, q, { forums: forums === '1' });
  }

  @Get('discord/guilds/:guildId/channels/:id')
  @UseGuards(JwtAuthGuard, GuildAccessGuard)
  async channel(@Param('guildId') guildId: string, @Param('id') id: string) {
    this.requireToken();
    return (await this.guilds.channels(guildId)).find((row) => row.id === id) ?? null;
  }

  @Get('discord/guilds/:guildId/categories')
  @UseGuards(JwtAuthGuard, GuildAccessGuard)
  categories(@Param('guildId') guildId: string, @Query('q') q = '') {
    this.requireToken();
    return this.guilds.categories(guildId, q);
  }

  @Get('discord/guilds/:guildId')
  @UseGuards(JwtAuthGuard, GuildAccessGuard)
  guild(@Param('guildId') guildId: string) {
    this.requireToken();
    return this.guilds.guild(guildId);
  }

  @Get('discord/guilds/:guildId/members/search')
  @UseGuards(JwtAuthGuard, GuildAccessGuard)
  membersSearchGet(
    @Param('guildId') guildId: string,
    @Query('q') q?: string,
    @Query('query') query?: string,
  ) {
    this.requireToken();
    return this.guilds.searchMembers(guildId, q || query || '');
  }

  @Post('discord/guilds/:guildId/members/search')
  @UseGuards(JwtAuthGuard, GuildAccessGuard)
  membersSearchPost(
    @Param('guildId') guildId: string,
    @Body() body: unknown,
    @Query('q') q?: string,
    @Query('query') query?: string,
  ) {
    this.requireToken();
    return this.guilds.searchMembers(guildId, guildMemberSearchSchema.parse(body ?? {}).query || q || query || '');
  }

  @Post('discord/guilds/search')
  @UseGuards(JwtAuthGuard)
  async guildsSearch(@Req() request: AuthRequest, @Query() query: Record<string, string> = {}) {
    const userId = parseUserId(request.userId);
    if (!userId) throw new BadRequestException('User not found');
    const user = await readUser(this.dbRead, requireUserId(userId));
    if (!user) throw new BadRequestException('User not found');
    const byId = new Map<string, AccessibleGuildDto>();

    try {
      const accessToken = await getDiscordAccessToken(createUserRepository(this.dbWrite, this.dbRead), userId);
      if (accessToken) {
        const oauthGuilds = await this.guilds.userGuilds(accessToken);
        for (const guild of oauthGuilds) {
          const isAdmin = guild.owner || isDiscordAdminPermissions(guild.permissions);
          if (!isAdmin) continue;
          byId.set(guild.id, {
            id: guild.id,
            name: guild.name,
            icon_url: discordIconUrl(guild.id, guild.icon),
            owner: guild.owner,
            is_admin: true,
            is_staff: false,
            staff_pending: false,
            bot_in_guild: false,
          });
        }
      }
    } catch {
      /* OAuth guilds optional when Discord access was revoked: staff guilds still list. */
    }

    const staffRows = await listStaffGuildRows(this.dbRead, userId, guildOfEdition);

    for (const row of staffRows) {
      const guildId = row.hostGuildId || row.guild_id;
      if (!guildId) continue;
      const existing = byId.get(guildId);
      if (existing) {
        existing.is_staff = existing.is_staff || row.active;
        existing.staff_pending = existing.staff_pending || !row.active;
        continue;
      }
      byId.set(guildId, {
        id: guildId,
        name: guildId,
        icon_url: null,
        owner: false,
        is_admin: false,
        is_staff: row.active,
        staff_pending: !row.active,
        bot_in_guild: false,
      });
    }

    const results = await Promise.all([...byId.values()].map(async (guild) => {
      const bot_in_guild = this.token ? await this.guilds.botInGuild(guild.id) : false;
      // Known only through a staff row: the bot can tell its name and icon.
      const info = bot_in_guild && guild.name === guild.id
        ? await this.guilds.guild(guild.id).catch(() => null)
        : null;
      return {
        ...guild,
        bot_in_guild,
        name: typeof info?.name === 'string' ? info.name : guild.name,
        icon_url: typeof info?.icon === 'string' ? discordIconUrl(guild.id, info.icon) : guild.icon_url,
      };
    }));
    results.sort((a, b) => Number(b.bot_in_guild) - Number(a.bot_in_guild));
    return respondList(results as unknown as Array<Record<string, unknown>>, query, { keys: ['name', 'id'] });
  }

  @Get('discord/bot/invite')
  botInvite(
    @Query('guild_id') guildId: string | undefined,
    @Query('guildId') guildIdAlt: string | undefined,
    @Query('returnTo') returnTo: string | undefined,
  ) {
    if (!this.applicationId) {
      throw new BadRequestException('DISCORD_CLIENT_ID is not configured');
    }
    const gid = guildId || guildIdAlt;
    const params = new URLSearchParams({
      client_id: this.applicationId,
      permissions: DISCORD_BOT_PERMISSIONS,
      scope: 'bot applications.commands',
    });
    if (gid) {
      params.set('guild_id', gid);
      params.set('disable_guild_select', 'true');
    }
    if (this.env.DISCORD_BOT_REDIRECT_URL) {
      params.set('redirect_uri', this.env.DISCORD_BOT_REDIRECT_URL);
      params.set('response_type', 'code');
      if (returnTo) {
        params.set(
          'state',
          Buffer.from(JSON.stringify({ returnTo }), 'utf8').toString('base64url'),
        );
      }
    }
    // SPA clients fetch this as JSON and open `url` themselves (redirect breaks CORS/fetch).
    return { url: `https://discord.com/api/oauth2/authorize?${params.toString()}` };
  }

  @Get('discord/bot/callback')
  botCallback(
    @Query('guild_id') guildId: string | undefined,
    @Query('state') state: string | undefined,
    @Res() response: Response,
  ) {
    let returnTo = this.env.FRONTEND_URL;
    if (state) {
      try {
        const parsed = JSON.parse(Buffer.from(state, 'base64url').toString('utf8')) as { returnTo?: string };
        returnTo = resolveFrontendRedirect(parsed.returnTo);
      } catch {
        /* ignore */
      }
    }
    const url = new URL(returnTo);
    url.searchParams.set('bot', 'added');
    if (guildId) url.searchParams.set('guild_id', guildId);
    return response.redirect(url.toString());
  }

  private requireToken() {
    if (!this.token) throw new ServiceUnavailableException('Discord bot token is not configured');
  }
}

@Module({
  imports: [forwardRef(() => IdentityModule), PlatformModule, GuildAdminModule, forwardRef(() => RosterModule)],
  controllers: [DiscordBotController],
  providers: [
    {
      provide: DiscordBotService,
      inject: [DB_READ, DB_WRITE, RosterService, StaffPermissionService, RosterObserver, EditionGates],
      useFactory: (
        dbRead: Database, dbWrite: Database, roster: RosterService, permissions: StaffPermissionService,
        observer: RosterObserver, gates: EditionGates,
      ) => {
        const { REDIS_URL: redisUrl, FRONTEND_URL, DISCORD_BOT_TOKEN } = loadApiEnv();
        return new DiscordBotService(
          createDiscordBotActions({ dbRead, dbWrite, roster, permissions, observer, openEdition: gates.opener() }),
          new FollowService(createCommunityStore({ dbRead: dbWrite, dbWrite }), communitySources(dbWrite)),
          discordBotSources(dbWrite),
          (language) => `${FRONTEND_URL.replace(/\/+$/, '')}/${language}/settings`,
          createQueue(QUEUE_NAMES.competitionImportOsuScores, redisUrl),
          createQueue(QUEUE_NAMES.mappoolGeneratePack, redisUrl),
          DISCORD_BOT_TOKEN,
          new StaffShiftService(createCommunityStore({ dbRead: dbWrite, dbWrite }), shiftSources(dbWrite)),
        );
      },
    },
    DiscordCommandSyncService,
  ],
  exports: [GuildAdminModule],
})
export class DiscordBotModule {}
