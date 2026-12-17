import {
  Body, CanActivate, ConflictException, Controller, Delete, ExecutionContext, Get, Headers, Inject, Injectable, Param,
  ForbiddenException, NotFoundException, Patch, Post, Query, Req, SetMetadata, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  billingCancelSchema, billingChangePlanSchema, billingForceExtendSchema, billingSubscribeSchema,
  contributorSchema, createPlatformMemberSchema, createPlatformRequestSchema, createTicketSchema,
  replyTicketSchema, ticketListQuerySchema, updateTicketStatusSchema,
  enqueueNotificationSchema, opsDirectoryQuerySchema, opsServersQuerySchema, opsTournamentsQuerySchema,
  paddleWebhookSchema, resolvePlatformRequestSchema,
  stagingAccessDenySchema, stagingAccessGrantSchema,
  updateContributorSchema, updatePlatformMemberSchema,
  type PlatformRole,
} from '@osutourney/contracts';
import { listJobRuns } from '@osutourney/audit';
import { BillingService } from '@osutourney/billing';
import { ContributorService } from '@osutourney/contributor';
import type { Database } from '@osutourney/database';
import { NotifyService } from '@osutourney/notify';
import { OperationsService, requirePlatformRole, TicketClosedError, TicketService } from '@osutourney/operations';
import { isStagingExemptPath, StagingAccessService } from '@osutourney/staging-access';
import { extractTokenFromRequest, verifyAccessJwt } from '@osutourney/identity';
import { respondList } from '../../list-page.js';
import { JwtAuthGuard } from '../identity/identity.module.js';
import { DB_READ } from '../data.module.js';
import { requireEntityId, requireUserId } from '../../entity-id.js';

