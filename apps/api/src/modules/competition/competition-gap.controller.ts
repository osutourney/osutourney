import { Body, Controller, Get, Inject, NotFoundException, Param, Post } from '@nestjs/common';
import { BillingService } from '@osutourney/billing';
import {
  getRefereeClientReleasesCatalog,
  getRefereeDesktopPolicy,
} from '../../lib/referee-releases.service.js';
import { assertEditionDonorAccess } from '../../billing-gates.js';
import { autoScheduleBodySchema, generateQualifierLobbiesBodySchema } from '@osutourney/contracts';
import { divisions, rounds, type Database } from '@osutourney/database';
import { getMatchCorrections, runAutoSchedule, createCompetitionStore } from '@osutourney/competition';
import { StaffCapability } from '@osutourney/roster';
import { eq } from 'drizzle-orm';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { requireEntityId } from '../../entity-id.js';

@Controller('dashboard')
export class CompetitionGapController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
    private readonly billing: BillingService,
  ) {}

  @Post('editions/:editionId/auto-schedule')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async autoScheduleEdition(@Param('editionId') editionId: string, @Body() body: unknown) {
    const resolved = requireEntityId(editionId);
    await assertEditionDonorAccess(this.billing, this.dbRead, resolved);
    return runAutoSchedule(createCompetitionStore(this.dbWrite), resolved, autoScheduleBodySchema.parse(body ?? {}));
  }

  @Post('rounds/:roundId/auto-schedule')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async autoScheduleRound(@Param('roundId') roundId: string, @Body() body: unknown) {
    const resolvedRoundId = requireEntityId(roundId);
    const [row] = await this.dbRead.select({ edition_id: divisions.edition_id })
      .from(rounds)
      .innerJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(eq(rounds.id, resolvedRoundId))
      .limit(1);
    if (!row?.edition_id) throw new NotFoundException('Round not found');
    await assertEditionDonorAccess(this.billing, this.dbRead, row.edition_id);
    return runAutoSchedule(
      createCompetitionStore(this.dbWrite),
      row.edition_id,
      autoScheduleBodySchema.parse(body ?? {}),
      { roundId: resolvedRoundId },
    );
  }

  @Post('rounds/:roundId/generate-qualifier-lobbies')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async generateQualifierLobbies(@Param('roundId') roundId: string, @Body() body: unknown) {
    const resolvedRoundId = requireEntityId(roundId);
    const [row] = await this.dbRead.select({ edition_id: divisions.edition_id })
      .from(rounds)
      .innerJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(eq(rounds.id, resolvedRoundId))
      .limit(1);
    if (!row?.edition_id) throw new NotFoundException('Round not found');
    // Free core path: qualifier grid is not donation-gated (unlike full auto-schedule).
    return runAutoSchedule(
      createCompetitionStore(this.dbWrite),
      row.edition_id,
      generateQualifierLobbiesBodySchema.parse(body ?? {}),
      { freeQualifier: true, roundId: resolvedRoundId },
    );
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('matches/:id/corrections')
  corrections(@Param('id') id: string) {
    return getMatchCorrections(createCompetitionStore(this.dbRead), requireEntityId(id));
  }

  @Get('referee/releases')
  refereeClientReleases() {
    return getRefereeClientReleasesCatalog();
  }

  @Get('referee/desktop-policy')
  refereeDesktopPolicy() {
    return getRefereeDesktopPolicy();
  }
}
