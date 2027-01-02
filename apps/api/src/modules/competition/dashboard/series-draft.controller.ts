import { CompetitionStores } from '../competition-stores.js';
import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import {
  draftMapActionSchema,
  draftEditSchema,
  draftRollSchema,
  confirmSeriesMapSchema,
  draftRollChoiceSchema,
  seriesTiebreakerSchema,
  startSeriesDraftSchema,
} from '@osutourney/contracts/competition';
import {
  applySeriesDraftAction,
  chooseSeriesDraft,
  confirmSeriesMapWinner,
  editSeriesDraft,
  finalizeSeries,
  getSeriesDraft,
  importSeriesScores,
  rollSeriesDraft,
  setSeriesTiebreaker,
  startSeriesDraft,
  undoSeriesDraft,
} from '@osutourney/competition';
import { StaffCapability } from '@osutourney/roster';
import { RequireStaffCapability } from '../../roster/require-staff-capability.decorator.js';
import { requireEntityId } from '../../../entity-id.js';
import { CompetitionContext } from './competition-context.js';

/** The series draft of a bracket node. */
@Controller('dashboard/competition')
export class SeriesDraftController {
  constructor(
    private readonly stores: CompetitionStores,
    private readonly context: CompetitionContext,
  ) {}

  /** Async series: one shared draft per node, played in both lobbies (each with its own schedule). */
  @Get('bracket-nodes/:id/series-draft')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  getSeriesDraft(@Param('id') id: string) {
    return getSeriesDraft(this.context.brackets(), requireEntityId(id));
  }

  @Post('bracket-nodes/:id/series-draft/start')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async startSeriesDraft(@Param('id') id: string, @Body() body: unknown) {
    const parsed = startSeriesDraftSchema.parse(body ?? {});
    const locks = parsed.locks ?? await this.stores.draftLocks(parsed.mappool_id);
    return startSeriesDraft(this.seriesDeps(), requireEntityId(id), { ...parsed, locks });
  }

  @Post('bracket-nodes/:id/series-draft/roll')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  rollSeriesDraft(@Param('id') id: string, @Body() body: unknown) {
    return rollSeriesDraft(this.seriesDeps(), requireEntityId(id), draftRollSchema.parse(body));
  }

  @Post('bracket-nodes/:id/series-draft/choice')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  chooseSeriesDraft(@Param('id') id: string, @Body() body: unknown) {
    return chooseSeriesDraft(this.seriesDeps(), requireEntityId(id), draftRollChoiceSchema.parse(body).choice);
  }

  @Post('bracket-nodes/:id/series-draft/protect')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  protectSeriesMap(@Param('id') id: string, @Body() body: unknown) {
    return this.seriesAction(id, 'protect', body);
  }

  @Post('bracket-nodes/:id/series-draft/ban')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  banSeriesMap(@Param('id') id: string, @Body() body: unknown) {
    return this.seriesAction(id, 'ban', body);
  }

  @Post('bracket-nodes/:id/series-draft/pick')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  pickSeriesMap(@Param('id') id: string, @Body() body: unknown) {
    return this.seriesAction(id, 'pick', body);
  }

  @Post('bracket-nodes/:id/series-draft/edit')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  editSeriesDraft(@Param('id') id: string, @Body() body: unknown) {
    const { beatmap_id, ...parsed } = draftEditSchema.parse(body);
    return editSeriesDraft(this.seriesDeps(), requireEntityId(id), {
      ...parsed, beatmap_id: beatmap_id === undefined ? undefined : requireEntityId(beatmap_id),
    });
  }

  @Post('bracket-nodes/:id/series-draft/tiebreaker')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  setSeriesTiebreaker(@Param('id') id: string, @Body() body: unknown) {
    const parsed = seriesTiebreakerSchema.parse(body);
    return setSeriesTiebreaker(this.seriesDeps(), requireEntityId(id), requireEntityId(parsed.beatmap_id));
  }

  @Post('bracket-nodes/:id/series-draft/undo')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  undoSeriesDraft(@Param('id') id: string) {
    return undoSeriesDraft(this.seriesDeps(), requireEntityId(id));
  }

  /** Reads the scores of both lobbies and suggests the winner of each map. */
  @Post('bracket-nodes/:id/series-draft/import-scores')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  importSeriesScores(@Param('id') id: string) {
    return importSeriesScores({ ...this.seriesDeps(), competition: this.context.competition() }, requireEntityId(id));
  }

  @Post('bracket-nodes/:id/series-draft/confirm')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  confirmSeriesMap(@Param('id') id: string, @Body() body: unknown) {
    const parsed = confirmSeriesMapSchema.parse(body);
    return confirmSeriesMapWinner(this.seriesDeps(), requireEntityId(id), parsed);
  }

  @Post('bracket-nodes/:id/series-draft/finalize')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  finalizeSeries(@Param('id') id: string) {
    return finalizeSeries({ ...this.seriesDeps(), competition: this.context.competition() }, requireEntityId(id));
  }

  private seriesDeps() { return { brackets: this.context.brackets(), audit: this.context.audit() }; }

  private seriesAction(id: string, type: 'protect' | 'ban' | 'pick', body: unknown) {
    const parsed = draftMapActionSchema.parse(body);
    return applySeriesDraftAction(this.seriesDeps(), requireEntityId(id), {
      type, side: parsed.side, beatmap_id: requireEntityId(parsed.beatmap_id), slot: parsed.slot,
    });
  }
}
