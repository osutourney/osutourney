import { findTournamentIds, setTournamentVerified } from '@osutourney/tournament';
import {
  Put,
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  Headers,
  Inject,
  Injectable,
  Param,
  ForbiddenException,
  NotFoundException,
  Patch,
  Post,
  Query,
  Req,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  createClientTokenSchema,
  type ClientTokenDto,
  type CreatedClientTokenDto,
} from '@osutourney/contracts/client-tokens';
import { jobRunsQuerySchema } from '@osutourney/contracts/pagination';
import {
  billingCancelSchema,
  billingForceExtendSchema,
  billingSubscribeSchema,
  contributorSchema,
  createPlatformMemberSchema,
  createPlatformRequestSchema,
  enqueueNotificationSchema,
  opsDirectoryQuerySchema,
  opsServersQuerySchema,
  opsTournamentsQuerySchema,
  paddleWebhookSchema,
  resolvePlatformRequestSchema,
  stagingAccessDenySchema,
  stagingAccessGrantSchema,
  updateContributorSchema,
  updatePlatformMemberSchema,
  type PlatformRole,
} from '@osutourney/contracts/platform-features';
import { tournamentVerifiedSchema } from '@osutourney/contracts/ratings';
import {
  createTicketSchema,
  replyTicketSchema,
  ticketListQuerySchema,
  updateTicketStatusSchema,
} from '@osutourney/contracts/tickets';
import { createAuditWriter } from '@osutourney/audit';
import { listJobRuns } from '@osutourney/jobs';
import { BillingService } from '@osutourney/billing';
import { ContributorService } from '@osutourney/contributor';
import type { Database } from '@osutourney/database';
import { NotifyService } from '@osutourney/notify';
import { OperationsService, requirePlatformRole, TicketService } from '@osutourney/operations';
import { isStagingExemptPath, StagingAccessService } from '@osutourney/staging-access';
import {
  createClientToken,
  DrizzleClientTokenRepository,
  extractTokenFromRequest,
  revokeClientToken,
  verifyAccessJwt,
  type ClientTokenRow,
} from '@osutourney/identity';
import { respondList } from '../../list-page.js';
import { JwtAuthGuard } from '../identity/identity.module.js';
import { actingUserId } from '../../acting-user.js';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { GuildAccessGuard } from '../discord-bot/guild-access.guard.js';
import { requireEntityId, requireUserId } from '../../entity-id.js';

type PlatformRequest = Request & {
  userId?: string;
  platformMember?: Awaited<ReturnType<OperationsService['getMember']>>;
};

function serializeClientToken(row: ClientTokenRow): ClientTokenDto {
  return {
    id: String(row.id),
    name: row.name,
    prefix_hint: row.prefixHint,
    tournament_ids: row.tournamentIds,
    allowed_origins: row.allowedOrigins,
    created_by: row.created_by == null ? null : String(row.created_by),
    last_used_at: row.lastUsedAt?.toISOString() ?? null,
    expires_at: row.expiresAt?.toISOString() ?? null,
    revoked: row.revoked,
    created_at: row.createdAt.toISOString(),
  };
}

const PLATFORM_ROLES_KEY = 'platform_roles';
export const PlatformRoles = (...roles: PlatformRole[]) => SetMetadata(PLATFORM_ROLES_KEY, roles);

@Injectable()
export class PlatformMemberGuard implements CanActivate {
  constructor(private readonly operations: OperationsService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<PlatformRequest>();
    if (!request.userId) throw new UnauthorizedException('Authentication required');
    const member = await this.operations.getMember(request.userId);
    if (!member) throw new ForbiddenException('Platform membership required');
    request.platformMember = member;
    return true;
  }
}

@Injectable()
export class PlatformRoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<PlatformRole[] | undefined>(PLATFORM_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles?.length) return true;
    const request = context.switchToHttp().getRequest<PlatformRequest>();
    try {
      requirePlatformRole(request.platformMember, roles);
      return true;
    } catch {
      throw new ForbiddenException('Platform role required');
    }
  }
}