type PlatformRequest = Request & {
  userId?: string;
  platformMember?: Awaited<ReturnType<OperationsService['getMember']>>;
};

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
  constructor(private readonly billing: BillingService) {}

  @Post('subscribe')
  subscribe(@Req() request: PlatformRequest, @Body() body: unknown) {
    const input = billingSubscribeSchema.parse(body);
    return this.billing.startSubscribe({
      ...input,
      user_id: requireUserId(request.userId ?? input.user_id ?? ''),
    });
  }

  @Post('cancel')
  cancel(@Req() request: PlatformRequest, @Body() body: unknown) {
    const input = billingCancelSchema.parse(body);
    return this.billing.startCancel(request.userId ?? input.user_id ?? '', input.guild_id);
  }

  @Get('actions/:actionId')
  actionStatus(@Param('actionId') actionId: string) {
    return this.billing.getByActionId(actionId);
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

  @Post('change-plan')
  changePlan(@Req() request: PlatformRequest, @Body() body: unknown) {
    const input = billingChangePlanSchema.parse(body);
    return this.billing.changePlan({
      ...input,
      user_id: requireUserId(request.userId ?? input.user_id ?? ''),
    });
  }

  @Get('guilds/:guildId')
  async guildStatus(@Req() request: PlatformRequest, @Param('guildId') guildId: string) {
    if (!request.userId) throw new UnauthorizedException('Authentication required');
    const allowed = await this.billing.assertGuildAccess(request.userId, guildId);
    if (!allowed) throw new ForbiddenException('Guild access denied');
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
  async guildHistory(@Req() request: PlatformRequest, @Param('guildId') guildId: string) {
    if (!request.userId) throw new UnauthorizedException('Authentication required');
    const allowed = await this.billing.assertGuildAccess(request.userId, guildId);
    if (!allowed) throw new ForbiddenException('Guild access denied');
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

/** Support tickets of a community; any staff of the guild (or platform support) may use them. */
@Controller('dashboard/guilds/:guildId/tickets')
@UseGuards(JwtAuthGuard)
export class DashboardTicketsController {
  constructor(
    private readonly tickets: TicketService,
    private readonly billing: BillingService,
    private readonly operations: OperationsService,
  ) {}

  private async actor(request: PlatformRequest, guildId: string) {
    if (!request.userId) throw new UnauthorizedException('Authentication required');
    const allowed = await this.billing.assertGuildAccess(request.userId, guildId);
    if (!allowed) throw new ForbiddenException('Guild access denied');
    return requireUserId(request.userId);
  }

  @Get()
  async list(@Req() request: PlatformRequest, @Param('guildId') guildId: string, @Query() query: unknown) {
    await this.actor(request, guildId);
    return this.tickets.list(guildId, ticketListQuerySchema.parse(query));
  }

  @Post()
  async create(@Req() request: PlatformRequest, @Param('guildId') guildId: string, @Body() body: unknown) {
    const userId = await this.actor(request, guildId);
    return this.tickets.create(guildId, userId, createTicketSchema.parse(body));
  }

  @Get(':ticketId')
  async detail(
    @Req() request: PlatformRequest,
    @Param('guildId') guildId: string,
    @Param('ticketId') ticketId: string,
  ) {
    await this.actor(request, guildId);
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
    const userId = await this.actor(request, guildId);
    const input = replyTicketSchema.parse(body);
    const fromSupport = Boolean(await this.operations.getMember(userId));
    try {
      const message = await this.tickets.reply(guildId, requireEntityId(ticketId), userId, input.body, fromSupport);
      if (!message) throw new NotFoundException('Ticket not found');
      return message;
    } catch (error) {
      if (error instanceof TicketClosedError) throw new ConflictException(error.message);
      throw error;
    }
  }

  @Patch(':ticketId/status')
  async setStatus(
    @Req() request: PlatformRequest,
    @Param('guildId') guildId: string,
    @Param('ticketId') ticketId: string,
    @Body() body: unknown,
  ) {
    const userId = await this.actor(request, guildId);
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
  @Post('members') @PlatformRoles('owner') createMember(@Body() body: unknown) { return this.operations.createMember(createPlatformMemberSchema.parse(body)); }
  @Patch('members/:id') @PlatformRoles('owner') updateMember(@Param('id') id: string, @Body() body: unknown) {
    return this.operations.updateMember(requireEntityId(id), updatePlatformMemberSchema.parse(body));
  }
  @Delete('members/:id') @PlatformRoles('owner') deleteMember(@Param('id') id: string) { return this.operations.deleteMember(requireEntityId(id)); }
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
  @Post('requests/:id/approve') approve(@Param('id') id: string, @Body() body: unknown) {
    const input = resolvePlatformRequestSchema.parse(body);
    return this.operations.resolveRequest(requireEntityId(id), 'approved', input.reviewed_by, input.resolution);
  }
  @Post('requests/:id/reject') reject(@Param('id') id: string, @Body() body: unknown) {
    const input = resolvePlatformRequestSchema.parse(body);
    return this.operations.resolveRequest(requireEntityId(id), 'rejected', input.reviewed_by, input.resolution);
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
}

@Controller('dashboard/ops')
@UseGuards(JwtAuthGuard, PlatformMemberGuard, PlatformRoleGuard)
@PlatformRoles('owner', 'operations', 'support', 'billing')
export class DashboardOpsController {
  constructor(@Inject(DB_READ) private readonly dbRead: Database) {}

  /** List JobRun rows — filter `?status=failed` for alert triage. */
  @Get('job-runs')
  jobRuns(
    @Query('status') status?: string,
    @Query('jobName') jobName?: string,
    @Query('limit') limit?: string,
    @Query() query: Record<string, string> = {},
  ) {
    const parsedLimit = limit ? Number(limit) : 100;
    return listJobRuns(this.dbRead, {
      status: status || undefined,
      jobName: jobName || undefined,
      q: query.q,
      page: query.page ? Number(query.page) : undefined,
      limit: Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 500) : 100,
    });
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
