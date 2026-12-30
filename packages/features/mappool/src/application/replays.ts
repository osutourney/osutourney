/** Replays of the maps of a pool, proposed or selected, checked against the map they claim. */
import type { MappoolDirectory } from './directory.js';
import { createHash, randomUUID } from 'node:crypto';
import type { AuditRecorder } from '@osutourney/audit';
import { gamemodeIndex } from '@osutourney/contracts/beatmap-stats';
import { type ReplayView } from '@osutourney/contracts/features';
import { DomainError } from '@osutourney/domain-kit';
import type { MappoolStore, ReplayRow } from '../stores.js';
import { osrAccuracy, osrMods, parseOsr } from '../domain/osr.js';

export type ReplayStore = {
  put(path: string, body: Buffer, contentType?: string): Promise<void>;
  publicUrl(path: string): string;
  delete(path: string): Promise<void>;
};

/** MD5 of the .osu file as osu! has it today, or undefined when osu! cannot be asked. */
export type ChecksumOf = (osuBeatmapId: number) => Promise<string | undefined>;

export class MappoolReplays {
  constructor(
    private readonly rows: Pick<MappoolStore, 'pools' | 'replays'>,
    private readonly store: ReplayStore,
    private readonly audit: AuditRecorder,
    private readonly checksumOf: ChecksumOf,
    private readonly directory: MappoolDirectory,
  ) {}

  async list(mappoolId: number, osuBeatmapId: number): Promise<ReplayView[]> {
    const rows = await this.rows.replays.ofMap(mappoolId, osuBeatmapId);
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
    const row = {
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
    };
    let created: ReplayRow | undefined;
    try {
      created = await this.rows.replays.insert(row);
    } finally {
      // Without its row nothing would ever delete the file.
      if (!created) await this.discardFile(storageKey);
    }
    if (!created) throw DomainError.conflict('That replay is already here', 'REPLAY_DUPLICATE');
    await this.audit({ action: 'mappool.replay_add', entityType: 'mappool', entityId: String(mappoolId), after: created });
    return this.view(created, null);
  }

  /** Its uploader, or whoever manages the edition. */
  async remove(mappoolId: number, id: number, userId: number, manages: boolean) {
    const current = await this.rows.replays.find(mappoolId, id);
    if (!current) throw DomainError.notFound('Replay not found');
    if (current.uploaded_by !== userId && !manages) {
      throw DomainError.forbidden('Only its uploader or a host can delete a replay');
    }
    if (!await this.rows.replays.delete(mappoolId, id)) throw DomainError.notFound('Replay not found');
    await this.audit({ action: 'mappool.replay_delete', entityType: 'mappool', entityId: String(mappoolId), before: current });
    await this.discardFile(current.storageKey);
    return { id };
  }

  /** A file left behind is only wasted space, never a failed request. */
  private async discardFile(storageKey: string) {
    await this.store.delete(storageKey).catch((error: unknown) => {
      console.warn('replay.file_not_deleted', { storageKey, error: String(error) });
    });
  }

  /** Returns the game mode of the edition. */
  private async assertMapOfPool(mappoolId: number, osuBeatmapId: number): Promise<string> {
    const editionId = await this.rows.pools.editionOfPool(mappoolId);
    if (editionId === null) throw DomainError.notFound('Mappool not found');
    const gamemode = (await this.directory.editionGamemodes([editionId])).get(editionId) ?? 'osu';
    if (await this.rows.replays.isSelected(mappoolId, osuBeatmapId)) return gamemode;
    if (!await this.rows.replays.isProposed(mappoolId, osuBeatmapId)) throw DomainError.notFound('That map is not in this pool');
    return gamemode;
  }

  private async usernames(ids: Array<number | null>): Promise<Map<number, string>> {
    const known = [...new Set(ids.flatMap((id) => (id == null ? [] : [id])))];
    if (!known.length) return new Map();
    return new Map((await this.directory.profiles(known)).map((profile) => [profile.id, profile.name]));
  }

  private view(row: ReplayRow, uploader: string | null): ReplayView {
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