@Injectable()
export class StagingAccessGuard implements CanActivate {
  constructor(private readonly staging: StagingAccessService) {}
  async canActivate(context: ExecutionContext) {
    if (!this.staging.isGateEnabled()) return true;
    const request = context.switchToHttp().getRequest<PlatformRequest>();
    const path = request.path || request.url.split('?')[0] || '/';
    if (isStagingExemptPath(path)) return true;
    if (!request.userId) {
      const token = extractTokenFromRequest(request);
      if (token) {
        try {
          request.userId = (await verifyAccessJwt(token)).userId;
        } catch {
          request.userId = undefined;
        }
      }
    }
    if (!request.userId) {
      throw new UnauthorizedException({
        message: 'Staging login required',
        error: 'STAGING_LOGIN_REQUIRED',
      });
    }
    if (!(await this.staging.isAllowed(request.userId))) {
      throw new ForbiddenException({
        message: 'Staging access denied',
        error: 'STAGING_ACCESS_DENIED',
      });
    }
    return true;
  }
}

@Controller('user/billing')
@UseGuards(JwtAuthGuard)
export class UserBillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly operations: OperationsService,
  ) {}

  @Post('subscribe')
  subscribe(@Req() request: PlatformRequest, @Body() body: unknown) {
    const input = billingSubscribeSchema.parse(body);
    return this.billing.startSubscribe({ ...input, user_id: actingUserId(request, input.user_id) });
  }

  @Post('cancel')
  async cancel(@Req() request: PlatformRequest, @Body() body: unknown) {
    const input = billingCancelSchema.parse(body);
    const userId = actingUserId(request, input.user_id);
    if (!await this.billing.assertGuildAccess(userId, input.guild_id)) {
      throw new ForbiddenException('Guild access denied');
    }
    return this.billing.startCancel(userId, input.guild_id);
  }

  /** A billing action is visible to the user who started it (and to platform members). */
  @Get('actions/:actionId')
  async actionStatus(@Req() request: PlatformRequest, @Param('actionId') actionId: string) {
    const userId = actingUserId(request);
    const action = await this.billing.getByActionId(actionId);
    if (!action) return null;
    if (Number(action.user_id) !== userId && !await this.operations.getMember(String(userId))) {
      throw new ForbiddenException('Billing action belongs to another user');
    }
    return action;
  }

  @Get('me')
  me(@Req() request: PlatformRequest) {
    if (!request.userId) throw new UnauthorizedException('Authentication required');
    return this.billing.me(request.userId);
  }
}

@Controller('dashboard/billing')
@UseGuards(JwtAuthGuard)
export class DashboardBillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('guilds/:guildId')
  @UseGuards(GuildAccessGuard)
  async guildStatus(@Param('guildId') guildId: string) {
    const entitlement = await this.billing.getGuildEntitlement(guildId);
    const planCode = await this.billing.getGuildPlanCode(guildId);
    const donorActive = await this.billing.guildHasDonorAccess(guildId);
    return {
      guild: entitlement,
      pro: donorActive,
      donorActive,
      planCode,
      expiresAt: entitlement?.expiresAt ?? null,
      status: entitlement?.status ?? (donorActive ? 'active' : 'free'),
      banchoConcurrentLimit: await this.billing.banchoConcurrentLimit(guildId),
    };
  }

  @Get('guilds/:guildId/history')
  @UseGuards(GuildAccessGuard)
  guildHistory(@Param('guildId') guildId: string) {
    return this.billing.listGuildHistory(guildId);
  }

  @Post('ops/extend')
  @UseGuards(PlatformMemberGuard, PlatformRoleGuard)
  @PlatformRoles('billing', 'owner', 'operations')
  forceExtend(@Req() request: PlatformRequest, @Body() body: unknown) {
    const input = billingForceExtendSchema.parse(body);
    return this.billing.forceExtend(input.guild_id, input.months, request.userId);
  }
}

/** Support tickets of a community; its staff, its Discord admins and platform support may use them. */
@Controller('dashboard/guilds/:guildId/tickets')
@UseGuards(JwtAuthGuard, GuildAccessGuard)
export class DashboardTicketsController {
  constructor(
    private readonly tickets: TicketService,
    private readonly operations: OperationsService,
  ) {}

