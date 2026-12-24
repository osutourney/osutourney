import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { BillingService } from '@osutourney/billing';
import { GuildAdminAccessService } from './guild-admin-access.service.js';

type GuildRequest = { userId?: string; params?: Record<string, string | undefined> };

/** `:guildId` routes: active staff of the server's tournaments, its Discord admins and platform members. */
@Injectable()
export class GuildAccessGuard implements CanActivate {
  constructor(
    private readonly billing: BillingService,
    private readonly guildAdmin: GuildAdminAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { userId, params } = context.switchToHttp().getRequest<GuildRequest>();
    if (!userId) throw new UnauthorizedException('Authentication required');
    const guildId = params?.guildId?.trim();
    if (guildId && (
      await this.billing.assertGuildAccess(userId, guildId) || await this.guildAdmin.isGuildAdmin(userId, guildId)
    )) return true;
    throw new ForbiddenException('Guild access denied');
  }
}
