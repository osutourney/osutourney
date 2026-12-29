import { DomainError } from '@osutourney/domain-kit';
import {
  beatmaps,
  divisions,
  mappools,
  phases,
  teams,
  teamWorkspaces,
  players,
  rounds,
  users,
  type DbPair,
} from '@osutourney/database';
import { isRoundActive } from '@osutourney/contracts/competition';
import { and, asc, eq, inArray, or } from 'drizzle-orm';
import { asArray, asObject } from './team-sheet-fields.js';
import { NOTHING_HIDDEN, type HiddenFromTeams } from './sheet-visibility.js';

/** Teams, workspaces and pools as the viewer may see them. */
export class ProductLookups {
  constructor(
    private readonly db: DbPair,
  ) {}

  /** What the team's edition keeps right now; nothing for an independent team. */
  async hiddenFrom(edition_id: number | null): Promise<HiddenFromTeams> {
    if (edition_id == null) return NOTHING_HIDDEN;
    const [roundRows, poolRows] = await Promise.all([
      this.db.dbRead.select({ id: rounds.id, settings: rounds.settings }).from(rounds)
        .leftJoin(divisions, eq(rounds.division_id, divisions.id))
        .leftJoin(phases, eq(rounds.phase_id, phases.id))
        .where(or(eq(divisions.edition_id, edition_id), eq(phases.edition_id, edition_id))),
      this.db.dbRead.select({ mappool_id: mappools.id, beatmap_id: beatmaps.id }).from(mappools)
        .leftJoin(beatmaps, eq(beatmaps.mappool_id, mappools.id))
        .where(and(eq(mappools.edition_id, edition_id), eq(mappools.published, false))),
    ]);
    return {
      rounds: new Set(roundRows.filter((row) => !isRoundActive(row.settings)).map((row) => row.id)),
      mappools: new Set(poolRows.map((row) => row.mappool_id)),
      beatmaps: new Set(poolRows.flatMap((row) => row.beatmap_id == null ? [] : [row.beatmap_id])),
    };
  }

  async hiddenFromTeam(team_id: number) {
    return this.hiddenFrom((await this.team(team_id)).edition_id);
  }

  /** Published mappools of an edition, to pick or match maps from. */
  publishedMappools(edition_id: number) {
    return this.db.dbRead.select({ id: mappools.id }).from(mappools)
      .where(and(eq(mappools.edition_id, edition_id), eq(mappools.published, true)));
  }

  /** Maps added to the team's rounds from published mappools of its edition; none for an independent team. */
  async editionRoundBeatmaps(team_id: number, settings: unknown) {
    const ids = Object.values(asObject(asObject(settings).roundBeatmaps)).flatMap(asArray)
      .map(Number).filter((value) => Number.isInteger(value) && value > 0);
    if (!ids.length) return [];
    const team = await this.team(team_id);
    if (team.edition_id == null) return [];
    return this.db.dbRead.select().from(beatmaps)
      .where(and(
        inArray(beatmaps.id, [...new Set(ids)]),
        inArray(beatmaps.mappool_id, this.publishedMappools(team.edition_id)),
      ))
      .orderBy(asc(beatmaps.index));
  }

  async resolveRoundMappool(round_id: number) {
    const [round] = await this.db.dbRead.select().from(rounds).where(eq(rounds.id, round_id)).limit(1);
    if (!round) throw DomainError.notFound('Round not found');
    const settings = asObject(round.settings);
    const rawPoolId = settings.mappool_id ?? settings.mappoolId;
    const mappoolId = typeof rawPoolId === 'number' ? rawPoolId : Number(rawPoolId);
    if (Number.isFinite(mappoolId) && mappoolId > 0) {
      const [byId] = await this.db.dbRead.select().from(mappools).where(eq(mappools.id, mappoolId)).limit(1);
      if (byId) return byId;
    }
    const [byRound] = await this.db.dbRead.select().from(mappools)
      .where(eq(mappools.round_id, round_id)).limit(1);
    return byRound;
  }

  /** Workspace members plus the edition roster, once each; only the latter have a `player_id`. */
  async teamMembers(team_id: number) {
    const [workspace] = await this.db.dbRead.select({ settings: teamWorkspaces.settings }).from(teamWorkspaces)
      .where(eq(teamWorkspaces.team_id, team_id)).limit(1);
    const settings = asObject(workspace?.settings);
    const roster = await this.db.dbRead.select({ player_id: players.id, user_id: players.user_id })
      .from(players).where(eq(players.team_id, team_id));
    const playerByUser = new Map(roster.map((row) => [row.user_id, row.player_id]));
    const ids = [...new Set([
      ...asArray(settings.members ?? settings.member_user_ids).map(Number),
      ...playerByUser.keys(),
    ])].filter((value): value is number => Number.isInteger(value) && Number(value) > 0);
    if (!ids.length) return [];
    const rows = await this.db.dbRead.select({ id: users.id, name: users.username, avatar: users.avatarUrl })
      .from(users).where(inArray(users.id, ids)).orderBy(asc(users.username));
    return rows.map((row) => ({
      user_id: row.id,
      player_id: playerByUser.get(row.id) ?? null,
      name: row.name,
      avatar: row.avatar,
    }));
  }

  async workspace(id: number) {
    const [workspace] = await this.db.dbRead.select().from(teamWorkspaces).where(eq(teamWorkspaces.id, id)).limit(1);
    if (!workspace) throw DomainError.notFound('Workspace not found');
    return workspace;
  }

  async team(id: number) {
    const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!team) throw DomainError.notFound('Team not found');
    return team;
  }
}