  @Get()
  list(@Param('guildId') guildId: string, @Query() query: unknown) {
    return this.tickets.list(guildId, ticketListQuerySchema.parse(query));
  }

  @Post()
  create(@Req() request: PlatformRequest, @Param('guildId') guildId: string, @Body() body: unknown) {
    return this.tickets.create(guildId, actingUserId(request), createTicketSchema.parse(body));
  }

  @Get(':ticketId')
  async detail(@Param('guildId') guildId: string, @Param('ticketId') ticketId: string) {
    const found = await this.tickets.get(guildId, requireEntityId(ticketId));
    if (!found) throw new NotFoundException('Ticket not found');
    return found;
  }

  @Post(':ticketId/messages')
  async reply(
    @Req() request: PlatformRequest,
    @Param('guildId') guildId: string,
    @Param('ticketId') ticketId: string,
    @Body() body: unknown,
  ) {
    const userId = actingUserId(request);
    const input = replyTicketSchema.parse(body);
    const fromSupport = Boolean(await this.operations.getMember(userId));
    const message = await this.tickets.reply(guildId, requireEntityId(ticketId), userId, input.body, fromSupport);
    if (!message) throw new NotFoundException('Ticket not found');
    return message;
  }

  @Patch(':ticketId/status')
  async setStatus(
    @Req() request: PlatformRequest,
    @Param('guildId') guildId: string,
    @Param('ticketId') ticketId: string,
    @Body() body: unknown,
  ) {
    const userId = actingUserId(request);
    const { status } = updateTicketStatusSchema.parse(body);
    const ticket = await this.tickets.setStatus(guildId, requireEntityId(ticketId), userId, status);
    if (!ticket) throw new NotFoundException('Ticket not found');
    return ticket;
  }
}

@Controller('webhooks/paddle')
export class PaddleWebhookController {
  constructor(private readonly billing: BillingService) {}
  @Post() handle(
    @Body() body: unknown,
    @Headers('paddle-signature') signature: string | undefined,
    @Req() request: RawBodyRequest<Request>,
  ) {
    return this.billing.handlePaddleWebhook(
      paddleWebhookSchema.parse(body),
      signature,
      request.rawBody?.toString('utf8'),
    );
  }
}

@Controller('dashboard/notifications')
@UseGuards(JwtAuthGuard, PlatformMemberGuard, PlatformRoleGuard)
@PlatformRoles('owner', 'operations', 'support', 'billing')
export class NotificationController {
  constructor(private readonly notify: NotifyService) {}
  @Get() list() { return this.notify.listNotifications(); }
  @Post() enqueue(@Body() body: unknown) { return this.notify.enqueue(enqueueNotificationSchema.parse(body)); }
}

