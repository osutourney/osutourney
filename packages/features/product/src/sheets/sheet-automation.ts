import { teamWorkspaces, type DbPair } from '@osutourney/database';
import { osuMatchPayloadSchema } from '@osutourney/contracts/competition';
import { eq } from 'drizzle-orm';
import { asArray, asObject, sheetFieldList, upsertLineupEntry, type JsonObject } from '../team-sheet-fields.js';
import { generateLineupForBeatmap, lineupCandidates } from '../team-sheet-lineup.js';
import { sheetMappoolId } from '../sheet-visibility.js';
import type { TeamSheetEditing } from './sheet-editing.js';
import type { SheetStore } from './sheet-store.js';
import type { ProductLookups } from '../product-lookups.js';

/** Fills a sheet by itself: suggested lineups and imported scores. */
export class SheetAutomation {
  constructor(
    private readonly db: DbPair,
    private readonly editing: TeamSheetEditing,
    private readonly sheets: SheetStore,
    private readonly lookups: ProductLookups,
  ) {}

  /** Empty when none of the asked maps is on this sheet or the team has no roster. */
  async generateLineups(sheetId: number, input: { beatmap_id?: number; rosterCap?: number } = {}) {
    const sheet = await this.editing.getTeamSheet(sheetId);
    const content = asObject(sheet.content);
    const onSheet = await this.sheetBeatmaps(sheet);
    const selected = input.beatmap_id ? onSheet.filter((map) => map.id === input.beatmap_id) : onSheet;
    if (!selected.length) return [];

    const seats = await this.lookups.sources.teamPlayers(this.db.dbRead, sheet.team_id);
    const people = new Map((await this.lookups.sources.users(this.db.dbRead, seats.map((seat) => seat.user_id)))
      .map((user) => [user.id, user]));
    const roster = seats.flatMap((seat) => {
      const user = people.get(seat.user_id);
      return user ? [{ player_id: seat.id, user_id: seat.user_id, name: user.username }] : [];
    });
    if (!roster.length) return [];

    const team = await this.lookups.sources.team(this.db.dbRead, sheet.team_id);
    const edition = team?.edition_id == null
      ? undefined : await this.lookups.sources.edition(this.db.dbRead, team.edition_id);
    const rosterCap = input.rosterCap ?? edition?.teamSize ?? 4;
    const comforts = sheetFieldList(content, 'comforts');
    // Legacy sheets kept scores under `meta.scores`; new sheets use top-level `scores`.
    const scores = sheetFieldList(content, 'scores').length
      ? sheetFieldList(content, 'scores')
      : asArray(asObject(content.meta).scores);

    const generated = selected.map((map) => {
      const lineup = generateLineupForBeatmap(
        map.id,
        lineupCandidates(roster, map.id, comforts, scores),
        rosterCap,
      );
      return {
        beatmap_id: map.id,
        beatmapSlot: map.slot,
        beatmapTitle: map.title ?? map.slot,
        beatmapArtistName: map.artist ?? undefined,
        beatmapIndex: String(map.index),
        starter_player_ids: lineup.starterPlayerIds,
        starter_player_names: lineup.starterPlayerNames,
        substitute_player_ids: lineup.substitutePlayerIds,
        substitute_player_names: lineup.substitutePlayerNames,
      };
    });
    await this.sheets.writeSheetContent(
      sheet.id,
      (current) => generated.reduce<JsonObject>((next, entry) => upsertLineupEntry(next, entry), current),
      'team_sheet.generate_lineups',
    );
    return generated;
  }

  /** Edition maps this sheet covers: its own mappool, else the ones added to the team's rounds. */
  private async sheetBeatmaps(sheet: { name: string; team_id: number; content: unknown }) {
    const mappool_id = sheetMappoolId(sheet);
    if (mappool_id !== null) {
      return this.lookups.sources.poolBeatmaps(this.db.dbRead, mappool_id);
    }
    const [workspace] = await this.db.dbRead.select({ settings: teamWorkspaces.settings }).from(teamWorkspaces)
      .where(eq(teamWorkspaces.team_id, sheet.team_id)).limit(1);
    return this.lookups.editionRoundBeatmaps(sheet.team_id, workspace?.settings);
  }

