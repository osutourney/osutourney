import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { parseUserId } from '@osutourney/contracts';
import { users, type Database } from '@osutourney/database';
import { DomainError } from '@osutourney/domain-kit';
import { eq } from 'drizzle-orm';
import { DB_WRITE } from '../data.module.js';
import type { AuthRequest } from './auth-request.js';

/**
 * osu! signs users in; taking part in or organizing tournaments also needs a linked Discord.
 * Reads the primary because users arrive here right after linking.
 */
@Injectable()
export class DiscordLinkedGuard implements CanActivate {
  constructor(@Inject(DB_WRITE) private readonly dbWrite: Database) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    // Integration keys are already bound to a Discord server.
    if (request.auth?.kind === 'apiKey') return true;
    const id = parseUserId(request.userId);
    if (!id) throw new UnauthorizedException('Authentication required');
    const [user] = await this.dbWrite.select({ discordId: users.discordId })
      .from(users).where(eq(users.id, id)).limit(1);
    if (!user?.discordId) {
      throw DomainError.forbidden('Link your Discord account in Settings first', 'DISCORD_REQUIRED');
    }
    return true;
  }
}
