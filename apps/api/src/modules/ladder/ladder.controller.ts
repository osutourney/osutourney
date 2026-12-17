import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { upsertPlacementSchema } from '@osutourney/contracts';
import { LadderService } from '@osutourney/ladder';
import { StaffCapability } from '@osutourney/roster';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { requireEntityId } from '../../entity-id.js';

@Controller('dashboard')
export class LadderController {
  constructor(private readonly ladder: LadderService) {}

  @Post('editions/:edition_id/placements')
  @RequireStaffCapability(StaffCapability.ManageAll)
  upsertPlacement(@Param('edition_id') edition_id: string, @Body() body: unknown) {
    return this.ladder.upsertPlacement(upsertPlacementSchema.parse({ ...asBody(body), edition_id }));
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:id/standings')
  listStandings(@Param('id') edition_id: string, @Query('division_id') division_id: string) {
    return this.ladder.listStandings(requireEntityId(edition_id), requireEntityId(division_id));
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:id/ladder/board')
  ladderBoard(@Param('id') edition_id: string) {
    return this.ladder.listLadderBoard(requireEntityId(edition_id));
  }

  /**
   * V1 has no cross-division movement, playoff materialisation, or tryout flow.
   * Ladder endpoints are read-only except for manual standings placement.
   */
}

@Controller('site')
export class SiteLadderController {
  constructor(private readonly ladder: LadderService) {}

  @Get('editions/:editionId/ladder-board')
  ladderBoard(@Param('editionId') edition_id: string) {
    return this.ladder.listLadderBoard(requireEntityId(edition_id));
  }
}

function asBody(body: unknown): Record<string, unknown> {
  return body !== null && typeof body === 'object' ? body as Record<string, unknown> : {};
}