@Controller('ops')
@UseGuards(PlatformMemberGuard, PlatformRoleGuard)
@PlatformRoles('owner', 'operations', 'support', 'billing')
export class OperationsController {
  constructor(
    private readonly operations: OperationsService,
    private readonly staging: StagingAccessService,
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
  ) {}
  @Get('me')
  me(@Req() request: PlatformRequest) {
    if (!request.platformMember) throw new ForbiddenException('Platform membership required');
    return { role: request.platformMember.role };
  }
  @Get('overview') overview() { return this.operations.listOverview(); }
  @Get('members') @PlatformRoles('owner', 'operations') members(@Query() query: Record<string, string>) {
    return this.operations.listMembers(query);
  }
  @Post('members') @PlatformRoles('owner') createMember(@Req() request: PlatformRequest, @Body() body: unknown) {
    return this.operations.createMember(createPlatformMemberSchema.parse(body), actingUserId(request));
  }
  @Patch('members/:id') @PlatformRoles('owner') updateMember(@Req() request: PlatformRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.operations.updateMember(requireEntityId(id), updatePlatformMemberSchema.parse(body), actingUserId(request));
  }
  @Delete('members/:id') @PlatformRoles('owner') deleteMember(@Req() request: PlatformRequest, @Param('id') id: string) {
    return this.operations.deleteMember(requireEntityId(id), actingUserId(request));
  }
  @Get('requests') requests(@Query() query: Record<string, string>) { return this.operations.listRequests(query); }
  @Get('requests/:id')
  async request(@Param('id') id: string) {
    const row = await this.operations.getRequest(requireEntityId(id));
    if (!row) throw new NotFoundException('Request not found');
    return row;
  }
  @Post('requests') createRequest(@Body() body: unknown) { return this.operations.createRequest(createPlatformRequestSchema.parse(body)); }
  @Patch('requests/:id') updateRequest(@Param('id') id: string, @Body() body: unknown) {
    const payload = createPlatformRequestSchema.shape.payload.parse(body);
    return this.operations.updateRequest(requireEntityId(id), payload);
  }
  @Delete('requests/:id') deleteRequest(@Param('id') id: string) { return this.operations.deleteRequest(requireEntityId(id)); }
  @Post('requests/:id/approve') approve(@Req() request: PlatformRequest, @Param('id') id: string, @Body() body: unknown) {
    const input = resolvePlatformRequestSchema.parse(body);
    return this.operations.resolveRequest(requireEntityId(id), 'approved', actingUserId(request), input.resolution);
  }
  @Post('requests/:id/reject') reject(@Req() request: PlatformRequest, @Param('id') id: string, @Body() body: unknown) {
    const input = resolvePlatformRequestSchema.parse(body);
    return this.operations.resolveRequest(requireEntityId(id), 'rejected', actingUserId(request), input.resolution);
  }
  @Get('users') users(@Query() query: Record<string, string>) { return this.operations.listUsersAdmin(query); }
  @Get('payments') payments(@Query() query: Record<string, string>) { return this.operations.listPayments(query); }
  @Get('directory')
  directory(@Query() query: Record<string, string>) {
    return this.operations.listDirectory(opsDirectoryQuerySchema.parse(query));
  }
  @Get('servers')
  servers(@Query() query: Record<string, string>) {
    return this.operations.listServers(opsServersQuerySchema.parse(query));
  }
  /** Alias for servers/guilds entitlement directory. */
  @Get('guilds')
  guilds(@Query() query: Record<string, string>) {
    return this.operations.listServers(opsServersQuerySchema.parse(query));
  }
  @Get('tournaments')
  tournaments(@Query() query: Record<string, string>) {
    return this.operations.listTournamentsAdmin(opsTournamentsQuerySchema.parse(query));
  }
  /** The badge is the platform's word, so hosts cannot set it on themselves. */
  @Put('tournaments/:id/verified') @PlatformRoles('owner', 'operations')
  async verifyTournament(@Req() request: PlatformRequest, @Param('id') id: string, @Body() body: unknown) {
    const tournamentId = requireEntityId(id);
    const { verified } = tournamentVerifiedSchema.parse(body);
    if (!await setTournamentVerified(this.dbWrite, tournamentId, verified)) {
      throw new NotFoundException('Tournament not found');
    }
    await createAuditWriter(this.dbWrite)({
      action: verified ? 'tournament.verify' : 'tournament.unverify',
      entityType: 'tournament',
      entityId: String(tournamentId),
      actor_id: actingUserId(request),
      after: { verified },
    });
    return { id: tournamentId, verified };
  }

  @Get('staging-access') async listStaging(@Query() query: Record<string, string>) {
    const rows = await this.staging.list();
    return respondList(rows as Array<Record<string, unknown>>, query, { keys: ['discord_id', 'user_id', 'reason', 'note', 'granted_by', 'status'] });
  }
  @Post('staging-access/allow')
  allowStaging(@Req() request: PlatformRequest, @Body() body: unknown) {
    const input = stagingAccessGrantSchema.parse(body);
    return this.staging.allow({
      ...input,
      granted_by: request.userId ? requireUserId(request.userId) : undefined,
    });
  }
  @Post('staging-access/deny')
  async denyStaging(@Body() body: unknown) {
    return this.staging.deny(stagingAccessDenySchema.parse(body));
  }

  /** Read-only `otc_` tokens for partner editors. The secret is returned once, on create. */
  @Get('client-tokens') @PlatformRoles('owner', 'operations')
  async listClientTokens(): Promise<ClientTokenDto[]> {
    const rows = await new DrizzleClientTokenRepository(this.dbWrite, this.dbRead).list();
    return rows.map(serializeClientToken);
  }

