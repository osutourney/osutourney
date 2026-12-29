/** Replays of the maps of a pool, proposed or selected, checked against the map they claim. */
import type { MappoolDirectory } from './directory.js';
import { createHash, randomUUID } from 'node:crypto';
import type { AuditRecorder } from '@osutourney/audit';
import { gamemodeIndex } from '@osutourney/contracts/beatmap-stats';
import { type ReplayView } from '@osutourney/contracts/features';
import { beatmapReplays, beatmaps, mappools, mappoolSuggestions, type DbPair } from '@osutourney/database';
import { DomainError } from '@osutourney/domain-kit';
import { and, desc, eq } from 'drizzle-orm';
import { osrAccuracy, osrMods, parseOsr } from './osr.js';

export type ReplayStore = {
  put(path: string, body: Buffer, contentType?: string): Promise<void>;
  publicUrl(path: string): string;
  delete(path: string): Promise<void>;
};

/** MD5 of the .osu file as osu! has it today, or undefined when osu! cannot be asked. */
export type ChecksumOf = (osuBeatmapId: number) => Promise<string | undefined>;

export class MappoolReplays {
  constructor(
    private readonly db: DbPair,
    private readonly store: ReplayStore,
    private readonly audit: AuditRecorder,
    private readonly checksumOf: ChecksumOf,
    private readonly directory: MappoolDirectory,
  ) {}

  async list(mappoolId: number, osuBeatmapId: number): Promise<ReplayView[]> {
    const rows = await this.db.dbRead.select().from(beatmapReplays)
      .where(and(eq(beatmapReplays.mappool_id, mappoolId), eq(beatmapReplays.osuBeatmapId, osuBeatmapId)))
      .orderBy(desc(beatmapReplays.score), desc(beatmapReplays.id));
    const names = await this.usernames(rows.map((row) => row.uploaded_by));
    return rows.map((row) => this.view(row, names.get(Number(row.uploaded_by)) ?? null));
  }

  async add(mappoolId: number, osuBeatmapId: number, file: Buffer, userId: number): Promise<ReplayView> {
    const replay = parseOsr(file);
    const gamemode = await this.assertMapOfPool(mappoolId, osuBeatmapId);
    if (replay.mode !== gamemodeIndex(gamemode)) {
      throw DomainError.invalid(`This replay is of another game mode, not ${gamemode}`, 'REPLAY_MODE_MISMATCH');
    }
    const checksum = await this.checksumOf(osuBeatmapId);
    if (!checksum) throw DomainError.upstream('osu! could not confirm the map; try again later');
    if (checksum.toLowerCase() !== replay.beatmapMd5) {
      throw DomainError.invalid('This replay was played on another map or another version of it', 'REPLAY_MAP_MISMATCH');
    }

    const fileHash = createHash('sha256').update(file).digest('hex');
    // The name is the only secret of a file: the CDN serves anyone who has it.
    const storageKey = `replays/${mappoolId}/${randomUUID()}.osr`;
    await this.store.put(storageKey, file, 'application/octet-stream');
    const [created] = await this.db.dbWrite.insert(beatmapReplays).values({
      mappool_id: mappoolId,
      osuBeatmapId,
      uploaded_by: userId,
      playerName: replay.player.slice(0, 64),
      mode: replay.mode,
      mods: replay.mods,
      n300: replay.n300,
      n100: replay.n100,
      n50: replay.n50,
      geki: replay.geki,
      katu: replay.katu,
      miss: replay.miss,
      score: replay.score,
      maxCombo: replay.maxCombo,
      perfect: replay.perfect,
      accuracy: osrAccuracy(replay),
      playedAt: replay.playedAt,
      storageKey,
      fileHash,
    }).onConflictDoNothing().returning();
    if (!created) throw DomainError.conflict('That replay is already here', 'REPLAY_DUPLICATE');
    await this.audit({ action: 'mappool.replay_add', entityType: 'mappool', entityId: String(mappoolId), after: created });
    return this.view(created, null);
  }

  /** Its uploader, or whoever manages the edition. */
  async remove(mappoolId: number, id: number, userId: number, manages: boolean) {
    const where = and(eq(beatmapReplays.id, id), eq(beatmapReplays.mappool_id, mappoolId));
    const [current] = await this.db.dbWrite.select().from(beatmapReplays).where(where).limit(1);
    if (!current) throw DomainError.notFound('Replay not found');
    if (current.uploaded_by !== userId && !manages) {
      throw DomainError.forbidden('Only its uploader or a host can delete a replay');
    }
    await this.db.dbWrite.delete(beatmapReplays).where(where);
    await this.audit({ action: 'mappool.replay_delete', entityType: 'mappool', entityId: String(mappoolId), before: current });
    // The row is already gone: a file left behind is only wasted space, never a failed delete.
    await this.store.delete(current.storageKey).catch((error: unknown) => {
      console.warn('replay.file_not_deleted', { storageKey: current.storageKey, error: String(error) });
    });
    return { id };
  }

  /** Returns the game mode of the edition. */
  private async assertMapOfPool(mappoolId: number, osuBeatmapId: number): Promise<string> {
    const [pool] = await this.db.dbRead.select({ edition_id: mappools.edition_id }).from(mappools)
      .where(eq(mappools.id, mappoolId)).limit(1);
    if (!pool) throw DomainError.notFound('Mappool not found');
    const gamemode = (await this.directory.editionGamemodes([pool.edition_id])).get(pool.edition_id) ?? 'osu';
    const [selected] = await this.db.dbRead.select({ id: beatmaps.id }).from(beatmaps)
      .where(and(eq(beatmaps.mappool_id, mappoolId), eq(beatmaps.osuBeatmapId, osuBeatmapId))).limit(1);
    if (selected) return gamemode;
    const [proposed] = await this.db.dbRead.select({ id: mappoolSuggestions.id }).from(mappoolSuggestions)
      .where(and(
        eq(mappoolSuggestions.mappool_id, mappoolId), eq(mappoolSuggestions.osuBeatmapId, osuBeatmapId),
      )).limit(1);
    if (!proposed) throw DomainError.notFound('That map is not in this pool');
    return gamemode;
  }

  private async usernames(ids: Array<number | null>): Promise<Map<number, string>> {
    const known = [...new Set(ids.flatMap((id) => (id == null ? [] : [id])))];
    if (!known.length) return new Map();
    return new Map((await this.directory.profiles(known)).map((profile) => [profile.id, profile.name]));
  }

  private view(row: typeof beatmapReplays.$inferSelect, uploader: string | null): ReplayView {
    return {
      id: row.id,
      playerName: row.playerName,
      uploaded_by: row.uploaded_by,
      uploader,
      mods: osrMods(row.mods),
      n300: row.n300,
      n100: row.n100,
      n50: row.n50,
      geki: row.geki,
      katu: row.katu,
      miss: row.miss,
      score: row.score,
      maxCombo: row.maxCombo,
      perfect: row.perfect,
      accuracy: row.accuracy,
      playedAt: row.playedAt.toISOString(),
      url: this.store.publicUrl(row.storageKey),
    };
  }
}
