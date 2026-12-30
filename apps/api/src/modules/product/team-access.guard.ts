import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { parseEntityId, parseUserId } from '@osutourney/contracts/ids';
import { DomainError } from '@osutourney/domain-kit';
import { TeamAccessService, satisfiesLevel, type TeamAccessTarget } from '@osutourney/product';
import { EditionResolverService, StaffPermissionService, StaffScopeError, type StaffCapability } from '@osutourney/roster';
import { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';
import { TEAM_ACCESS_KEY, type TeamAccessOptions } from './team-access.constants.js';

type GuardedRequest = {
  userId?: string;
  params?: Record<string, unknown>;
  body?: Record<string, unknown>;
};

/** Players only touch their own team's resources; staff with the declared capability may too. */
@Injectable()
export class TeamAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: TeamAccessService,
    private readonly permissions: StaffPermissionService,
    private readonly editions: EditionResolverService,
    private readonly guildAdmin: GuildAdminAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<TeamAccessOptions | undefined>(
      TEAM_ACCESS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!options) return true;

    const request = context.switchToHttp().getRequest<GuardedRequest>();
    const userId = parseUserId(request.userId);
    if (!userId) throw new UnauthorizedException('Authentication required');

    const targetId = parseEntityId(this.rawTargetId(request, options) as string | number | undefined);
    if (!targetId) throw DomainError.notFound(`${options.from} not found`);

    const selfUserId = options.selfBodyField
      ? parseUserId(request.body?.[options.selfBodyField] as string | number | undefined)
      : null;
    await this.authorize({ kind: options.from, id: targetId }, userId, options, selfUserId === userId);
    return true;
  }

  /** Throws 403 unless the user's team level, a self action or a staff override allows it. */
  async authorize(
    target: TeamAccessTarget,
    userId: number,
    options: Pick<TeamAccessOptions, 'level' | 'staff'>,
    isSelfAction = false,
  ): Promise<void> {
    const { context: team, level } = await this.access.levelOf(target, userId);
    if (satisfiesLevel(level, options.level)) return;
    if (isSelfAction && level !== 'none') return;
    if (await this.staffMayOverride(team.editionId, team.teamId, userId, options.staff)) return;
    throw new ForbiddenException('You are not allowed to access this team resource');
  }

  private rawTargetId(request: GuardedRequest, options: TeamAccessOptions): unknown {
    return 'param' in options.source ? request.params?.[options.source.param] : request.body?.[options.source.body];
  }

  private async staffMayOverride(
    editionId: number | null,
    teamId: number,
    userId: number,
    staff: StaffCapability,
  ): Promise<boolean> {
    if (!editionId) return false;
    const scope = await this.editions.resolveScopeTarget('team', teamId);
    try {
      if (await this.permissions.hasCapability(editionId, userId, staff, scope)) return true;
    } catch (error) {
      if (!(error instanceof StaffScopeError)) throw error;
    }
    return this.guildAdmin.runsTournament(userId, await this.editions.resolveScopeTarget('edition', editionId));
  }
}