  @Post('client-tokens') @PlatformRoles('owner', 'operations')
  async createClientToken(@Req() request: PlatformRequest, @Body() body: unknown): Promise<CreatedClientTokenDto> {
    const input = createClientTokenSchema.parse(body ?? {});
    const tournamentIds = input.tournament_ids === 'all' ? null : [...new Set(input.tournament_ids)];
    if (tournamentIds) {
      const found = await findTournamentIds(this.dbRead, tournamentIds);
      if (found.length !== tournamentIds.length) throw new NotFoundException('Unknown tournament_ids');
    }
    const { row, token } = await createClientToken(
      new DrizzleClientTokenRepository(this.dbWrite, this.dbRead),
      createAuditWriter(this.dbWrite),
      String(requireUserId(request.userId ?? '')),
      {
        name: input.name,
        tournamentIds,
        allowedOrigins: input.allowed_origins,
        expiresAt: input.expires_at ? new Date(input.expires_at) : null,
      },
    );
    return { token, client_token: serializeClientToken(row) };
  }

  @Delete('client-tokens/:id') @PlatformRoles('owner', 'operations')
  async revokeClientToken(@Req() request: PlatformRequest, @Param('id') id: string): Promise<ClientTokenDto> {
    const row = await revokeClientToken(
      new DrizzleClientTokenRepository(this.dbWrite, this.dbRead),
      createAuditWriter(this.dbWrite),
      String(requireUserId(request.userId ?? '')),
      id,
    );
    return serializeClientToken(row);
  }
}

@Controller('dashboard/ops')
@UseGuards(JwtAuthGuard, PlatformMemberGuard, PlatformRoleGuard)
@PlatformRoles('owner', 'operations', 'support', 'billing')
export class DashboardOpsController {
  constructor(@Inject(DB_READ) private readonly dbRead: Database) {}

  /** List JobRun rows — filter `?status=failed` for alert triage. */
  @Get('job-runs')
  jobRuns(@Query() query: Record<string, string> = {}) {
    return listJobRuns(this.dbRead, jobRunsQuerySchema.parse(query));
  }
}

@Controller('staging-access')
export class StagingAccessController {
  constructor(private readonly staging: StagingAccessService) {}
  @Get('status') status() { return this.staging.getStatus(); }
  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() request: PlatformRequest) {
    if (!request.userId) throw new UnauthorizedException('Authentication required');
    return this.staging.getMe(request.userId);
  }
}

@Controller('dashboard/contributors')
@UseGuards(JwtAuthGuard, PlatformMemberGuard, PlatformRoleGuard)
@PlatformRoles('owner', 'operations', 'support', 'billing')
export class DashboardContributorController {
  constructor(private readonly contributors: ContributorService) {}
  @Get() async list(@Query() query: Record<string, string>) {
    const rows = await this.contributors.list(true);
    return respondList(rows as Array<Record<string, unknown>>, query, {
      keys: ['name', 'roles'],
      filter: (row, record) => {
        if (record.active === 'yes' && row.active === false) return false;
        if (record.active === 'no' && row.active !== false) return false;
        return true;
      },
    });
  }
  @Post()
  @PlatformRoles('owner', 'operations')
  create(@Body() body: unknown) { return this.contributors.create(contributorSchema.parse(body)); }
  @Patch(':id')
  @PlatformRoles('owner', 'operations')
  update(@Param('id') id: string, @Body() body: unknown) {
    return this.contributors.update(requireEntityId(id), updateContributorSchema.parse(body));
  }
  @Delete(':id')
  @PlatformRoles('owner', 'operations')
  delete(@Param('id') id: string) { return this.contributors.delete(requireEntityId(id)); }
}

@Controller('site/contributors')
export class SiteContributorController {
  constructor(private readonly contributors: ContributorService) {}
  @Get() async list(@Query() query: Record<string, string>) {
    const rows = await this.contributors.list();
    return respondList(rows as Array<Record<string, unknown>>, query, { keys: ['name', 'role'] });
  }
}
