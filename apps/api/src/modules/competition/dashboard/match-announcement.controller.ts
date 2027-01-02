import { Controller, Get, Param, Post, Req } from '@nestjs/common';
import { getMatchAnnouncements, requestMatchAnnouncement } from '@osutourney/competition';
import { loadApiEnv } from '@osutourney/config';
import { matchNoticeSchema } from '@osutourney/contracts/match-announcement';
import { StaffCapability } from '@osutourney/roster';
import { actingUserId } from '../../../acting-user.js';
import { requireEntityId } from '../../../entity-id.js';
import { type AuthRequest } from '../../identity/identity.module.js';
import { RequireStaffCapability } from '../../roster/require-staff-capability.decorator.js';
import { CompetitionStores } from '../competition-stores.js';

const env = loadApiEnv();
const botConfigured = Boolean(env.DISCORD_BOT_TOKEN);

/** The notices of a match: to copy, or for the bot to post. */
@Controller('dashboard/competition')
export class MatchAnnouncementController {
  constructor(private readonly stores: CompetitionStores) {}

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('matches/:id/announcements')
  get(@Param('id') id: string) {
    return getMatchAnnouncements(
      this.stores.announcements(env.DISCORD_BOT_TOKEN), requireEntityId(id),
      { siteUrl: env.FRONTEND_URL, botConfigured },
    );
  }

  @Post('matches/:id/announcements/:notice')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  send(@Param('id') id: string, @Param('notice') notice: string, @Req() request: AuthRequest) {
    return requestMatchAnnouncement(
      this.stores.announcements(env.DISCORD_BOT_TOKEN),
      { audit: this.stores.audit(), enqueue: (matchId, kind) => this.stores.enqueueAnnouncement(matchId, kind) },
      requireEntityId(id),
      matchNoticeSchema.parse(notice),
      { botConfigured, actorId: String(actingUserId(request)) },
    );
  }
}
