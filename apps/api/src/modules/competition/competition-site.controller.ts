import { Controller, Get, Inject, NotFoundException, Param, Query } from '@nestjs/common';
import type { Database } from '@osutourney/database';
import {
  DrizzleBracketRepository,
  DrizzleCompetitionRepository,
  DrizzleRoundRepository,
  getBracket,
  getLobby,
  getMatch,
  listBracketsByDivision,
  listLobbies,
  listMatches,
  listMatchScores,
  listRoundsByEdition,
  listRoundsByIds,
  listTeamScores,
} from '@osutourney/competition';
import { RosterService } from '@osutourney/roster';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { inActiveRounds, publicMatches, publicRounds } from './site-rounds.js';
import { buildSiteBracketsBundle } from './build-site-brackets-bundle.js';
import { requireEntityId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';

/** Who stopped the autoreferee and its bookkeeping are for staff. */
function withoutRefereeNotes<T extends object>(lobby: T): T {
  const { settings } = lobby as { settings?: unknown };
  if (!settings || typeof settings !== 'object') return lobby;
  const { autoref_panic: _panic, autoref_counted_games: _counted, ...rest } = settings as Record<string, unknown>;
  return { ...lobby, settings: rest };
}

@Controller('site/competition')
export class CompetitionSiteController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
    private readonly roster: RosterService,
  ) {}
  private rounds() { return new DrizzleRoundRepository(this.dbRead, this.dbWrite); }
  private brackets() { return new DrizzleBracketRepository(this.dbRead, this.dbWrite); }
  private competition() { return new DrizzleCompetitionRepository(this.dbRead, this.dbWrite); }

  /** The rounds of some rows, to know which of them are turned off. */
  private async roundsOf(rows: readonly object[]) {
    const ids = [...new Set(rows.flatMap((row) => {
      const { round_id } = row as { round_id?: unknown };
      return round_id == null ? [] : [Number(round_id)];
    }))];
    return listRoundsByIds(this.dbRead, ids);
  }
  private async publicMatch(id: number) {
    const row = await getMatch(this.competition(), id);
    if (!row || !publicMatches([row], await this.roundsOf([row])).length) {
      throw new NotFoundException('Match not found');
    }
    return row;
  }

  @Get('editions/:editionId/brackets-bundle')
  bracketsBundle(@Param('editionId') id: string) {
    return buildSiteBracketsBundle(
      { dbRead: this.dbRead, dbWrite: this.dbWrite, roster: this.roster },
      requireEntityId(id),
    );
  }

  @Get('editions/:editionId/rounds')
  async roundsByEdition(@Param('editionId') id: string, @Query() query: Record<string, string>) {
    const rows = publicRounds(await listRoundsByEdition(this.rounds(), requireEntityId(id)));
    return respondList(rows as Array<Record<string, unknown>>, query, { keys: ['name', 'status'] });
  }
  @Get('divisions/:divisionId/brackets')
  bracketsByDivision(@Param('divisionId') id: string) {
    return listBracketsByDivision(this.brackets(), requireEntityId(id));
  }
  @Get('brackets/:id')
  bracket(@Param('id') id: string) { return getBracket(this.brackets(), requireEntityId(id)); }
  @Get('brackets/:id/nodes')
  async bracketNodes(@Param('id') id: string) {
    const nodes = await this.brackets().listNodesByBracket(requireEntityId(id));
    return inActiveRounds(nodes, await this.roundsOf(nodes));
  }
  @Get('editions/:editionId/lobbies')
  async lobbies(@Param('editionId') id: string, @Query() query: Record<string, string>) {
    const editionId = requireEntityId(id);
    const [lobbies, rounds] = await Promise.all([
      listLobbies(this.competition(), editionId), listRoundsByEdition(this.rounds(), editionId),
    ]);
    const rows = inActiveRounds(lobbies, rounds).map(withoutRefereeNotes);
    return respondList(rows as Array<Record<string, unknown>>, query, {
      keys: ['name', 'status'],
      filter: (row, record) => {
        if (record.round && String(row.round_id ?? row.roundId ?? '') !== record.round) return false;
        if (record.status && String(row.status ?? '') !== record.status) return false;
        return true;
      },
    });
  }
  @Get('editions/:editionId/matches')
  async matches(@Param('editionId') id: string, @Query() query: Record<string, string>) {
    const editionId = requireEntityId(id);
    const [rows, rounds] = await Promise.all([
      listMatches(this.competition(), editionId), listRoundsByEdition(this.rounds(), editionId),
    ]);
    const visible = publicMatches(rows, rounds);
    const teams = query.page ? await this.roster.listTeamsByEdition(editionId) : [];
    const teamName = new Map(teams.map((team) => [String(team.id), String(team.name ?? '')]));
    const enriched: Array<Record<string, unknown>> = (visible as Array<Record<string, unknown>>).map((row) => ({
      ...row,
      home_team_name: teamName.get(String(row.home_team_id ?? row.homeTeamId ?? '')) ?? null,
      away_team_name: teamName.get(String(row.away_team_id ?? row.awayTeamId ?? '')) ?? null,
    }));
    return respondList(enriched, query, {
      keys: ['name', 'status', 'home_team_name', 'away_team_name'],
      filter: (row, record) => {
        if (!record.team) return true;
        const home = String(row.home_team_id ?? row.homeTeamId ?? '');
        const away = String(row.away_team_id ?? row.awayTeamId ?? '');
        return home === record.team || away === record.team;
      },
    });
  }
  @Get('lobbies/:id')
  async lobby(@Param('id') id: string) {
    const row = await getLobby(this.competition(), requireEntityId(id));
    if (row && !inActiveRounds([row], await this.roundsOf([row])).length) throw new NotFoundException('Lobby not found');
    return row && withoutRefereeNotes(row);
  }
  @Get('matches/:id')
  match(@Param('id') id: string) { return this.publicMatch(requireEntityId(id)); }
  @Get('matches/:id/team-scores')
  async matchTeamScores(@Param('id') id: string) {
    await this.publicMatch(requireEntityId(id));
    return listTeamScores(this.competition(), requireEntityId(id));
  }
  @Get('matches/:id/match-scores')
  async matchScores(@Param('id') id: string) {
    await this.publicMatch(requireEntityId(id));
    return listMatchScores(this.competition(), requireEntityId(id));
  }
}
