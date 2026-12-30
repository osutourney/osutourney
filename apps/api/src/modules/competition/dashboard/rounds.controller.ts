import { CompetitionStores } from '../competition-stores.js';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  BadRequestException,
} from '@nestjs/common';
import { createRoundSchema, updateRoundSchema } from '@osutourney/contracts/competition';
import {
  createRound,
  deleteRound,
  ensureEditionRounds,
  refreshEditionCompetition,
  getRound,
  listRoundsByDivision,
  listRoundsByEdition,
  updateRound,
} from '@osutourney/competition';
import { StaffCapability } from '@osutourney/roster';
import { RequireStaffCapability } from '../../roster/require-staff-capability.decorator.js';
import { entityIdFromQuery, requireEntityId } from '../../../entity-id.js';
import { respondList } from '../../../list-page.js';
import { CompetitionContext } from './competition-context.js';

/** Rounds of an edition and what follows from changing them. */
@Controller('dashboard/competition')
export class RoundsController {
  constructor(
    private readonly stores: CompetitionStores,
    private readonly context: CompetitionContext,
  ) {}

  @Post('rounds')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async createRound(@Body() body: unknown) {
    const created = await createRound(this.context.rounds(), this.context.audit(), createRoundSchema.parse(body)) as { id?: number } | undefined;
    if (created?.id != null) await this.context.observer().stagesChanged(await this.context.findEditionIdForRound(created.id));
    return created;
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('rounds/:id')
  getRound(@Param('id') id: string) { return getRound(this.context.rounds(), requireEntityId(id)); }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('rounds')
  async listRounds(
    @Query('editionId') editionId?: string,
    @Query('divisionId') divisionId?: string,
    @Query() query: Record<string, string> = {},
  ) {
    const division = entityIdFromQuery(divisionId);
    const edition = entityIdFromQuery(editionId);
    if (!division && !edition) throw new BadRequestException('editionId or divisionId is required');
    const rows = division
      ? await listRoundsByDivision(this.context.rounds(), division)
      : await listRoundsByEdition(this.context.rounds(), edition!);
    const statusOf = (row: Record<string, unknown>) => {
      const settings = row.settings && typeof row.settings === 'object' ? row.settings as { status?: unknown } : {};
      return String(row.status ?? settings.status ?? '');
    };
    return respondList(rows as Array<Record<string, unknown>>, query, {
      keys: ['name', 'status'],
      filter: (row, record) => {
        if (record.status && statusOf(row) !== record.status) return false;
        const owner = row.division_id ?? row.divisionId;
        if (record.division && (owner == null ? '__none__' : String(owner)) !== record.division) return false;
        return true;
      },
      facets: (all) => ({ statuses: [...new Set(all.map(statusOf).filter(Boolean))].sort() }),
    });
  }

  @Patch('rounds/:id')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async updateRound(@Param('id') id: string, @Body() body: unknown) {
    const roundId = requireEntityId(id);
    const parsed = updateRoundSchema.parse(body);
    const updated = await updateRound(this.context.rounds(), this.context.audit(), roundId, parsed);
    // Dates, enabled flag or order changed: statuses and the bracket follow on their own.
    if (updated) await this.context.observer().stagesChanged(await this.context.findEditionIdForRound(roundId));
    return updated;
  }

  @Delete('rounds/:id')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async deleteRound(@Param('id') id: string) {
    const roundId = requireEntityId(id);
    const editionId = await this.context.findEditionIdForRound(roundId);
    const removed = await deleteRound(this.context.rounds(), this.context.audit(), roundId);
    await this.context.observer().stagesChanged(editionId);
    return removed;
  }

  /** Creates the rounds every division is missing (planner stages + bracket) and refreshes the brackets. */
  @Post('editions/:editionId/rounds/ensure')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async ensureRounds(@Param('editionId') editionId: string) {
    const resolved = requireEntityId(editionId);
    const result = await ensureEditionRounds(this.stores.read(), this.stores.write(), this.context.audit(), resolved);
    await this.context.observer().stagesChanged(resolved);
    return result;
  }

  /** Idempotent refresh of round statuses and brackets; the worker also runs it for active editions. */
  @Post('editions/:editionId/sync')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async syncEdition(@Param('editionId') editionId: string) {
    await refreshEditionCompetition(this.stores.read(), this.stores.write(), this.context.audit(), requireEntityId(editionId));
    return { ok: true };
  }
}
