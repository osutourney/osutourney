import type { ProductSources } from '../sources.js';
import type { ProductStore } from '../stores.js';
import { DomainError } from '@osutourney/domain-kit';
import { isRoundActive } from '@osutourney/contracts/competition';
import { asArray, asObject } from '../domain/sheets/team-sheet-fields.js';
import { NOTHING_HIDDEN, type HiddenFromTeams } from '../domain/sheets/sheet-visibility.js';

/** Teams, workspaces and pools as the viewer may see them. */
export class ProductLookups {
  constructor(
    private readonly store: ProductStore,
    readonly sources: ProductSources,
  ) {}

  /** What the team's edition keeps right now; nothing for an independent team. */
  async hiddenFrom(edition_id: number | null): Promise<HiddenFromTeams> {
    if (edition_id == null) return NOTHING_HIDDEN;
    const db = this.store.replica;
    const [roundRows, pools] = await Promise.all([
      this.sources.editionRounds(db, edition_id), this.sources.editionPools(db, edition_id),
    ]);
    const hidden = pools.filter((pool) => !pool.published);
    const poolRows = (await Promise.all(hidden.map(async (pool) => {
      const maps = await this.sources.poolBeatmaps(db, pool.id);
      return maps.length ? maps.map((map) => ({ mappool_id: pool.id, beatmap_id: map.id as number | null }))
        : [{ mappool_id: pool.id, beatmap_id: null as number | null }];
    }))).flat();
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
  async publishedMappools(edition_id: number) {
    const pools = await this.sources.editionPools(this.store.replica, edition_id);
    return pools.filter((pool) => pool.published);
  }

  /** The maps with these ids that sit in a published pool of the edition, in pool order. */
  async publishedBeatmaps(edition_id: number, ids: number[]) {
    const [pools, maps] = await Promise.all([
      this.publishedMappools(edition_id), this.sources.beatmaps(this.store.replica, ids),
    ]);
    return maps.filter((map) => pools.some((pool) => pool.id === map.mappool_id))
      .sort((a, b) => a.index - b.index);
  }

  /** Maps added to the team's rounds from published mappools of its edition; none for an independent team. */
  async editionRoundBeatmaps(team_id: number, settings: unknown) {
    const ids = Object.values(asObject(asObject(settings).roundBeatmaps)).flatMap(asArray)
      .map(Number).filter((value) => Number.isInteger(value) && value > 0);
    if (!ids.length) return [];
    const team = await this.team(team_id);
    if (team.edition_id == null) return [];
    return this.publishedBeatmaps(team.edition_id, [...new Set(ids)]);
  }

  async resolveRoundMappool(round_id: number) {
    const round = await this.sources.round(this.store.replica, round_id);
    if (!round) throw DomainError.notFound('Round not found');
    const settings = asObject(round.settings);
    const rawPoolId = settings.mappool_id ?? settings.mappoolId;
    const mappoolId = typeof rawPoolId === 'number' ? rawPoolId : Number(rawPoolId);
    if (Number.isFinite(mappoolId) && mappoolId > 0) {
      const byId = await this.sources.mappool(this.store.replica, mappoolId);
      if (byId) return byId;
    }
    const [byRound] = await this.sources.roundPools(this.store.replica, [round_id]);
    return byRound;
  }

  /** Workspace members plus the edition roster, once each; only the latter have a `player_id`. */
  async teamMembers(team_id: number) {
    const workspace = await this.store.workspaces.settingsOfTeam(team_id);
    const settings = asObject(workspace?.settings);
    const roster = await this.sources.teamPlayers(this.store.replica, team_id);
    const playerByUser = new Map(roster.map((row) => [row.user_id, row.id]));
    const team = await this.sources.team(this.store.replica, team_id);
    const editors = asArray(team?.editorPlayerIds).map(Number);
    const ids = [...new Set([
      ...asArray(settings.members ?? settings.member_user_ids).map(Number),
      ...playerByUser.keys(),
    ])].filter((value): value is number => Number.isInteger(value) && Number(value) > 0);
    if (!ids.length) return [];
    const rows = await this.sources.users(this.store.replica, ids);
    return rows.map((row) => ({
      user_id: row.id,
      player_id: playerByUser.get(row.id) ?? null,
      is_editor: editors.includes(playerByUser.get(row.id) ?? 0),
      name: row.username,
      avatar: row.avatarUrl,
    }));
  }

  async workspace(id: number) {
    const workspace = await this.store.workspaces.workspace(id);
    if (!workspace) throw DomainError.notFound('Workspace not found');
    return workspace;
  }

  async team(id: number) {
    const team = await this.sources.team(this.store.replica, id);
    if (!team) throw DomainError.notFound('Team not found');
    return team;
  }
}
