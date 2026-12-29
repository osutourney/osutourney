import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import type { Database } from '@osutourney/database';
import { RosterService, listEditionTeamNames, listSitePlayers, listSiteStaff } from '@osutourney/roster';
import { DB_READ } from '../data.module.js';
import { requireEntityId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';

/** Rows read by anyone: without what only staff write or need about a player or team. */
function publicRow<Row extends object>(row: Row) {
  const {
    division_assigned_by, division_assigned_at, division_assignment_reason, division_assignment_source,
    profile, timezone, ...rest
  } = row as Row & Record<string, unknown>;
  return rest;
}

@Controller('site')
export class SiteRosterController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    private readonly roster: RosterService,
  ) {}

  @Get('editions/:editionId/teams')
  async listTeams(@Param('editionId') editionId: string, @Query() query: Record<string, string>) {
    const rows = await this.roster.listTeamsByEdition(requireEntityId(editionId, 'Edition'));
    const ids = (query.ids ?? '').split(',').map((id) => id.trim()).filter(Boolean);
    const visible = rows.map(publicRow);
    const scoped = ids.length ? visible.filter((row) => ids.includes(String(row.id))) : visible;
    if (ids.length && !query.page) return scoped;
    return respondList(scoped, query, { keys: ['name', 'status', 'captainUsername'] });
  }

  @Get('editions/:editionId/players')
  async listPlayers(
    @Param('editionId') editionId: string,
    @Query('withoutTeam') withoutTeam?: string,
    @Query() query: Record<string, string> = {},
  ) {
    const id = requireEntityId(editionId, 'Edition');
    const rows = await listSitePlayers(this.dbRead, id);
    if (withoutTeam === 'true' || withoutTeam === '1') {
      return respondList(rows.filter((row) => row.team_id == null), query, { keys: ['username', 'status'] });
    }
    const teamIds = (query.team_ids ?? '')
      .split(',')
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value > 0);
    const scoped = teamIds.length
      ? rows.filter((row) => row.team_id != null && teamIds.includes(Number(row.team_id)))
      : rows;
    if (teamIds.length && !query.page) return scoped;
    const teamRows = await listEditionTeamNames(this.dbRead, id);
    const names = new Map(teamRows.map((team) => [team.id, team.name]));
    const enriched = scoped.map((row) => ({
      ...row,
      team_name: row.team_id == null ? null : names.get(Number(row.team_id)) ?? null,
    }));
    return respondList(enriched, query, { keys: ['username', 'team_name', 'status'] });
  }

  @Get('editions/:editionId/staff')
  async listStaff(@Param('editionId') editionId: string, @Query() query: Record<string, string>) {
    const rows = await listSiteStaff(this.dbRead, requireEntityId(editionId, 'Edition'));
    return respondList(rows, query, { keys: ['username'] });
  }

  @Get('teams/:id')
  async getTeam(@Param('id') id: string) {
    const team = await this.roster.getTeam(requireEntityId(id, 'Team'));
    return team && publicRow(team);
  }

  @Get('players/:id')
  async getPlayer(@Param('id') id: string) {
    const player = await this.roster.getPlayer(requireEntityId(id, 'Player'));
    return player && publicRow(player);
  }
}