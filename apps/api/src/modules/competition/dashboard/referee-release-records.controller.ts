import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { createRefereeReleaseSchema, updateRefereeReleaseSchema } from '@osutourney/contracts/competition';
import { createRefereeRelease, listRefereeReleases, publishRefereeRelease, updateRefereeRelease } from '@osutourney/competition';
import { StaffCapability } from '@osutourney/roster';
import { RequireStaffCapability } from '../../roster/require-staff-capability.decorator.js';
import { requireEntityId } from '../../../entity-id.js';
import { CompetitionContext } from './competition-context.js';

/** Result releases that referees publish for a match. */
@Controller('dashboard/competition')
export class RefereeReleaseRecordsController {
  constructor(
    private readonly context: CompetitionContext,
  ) {}

  @Post('referee-releases')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  createRelease(@Body() body: unknown) {
    return createRefereeRelease(this.context.competition(), this.context.audit(), createRefereeReleaseSchema.parse(body));
  }

  @Patch('referee-releases/:id')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  updateRelease(@Param('id') id: string, @Body() body: unknown) {
    return updateRefereeRelease(this.context.competition(), this.context.audit(), requireEntityId(id), updateRefereeReleaseSchema.parse(body));
  }

  @Post('referee-releases/:id/publish')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  publishRelease(@Param('id') id: string) {
    return publishRefereeRelease(this.context.competition(), this.context.audit(), requireEntityId(id));
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('referee-releases')
  releases(@Query('matchId') matchId: string) { return listRefereeReleases(this.context.competition(), requireEntityId(matchId)); }
}
