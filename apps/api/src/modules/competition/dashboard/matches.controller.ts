import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  patchPlayerScoreOverrideSchema,
  scheduleLobbySchema,
  setMatchTeamsSchema,
  updateMatchSchema,
  upsertMatchScoreSchema,
  upsertPlayerScoreSchema,
  upsertTeamScoreSchema,
} from '@osutourney/contracts/competition';
import { matchLinksSchema, patchMatchMetaSchema } from '@osutourney/contracts/match-meta';
import {
  patchMatchMeta,
  getMatch,
  listLobbies,
  listMatches,
  listMatchScores,
  listTeamScores,
  patchPlayerScoreOverride,
  scheduleMatch,
  setMatchTeams,
  updateMatch,
  upsertMatchScore,
  upsertPlayerScore,
  upsertTeamScore,
} from '@osutourney/competition';
import { RosterService, StaffCapability } from '@osutourney/roster';
import { matchesStaffedBy } from '../match-lobbies.js';
import { RequireStaffCapability } from '../../roster/require-staff-capability.decorator.js';
import { requireEntityId } from '../../../entity-id.js';
import { respondList } from '../../../list-page.js';
import { CompetitionContext } from './competition-context.js';

/** A match this long after its hour has left the day's agenda. */
const AGENDA_GRACE_MS = 6 * 60 * 60 * 1000;

/** Unscheduled matches are never past: they still need a time. */
const isPast = (scheduledAt: unknown) =>
  scheduledAt != null && new Date(scheduledAt as string | Date).getTime() < Date.now() - AGENDA_GRACE_MS;

/** Matches and their scores. */
@Controller('dashboard/competition')
export class MatchesController {
  constructor(
    private readonly roster: RosterService,
    private readonly context: CompetitionContext,
  ) {}

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('matches')
  async listMatches(@Query('editionId') editionId: string, @Query() query: Record<string, string>) {
    const id = requireEntityId(editionId);
    const all = (await listMatches(this.context.competition(), id)) as Array<Record<string, unknown>>;
    const rows = query.staff
      ? matchesStaffedBy(all, (await listLobbies(this.context.competition(), id)) as Array<Record<string, unknown>>, query.staff)
      : all;
    const teams = query.page ? await this.roster.listTeamsByEdition(id) : [];
    const teamName = new Map(teams.map((team) => [String(team.id), String(team.name ?? '')]));
    const enriched: Array<Record<string, unknown>> = rows.map((row) => ({
      ...row,
      home_team_name: teamName.get(String(row.home_team_id ?? row.homeTeamId ?? '')) ?? null,
      away_team_name: teamName.get(String(row.away_team_id ?? row.awayTeamId ?? '')) ?? null,
    }));
    return respondList(enriched, query, {
      keys: ['name', 'status', 'home_team_name', 'away_team_name'],
      filter: (row, record) => {
        if (record.division === '__none__' && (row.division_id ?? row.divisionId) != null) return false;
        if (record.division && record.division !== '__none__' && String(row.division_id ?? row.divisionId ?? '') !== record.division) return false;
        if (record.round && String(row.round_id ?? row.roundId ?? '') !== record.round) return false;
        if (record.status && String(row.status ?? '') !== record.status) return false;
        if (record.upcoming === '1' && isPast(row.scheduledAt ?? row.scheduled_at)) return false;
        if (record.excludeRounds) {
          const excluded = new Set(record.excludeRounds.split(',').filter(Boolean));
          if (excluded.has(String(row.round_id ?? row.roundId ?? ''))) return false;
        }
        return true;
      },
      facets: (all) => ({
        statuses: [...new Set(all.map((row) => String(row.status ?? '')).filter(Boolean))].sort(),
      }),
    });
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('matches/:id')
  getMatch(@Param('id') id: string) { return getMatch(this.context.competition(), requireEntityId(id)); }

  @Patch('matches/:id')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  updateMatch(@Param('id') id: string, @Body() body: unknown) {
    return updateMatch(this.context.competition(), this.context.audit(), requireEntityId(id), updateMatchSchema.parse(body));
  }

  @Put('matches/:id/teams')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  setTeams(@Param('id') id: string, @Body() body: unknown) {
    return setMatchTeams(
      this.context.competition(), this.context.brackets(), this.context.audit(), requireEntityId(id),
      setMatchTeamsSchema.parse(body),
      async (editionId) => (await this.roster.listTeamsByEdition(editionId)).map((team) => Number(team.id)),
    );
  }

  /** Stream and recording links, which the streamers keep up to date themselves. */
  @Put('matches/:id/links')
  @RequireStaffCapability(StaffCapability.JoinLobbyAsStreamer)
  setLinks(@Param('id') id: string, @Body() body: unknown) {
    return patchMatchMeta(this.context.competition(), this.context.audit(), requireEntityId(id), matchLinksSchema.parse(body));
  }

  @Patch('matches/:id/meta')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  patchMatchMeta(@Param('id') id: string, @Body() body: unknown) {
    return patchMatchMeta(this.context.competition(), this.context.audit(), requireEntityId(id), patchMatchMetaSchema.parse(body));
  }

  @Post('matches/:id/schedule')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  scheduleMatch(@Param('id') id: string, @Body() body: unknown) {
    return scheduleMatch(this.context.competition(), this.context.audit(), requireEntityId(id), scheduleLobbySchema.parse(body).scheduledAt);
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('matches/:id/team-scores')
  teamScores(@Param('id') id: string) { return listTeamScores(this.context.competition(), requireEntityId(id)); }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('matches/:id/match-scores')
  matchScores(@Param('id') id: string) { return listMatchScores(this.context.competition(), requireEntityId(id)); }

  @Post('team-scores')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  teamScore(@Body() body: unknown) {
    return upsertTeamScore(this.context.competition(), this.context.audit(), upsertTeamScoreSchema.parse(body));
  }

  @Post('match-scores')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  matchScore(@Body() body: unknown) {
    return upsertMatchScore(this.context.competition(), this.context.audit(), upsertMatchScoreSchema.parse(body));
  }

  @Post('player-scores')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  playerScore(@Body() body: unknown) {
    return upsertPlayerScore(this.context.competition(), this.context.audit(), upsertPlayerScoreSchema.parse(body));
  }

  /**
   * Staff override — sets `statistics.staffOverride: true`; never re-multiplied on import.
   * Body: `{ score, accuracy?, combo?, statistics? }` keyed by match_score_id + player_id.
   */
  @Patch('player-scores/:matchScoreId/:playerId')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  patchPlayerScore(
    @Param('matchScoreId') matchScoreId: string,
    @Param('playerId') playerId: string,
    @Body() body: unknown,
  ) {
    const input = patchPlayerScoreOverrideSchema.parse(body);
    return patchPlayerScoreOverride(
      this.context.competition(),
      this.context.audit(),
      requireEntityId(matchScoreId),
      requireEntityId(playerId),
      input,
    );
  }
}
