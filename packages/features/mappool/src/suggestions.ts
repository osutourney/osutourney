/** Maps proposed for a pool, apart from the maps that make it. */
import type { MappoolDirectory } from './directory.js';
import type { SelectSuggestionDto, SuggestBeatmapDto } from '@osutourney/contracts/features';
import type { AuditRecorder } from '@osutourney/audit';
import { beatmaps, mappoolSuggestions, type DbPair } from '@osutourney/database';
import { DomainError } from '@osutourney/domain-kit';
import { and, desc, eq } from 'drizzle-orm';
import { nextIndex, takeSlot, withPoolLock, type PlayHistory } from './curation.js';

export type SuggestionRow = typeof mappoolSuggestions.$inferSelect;

/** What osu! knows about a map, looked up by the mappool service. */
export type Describe = (poolId: number, input: {
  osuBeatmapId: number; slot: string; mods: string[];
}) => Promise<Partial<typeof mappoolSuggestions.$inferInsert>>;

export class MappoolSuggestions {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly wasPlayed: PlayHistory,
    private readonly describe: Describe,
    private readonly directory: Pick<MappoolDirectory, 'profiles'>,
  ) {}

  /** Newest first, each with who proposed it. */
  async list(mappoolId: number) {
    const rows = await this.db.dbRead.select().from(mappoolSuggestions)
      .where(eq(mappoolSuggestions.mappool_id, mappoolId))
      .orderBy(desc(mappoolSuggestions.createdAt), desc(mappoolSuggestions.id));
    const ids = [...new Set(rows.flatMap((row) => (row.suggested_by == null ? [] : [row.suggested_by])))];
    const profiles = new Map((ids.length ? await this.directory.profiles(ids) : []).map((profile) => [profile.id, profile]));
    return rows.map((suggestion) => {
      const by = suggestion.suggested_by;
      const profile = by == null ? undefined : profiles.get(by);
      return {
        ...suggestion,
        suggestedBy: by == null ? null : { id: by, username: profile?.name ?? null, avatarUrl: profile?.avatarUrl ?? null },
      };
    });
  }

  async poolOf(id: number): Promise<number | null> {
    const [row] = await this.db.dbRead.select({ mappool_id: mappoolSuggestions.mappool_id })
      .from(mappoolSuggestions).where(eq(mappoolSuggestions.id, id)).limit(1);
    return row?.mappool_id ?? null;
  }

  async add(mappoolId: number, input: SuggestBeatmapDto, userId: number) {
    const described = await this.describe(mappoolId, input);
    const [created] = await this.db.dbWrite.insert(mappoolSuggestions).values({
      ...described,
      metadata: {
        ...(described.metadata as Record<string, unknown> | undefined),
        ...(input.comment ? { comment: input.comment } : {}),
      },
      mappool_id: mappoolId,
      osuBeatmapId: input.osuBeatmapId,
      slot: input.slot,
      mods: input.mods,
      note: input.note ?? null,
      suggested_by: userId,
    }).returning();
    await this.audit({ action: 'mappool.suggest', entityType: 'mappool', entityId: String(mappoolId), after: created });
    return created!;
  }

  async remove(mappoolId: number, id: number) {
    const [removed] = await this.db.dbWrite.delete(mappoolSuggestions)
      .where(and(eq(mappoolSuggestions.id, id), eq(mappoolSuggestions.mappool_id, mappoolId))).returning();
    if (!removed) throw DomainError.notFound('Suggestion not found');
    await this.audit({ action: 'mappool.suggestion_delete', entityType: 'mappool', entityId: String(mappoolId), before: removed });
    return removed;
  }

  /** Puts a suggestion in the pool; it stays in the list of suggestions, with its votes. */
  async select(mappoolId: number, id: number, input: SelectSuggestionDto) {
    const [suggestion] = await this.db.dbWrite.select().from(mappoolSuggestions)
      .where(and(eq(mappoolSuggestions.id, id), eq(mappoolSuggestions.mappool_id, mappoolId))).limit(1);
    if (!suggestion) throw DomainError.notFound('Suggestion not found');
    const selected = await withPoolLock(this.db.dbWrite, mappoolId, async (tx) => {
      const freed = await takeSlot(tx, this.wasPlayed, mappoolId, suggestion.slot, input);
      const [created] = await tx.insert(beatmaps).values({
        mappool_id: mappoolId,
        osuBeatmapId: suggestion.osuBeatmapId,
        slot: suggestion.slot,
        index: input.index ?? freed ?? await nextIndex(tx, mappoolId),
        mods: suggestion.mods,
        title: suggestion.title,
        artist: suggestion.artist,
        difficulty: suggestion.difficulty,
        mapper: suggestion.mapper,
        starRating: suggestion.starRating,
        starRatingMods: suggestion.starRatingMods,
        metadata: suggestion.metadata,
        pooler_id: suggestion.suggested_by,
      }).returning();
      return created!;
    });
    await this.audit({ action: 'mappool.select', entityType: 'beatmap', entityId: String(selected.id), after: selected });
    return selected;
  }
}
