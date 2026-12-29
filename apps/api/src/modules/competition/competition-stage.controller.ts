import { Body, Controller, Get, Inject, Param, Post, Req } from '@nestjs/common';
import { createAuditWriter } from '@osutourney/audit';
import { loadEnv } from '@osutourney/config';
import {
  createCompetitionStore,
  DrizzleRoundRepository,
  finalizeGroupStage,
  finalizeQualifierRound,
  getGroupStage,
  getRound,
  refreshEditionCompetition,
  setGroupDraw,
} from '@osutourney/competition';
import { finalizeQualifierRoundSchema } from '@osutourney/contracts/competition';
import { finalizeGroupStageSchema, groupDrawSchema } from '@osutourney/contracts/group-stage';
import type { Database } from '@osutourney/database';
import { createLogger } from '@osutourney/observability';
import { StaffCapability } from '@osutourney/roster';
import { requireEntityId } from '../../entity-id.js';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import type { AuthRequest } from '../identity/identity.module.js';

const competitionLog = createLogger('api:competition', loadEnv().LOG_LEVEL);

/** Staff actions that close or draw a stage of a division: qualifiers and groups. */
@Controller('dashboard/competition')
export class CompetitionStageController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
  ) {}
  private read() { return createCompetitionStore(this.dbRead); }
  private write() { return createCompetitionStore(this.dbWrite); }
  private rounds() { return new DrizzleRoundRepository(this.dbRead, this.dbWrite); }
  private audit() { return createAuditWriter(this.dbWrite); }
  /** A stage change refreshes statuses and brackets, never failing the request. */
  private async refreshCompetition(editionId: number) {
    try {
      await refreshEditionCompetition(this.read(), this.write(), this.audit(), editionId);
    } catch (error) {
      competitionLog.warn('competition.refresh_failed', { editionId, error: String(error) });
    }
  }

  /** Closes (or reopens) a qualifier round: seeds are final with the teams that played. */
  @Post('rounds/:id/finalize-qualifier')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async finalizeQualifier(@Param('id') id: string, @Body() body: unknown) {
    const { closed } = finalizeQualifierRoundSchema.parse(body ?? {});
    const roundId = requireEntityId(id);
    const { edition_id } = await finalizeQualifierRound(this.read(), this.write(), this.audit(), roundId, { closed });
    await this.refreshCompetition(edition_id);
    return getRound(this.rounds(), roundId);
  }

  /** Tables of a group stage round, its draw and who would qualify right now. */
  @Get('rounds/:id/groups')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  groupStage(@Param('id') id: string) {
    return getGroupStage(this.read(), requireEntityId(id));
  }

  /** Draws the groups again or saves the ones staff made by hand. */
  @Post('rounds/:id/groups/draw')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async drawGroupStage(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const roundId = requireEntityId(id);
    await setGroupDraw(this.write(), this.audit(), roundId, groupDrawSchema.parse(body ?? {}), request.userId);
    // Read back from the primary: a replica may not have the groups yet.
    return getGroupStage(this.write(), roundId);
  }

  /** Closes (or reopens) the group stage: the qualified teams seed the bracket. */
  @Post('rounds/:id/groups/finalize')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async finalizeGroups(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const roundId = requireEntityId(id);
    const { edition_id } = await finalizeGroupStage(
      this.write(), this.audit(), roundId, finalizeGroupStageSchema.parse(body ?? {}), request.userId,
    );
    await this.refreshCompetition(edition_id);
    return getGroupStage(this.write(), roundId);
  }
}
