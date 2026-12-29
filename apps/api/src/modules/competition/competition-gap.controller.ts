import { CompetitionStores } from './competition-stores.js';
import { EditionGates } from '../platform/edition-gates.js';
import { Body, Controller, Get, NotFoundException, Param, Post } from '@nestjs/common';
import {
  getRefereeClientReleasesCatalog,
  getRefereeDesktopPolicy,
} from '../../lib/referee-releases.service.js';
import {
  autoScheduleBodySchema,
  generateQualifierLobbiesBodySchema,
} from '@osutourney/contracts/competition';
import { getMatchCorrections, runAutoSchedule } from '@osutourney/competition';
import { StaffCapability } from '@osutourney/roster';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { requireEntityId } from '../../entity-id.js';

@Controller('dashboard')
export class CompetitionGapController {
  constructor(
    private readonly stores: CompetitionStores,
    private readonly gates: EditionGates,
  ) {}

  @Post('editions/:editionId/auto-schedule')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async autoScheduleEdition(@Param('editionId') editionId: string, @Body() body: unknown) {
    const resolved = requireEntityId(editionId);
    await this.gates.assertDonor(resolved);
    return runAutoSchedule(this.stores.write(), resolved, autoScheduleBodySchema.parse(body ?? {}));
  }

  @Post('rounds/:roundId/auto-schedule')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async autoScheduleRound(@Param('roundId') roundId: string, @Body() body: unknown) {
    const resolvedRoundId = requireEntityId(roundId);
    const editionId = await this.stores.divisionRoundEditionId(resolvedRoundId);
    if (!editionId) throw new NotFoundException('Round not found');
    await this.gates.assertDonor(editionId);
    return runAutoSchedule(
      this.stores.write(),
      editionId,
      autoScheduleBodySchema.parse(body ?? {}),
      { roundId: resolvedRoundId },
    );
  }

  @Post('rounds/:roundId/generate-qualifier-lobbies')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async generateQualifierLobbies(@Param('roundId') roundId: string, @Body() body: unknown) {
    const resolvedRoundId = requireEntityId(roundId);
    const editionId = await this.stores.divisionRoundEditionId(resolvedRoundId);
    if (!editionId) throw new NotFoundException('Round not found');
    // Free core path: qualifier grid is not donation-gated (unlike full auto-schedule).
    return runAutoSchedule(
      this.stores.write(),
      editionId,
      generateQualifierLobbiesBodySchema.parse(body ?? {}),
      { freeQualifier: true, roundId: resolvedRoundId },
    );
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('matches/:id/corrections')
  corrections(@Param('id') id: string) {
    return getMatchCorrections(this.stores.read(), requireEntityId(id));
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
