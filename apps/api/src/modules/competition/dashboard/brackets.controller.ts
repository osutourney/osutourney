import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Query, BadRequestException } from '@nestjs/common';
import {
  advanceBracketNodeSchema,
  bracketNodeForfeitSchema,
  patchBracketNodeSchema,
  createBracketNodeSchema,
  createBracketSchema,
  ensureNodeLobbiesBodySchema,
  generateBracketBodySchema,
  updateBracketSchema,
} from '@osutourney/contracts/competition';
import { type Database } from '@osutourney/database';
import {
  advanceNodeWithResult,
  createBracket,
  createBracketNode,
  patchBracketNode,
  deleteBracket,
  ensureBracketNodeLobbies,
  generateEditionBracket,
  forfeitNodeWithResult,
  getBracket,
  listBracketsByDivision,
  updateBracket,
  createCompetitionStore,
} from '@osutourney/competition';
import { StaffCapability } from '@osutourney/roster';
import { DB_READ, DB_WRITE } from '../../data.module.js';
import { RequireStaffCapability } from '../../roster/require-staff-capability.decorator.js';
import { entityIdFromQuery, requireEntityId } from '../../../entity-id.js';
import { CompetitionContext } from './competition-context.js';

/** Brackets and their nodes. */
@Controller('dashboard/competition')
export class BracketsController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
    private readonly context: CompetitionContext,
  ) {}

  @Post('brackets')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  createBracket(@Body() body: unknown) { return createBracket(this.context.brackets(), this.context.audit(), createBracketSchema.parse(body)); }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('brackets/:id')
  getBracket(@Param('id') id: string) { return getBracket(this.context.brackets(), requireEntityId(id)); }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('brackets/:id/nodes')
  listBracketNodes(@Param('id') id: string) { return this.context.brackets().listNodesByBracket(requireEntityId(id)); }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('brackets')
  listBrackets(@Query('divisionId') divisionId?: string) {
    const division = entityIdFromQuery(divisionId);
    if (division) return listBracketsByDivision(this.context.brackets(), division);
    throw new BadRequestException('divisionId is required');
  }

  @Patch('brackets/:id')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  updateBracket(@Param('id') id: string, @Body() body: unknown) {
    return updateBracket(this.context.brackets(), this.context.audit(), requireEntityId(id), updateBracketSchema.parse(body));
  }

  @Delete('brackets/:id')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  deleteBracket(@Param('id') id: string) { return deleteBracket(this.context.brackets(), this.context.audit(), requireEntityId(id)); }

  @Post('brackets/:bracketId/nodes')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  createNode(@Param('bracketId') bracketId: string, @Body() body: object) {
    return createBracketNode(this.context.brackets(), this.context.audit(), createBracketNodeSchema.parse({ ...body, bracket_id: bracketId }));
  }

  @Patch('bracket-nodes/:id')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  patchNode(@Param('id') id: string, @Body() body: unknown) {
    return patchBracketNode(this.context.brackets(), this.context.audit(), requireEntityId(id), patchBracketNodeSchema.parse(body));
  }

  @Post('bracket-nodes/:id/advance')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  advanceNode(@Param('id') id: string, @Body() body: unknown) {
    return advanceNodeWithResult(
      this.context.competition(), this.context.brackets(), this.context.audit(), requireEntityId(id), advanceBracketNodeSchema.parse(body).winner_team_id,
    );
  }

  @Post('bracket-nodes/:id/forfeit')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  forfeitNode(@Param('id') id: string, @Body() body: unknown) {
    return forfeitNodeWithResult(
      this.context.competition(), this.context.brackets(), this.context.audit(), requireEntityId(id), bracketNodeForfeitSchema.parse(body).side,
    );
  }

  /** Recovery: rebuild the automatic lobbies of one node after a mode change. */
  @Post('bracket-nodes/:id/ensure-lobbies')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  ensureNodeLobbies(@Param('id') id: string, @Body() body: unknown) {
    const parsed = ensureNodeLobbiesBodySchema.parse(body ?? {});
    return ensureBracketNodeLobbies(createCompetitionStore(this.dbRead), createCompetitionStore(this.dbWrite), this.context.audit(), requireEntityId(id), { mode: parsed.mode });
  }

  @Post('editions/:editionId/bracket/generate')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  generateBracket(@Param('editionId') editionId: string, @Body() body: unknown) {
    const parsed = generateBracketBodySchema.parse(body ?? {});
    return generateEditionBracket(createCompetitionStore(this.dbWrite), this.context.audit(), requireEntityId(editionId), {
      roundId: parsed.round_id,
      mode: parsed.mode,
      force: parsed.force,
      createLobbies: parsed.create_lobbies,
      ...(parsed.division_id != null ? { divisionId: parsed.division_id, auto: true } : {}),
    });
  }
}