  /**
   * Import a normalized osu! match into a team sheet. Players are matched by
   * `users.osu_id`; beatmaps by `beatmaps.osu_beatmap_id` or sheet metadata.
   * Rows live in top-level `content.scores` so `generateLineups` can use them.
   */
  async importTeamSheetScores(
    id: number,
    input: {
      payload: unknown;
      replace?: boolean;
      beatmapIds?: number[];
      osuMatchUrl?: string | null;
    },
  ) {
    const sheet = await this.editing.getTeamSheet(id);
    const parsed = osuMatchPayloadSchema.parse(input.payload);
    const content = asObject(sheet.content);
    const meta = asObject(content.meta);

    const osuBeatmapIds = parsed.games
      .map((game) => (game.beatmap_id == null ? NaN : Number(game.beatmap_id)))
      .filter((value) => Number.isFinite(value));
    const published = sheet.edition_id == null ? null : await this.lookups.publishedMappools(sheet.edition_id);
    const dbBeatmaps = (await this.lookups.sources.beatmapsByOsuIds(this.db.dbRead, osuBeatmapIds))
      .filter((map) => !published || published.some((pool) => pool.id === map.mappool_id));
    const beatmapByOsu = new Map<string, number>();
    for (const map of dbBeatmaps) beatmapByOsu.set(String(map.osuBeatmapId), map.id);
    for (const item of asArray(meta.beatmaps).map((entry) => asObject(entry))) {
      const osuId = item.osuBeatmapId ?? item.osu_beatmap_id ?? item.osuId ?? item.osu_id;
      const localId = item.beatmap_id ?? item.id;
      if (osuId != null && typeof localId === 'number') beatmapByOsu.set(String(osuId), localId);
    }
    const fallbackBeatmapId = input.beatmapIds?.length === 1 ? input.beatmapIds[0] : undefined;

    const seats = await this.lookups.sources.teamPlayers(this.db.dbRead, sheet.team_id);
    const people = new Map((await this.lookups.sources.users(this.db.dbRead, seats.map((seat) => seat.user_id)))
      .map((user) => [user.id, user]));
    const teamPlayers = seats.flatMap((seat) => {
      const user = people.get(seat.user_id);
      return user ? [{ player_id: seat.id, user_id: user.id, osuId: user.osuId }] : [];
    });
    const playerByOsu = new Map<string, { player_id: number; user_id: number }>();
    for (const entry of teamPlayers) {
      if (entry.osuId) playerByOsu.set(String(entry.osuId), { player_id: entry.player_id, user_id: entry.user_id });
    }

    if (sheet.standalone) await this.addIndependentMatches(sheet.team_id, playerByOsu, beatmapByOsu);

    const imported: JsonObject[] = [];
    let skipped = 0;
    for (const game of parsed.games) {
      const gameOsuBeatmapId = game.beatmap_id == null ? null : String(game.beatmap_id);
      const beatmap_id = (gameOsuBeatmapId ? beatmapByOsu.get(gameOsuBeatmapId) : undefined) ?? fallbackBeatmapId;
      for (const score of game.scores) {
        const member = playerByOsu.get(score.user_id);
        if (!member || imported.length >= 2000) {
          skipped += 1;
          continue;
        }
        imported.push({
          player_id: member.player_id,
          user_id: member.user_id,
          ...(typeof beatmap_id === 'number' ? { beatmap_id } : {}),
          ...(gameOsuBeatmapId ? { osu_beatmap_id: gameOsuBeatmapId } : {}),
          score: score.score,
          accuracy: score.accuracy ?? null,
          max_combo: score.max_combo ?? null,
          mods: score.mods ?? [],
          statistics: score.statistics ?? {},
          osu_user_id: score.user_id,
          game_id: String(game.id),
          importedAt: new Date().toISOString(),
        });
      }
    }

    const updated = await this.sheets.writeSheetContent(id, (current) => ({
      ...current,
      scores: [...(input.replace ? [] : sheetFieldList(current, 'scores')), ...imported],
      meta: {
        ...asObject(current.meta),
        osuMatchId: String(parsed.match.id),
        ...(input.osuMatchUrl ? { osuMatchUrl: input.osuMatchUrl } : {}),
      },
    }), 'team_sheet.import_osu_scores');

    return {
      sheet: updated,
      games: parsed.games.length,
      imported: imported.length,
      skipped,
      osuMatchId: String(parsed.match.id),
      osuMatchUrl: input.osuMatchUrl ?? null,
    };
  }

  /** Independent sheets have members instead of a roster, and osu! ids for their maps. */
  private async addIndependentMatches(
    team_id: number,
    playerByOsu: Map<string, { player_id: number; user_id: number }>,
    beatmapByOsu: Map<string, number>,
  ) {
    const [workspace] = await this.db.dbRead.select({ settings: teamWorkspaces.settings }).from(teamWorkspaces)
      .where(eq(teamWorkspaces.team_id, team_id)).limit(1);
    const settings = asObject(workspace?.settings);
    for (const osuId of Object.values(asObject(settings.roundBeatmaps)).flatMap(asArray)) {
      if (typeof osuId === 'number') beatmapByOsu.set(String(osuId), osuId);
    }
    const memberIds = asArray(settings.members ?? settings.member_user_ids).map(Number)
      .filter((value) => Number.isInteger(value) && value > 0);
    if (!memberIds.length) return;
    const members = await this.lookups.sources.users(this.db.dbRead, memberIds);
    for (const member of members) {
      if (member.osuId && !playerByOsu.has(member.osuId)) {
        playerByOsu.set(member.osuId, { player_id: member.id, user_id: member.id });
      }
    }
  }
}
