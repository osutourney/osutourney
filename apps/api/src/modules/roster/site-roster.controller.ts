import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import type { Database } from '@osutourney/database';
import { RosterService, listSitePlayers, listSiteStaff } from '@osutourney/roster';
import { DB_READ } from '../data.module.js';
import { requireEntityId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';
import { teams } from '@osutourney/database';
import { inArray } from 'drizzle-orm';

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
    const scoped = ids.length ? rows.filter((row) => ids.includes(String(row.id))) : rows;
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
    if (withoutTeam === 'true' || withoutTeam === '1') {
      const rows = await this.roster.listPlayers(id, true);
      return respondList(rows, query, { keys: ['username', 'status'] });
    }
    const rows = await listSitePlayers(this.dbRead, id);
    const teamIds = (query.team_ids ?? '')
      .split(',')
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value > 0);
    const scoped = teamIds.length
      ? rows.filter((row) => row.team_id != null && teamIds.includes(Number(row.team_id)))
      : rows;
    if (teamIds.length && !query.page) return scoped;
    const teamRows = await this.dbRead
      .select({ id: teams.id, name: teams.name })
      .from(teams)
      .where(inArray(teams.edition_id, [id]));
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
  getTeam(@Param('id') id: string) {
    return this.roster.getTeam(requireEntityId(id, 'Team'));
  }

  @Get('players/:id')
  getPlayer(@Param('id') id: string) {
    return this.roster.getPlayer(requireEntityId(id, 'Player'));
  }
}