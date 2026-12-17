/**
 * Normalize legacy TeamWorkspace.rounds (embedded beatmaps/scores/prep) into
 * the remake shape: rounds + roundBeatmaps + beatmapDetails + prep + sheetContent.
 */

export type JsonObject = Record<string, unknown>;

export type NormalizedWorkspaceRounds = {
  settings: JsonObject;
  sheetContent: JsonObject;
  changed: boolean;
};

function asObject(value: unknown): JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonObject
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function roundKey(row: JsonObject): number | null {
  const raw = row.round_id ?? row.roundId ?? row.id;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && /^\d+$/.test(raw)) return Number(raw);
  return null;
}

function beatmapKey(row: JsonObject): string {
  // Prefer workspace-local id; beatmapId is usually the osu! beatmap id.
  const raw = row.id ?? row.beatmapLocalId ?? row.beatmap_id ?? row.beatmapId;
  return raw == null ? '' : String(raw);
}

/** True when a rounds entry still carries embedded beatmaps/scores (legacy ETL). */
export function isLegacyEmbeddedRound(row: unknown): boolean {
  const obj = asObject(row);
  return asArray(obj.beatmaps).length > 0
    || asArray(obj.scores).length > 0
    || asArray(obj.votes).length > 0
    || asArray(obj.marks).length > 0
    || asArray(obj.comforts).length > 0
    || asArray(obj.lineups).length > 0
    || asArray(obj.comments).length > 0;
}

export function needsWorkspaceRoundsNormalization(settings: unknown): boolean {
  const rounds = asArray(asObject(settings).rounds);
  return rounds.some(isLegacyEmbeddedRound);
}

/**
 * Convert legacy embedded rounds into remake settings keys and a default
 * team_sheets.content payload (scores / votes / marks / comforts / lineups / comments).
 */
export function normalizeWorkspaceRounds(settings: unknown): NormalizedWorkspaceRounds {
  const base = asObject(settings);
  const roundsIn = asArray(base.rounds);
  if (!roundsIn.some(isLegacyEmbeddedRound)) {
    return { settings: base, sheetContent: {}, changed: false };
  }

  const rounds: JsonObject[] = [];
  const roundBeatmaps: JsonObject = { ...asObject(base.roundBeatmaps) };
  const beatmapDetails: JsonObject = { ...asObject(base.beatmapDetails) };
  const prep: JsonObject = { ...asObject(base.prep) };

  const scores: JsonObject[] = [];
  const votes: JsonObject[] = [];
  const marks: JsonObject[] = [];
  const comforts: JsonObject[] = [];
  const lineups: JsonObject[] = [];
  const comments: JsonObject[] = [];
  const metaBeatmaps: JsonObject[] = [];

  for (const entry of roundsIn) {
    const row = asObject(entry);
    const id = roundKey(row);
    if (id == null) continue;

    rounds.push({
      round_id: id,
      name: typeof row.name === 'string' ? row.name : `Round ${id}`,
      notes: typeof row.notes === 'string' ? row.notes : '',
      order: typeof row.order === 'number' ? row.order : rounds.length,
    });

    const embeddedMaps = asArray(row.beatmaps).map(asObject);
    if (embeddedMaps.length) {
      const ids: Array<string | number> = [];
      for (const map of embeddedMaps) {
        const localId = beatmapKey(map);
        if (!localId) continue;
        ids.push(/^\d+$/.test(localId) ? Number(localId) : localId);
        beatmapDetails[localId] = {
          ...asObject(beatmapDetails[localId]),
          ...map,
          id: localId,
          beatmap_id: map.beatmap_id ?? map.beatmapId ?? localId,
          title: map.title,
          artist: map.artist,
          version: map.version ?? map.difficulty,
          slot: map.beatmapSlot ?? map.slot,
          coverUrl: map.coverUrl ?? map.cover,
          mods: map.mods,
          bpm: map.bpm,
          totalLength: map.totalLength,
        };
        metaBeatmaps.push({
          id: localId,
          beatmap_id: map.beatmap_id ?? map.beatmapId ?? localId,
          osu_beatmap_id: map.beatmapId ?? map.osu_beatmap_id,
          osu_beatmapset_id: map.beatmapSetId ?? map.beatmap_set_id,
          title: map.title,
          artist: map.artist,
          version: map.version,
          slot: map.beatmapSlot ?? map.slot,
          coverUrl: map.coverUrl,
          mods: map.mods,
          bpm: map.bpm,
          totalLength: map.totalLength,
          round_id: id,
        });
      }
      roundBeatmaps[id] = ids;
    }

    const roundPrep: JsonObject = {
      marks: asArray(row.marks),
      votes: asArray(row.votes),
      lineups: asArray(row.lineups),
      comforts: asArray(row.comforts),
      comments: asArray(row.comments),
      scores: asArray(row.scores),
    };
    prep[id] = { ...asObject(prep[id]), ...roundPrep };

    for (const score of asArray(row.scores).map(asObject)) {
      scores.push({
        ...score,
        round_id: id,
        beatmap_id: score.beatmapLocalId ?? score.beatmap_id ?? score.beatmapId,
        user_id: score.user_id ?? score.userId,
        player_id: score.player_id ?? score.playerId ?? score.user_id,
      });
    }
    for (const vote of asArray(row.votes).map(asObject)) {
      votes.push({
        ...vote,
        round_id: id,
        beatmap_id: vote.beatmapLocalId ?? vote.beatmap_id,
        user_id: vote.user_id ?? vote.userId,
      });
    }
    for (const mark of asArray(row.marks).map(asObject)) {
      marks.push({
        ...mark,
        round_id: id,
        beatmap_id: mark.beatmapLocalId ?? mark.beatmap_id,
      });
    }
    for (const comfort of asArray(row.comforts).map(asObject)) {
      comforts.push({
        ...comfort,
        round_id: id,
        beatmap_id: comfort.beatmapLocalId ?? comfort.beatmap_id,
        user_id: comfort.user_id ?? comfort.userId,
      });
    }
    for (const lineup of asArray(row.lineups).map(asObject)) {
      lineups.push({
        ...lineup,
        round_id: id,
        beatmap_id: lineup.beatmapLocalId ?? lineup.beatmap_id,
      });
    }
    for (const comment of asArray(row.comments).map(asObject)) {
      comments.push({
        ...comment,
        round_id: id,
        beatmap_id: comment.beatmapLocalId ?? comment.beatmap_id,
        user_id: comment.user_id ?? comment.userId,
      });
    }
  }

  const sheetContent: JsonObject = {
    scores,
    votes,
    marks,
    comforts,
    lineup: lineups,
    comments,
    meta: {
      beatmaps: metaBeatmaps,
      rounds: rounds.map((r) => ({ id: r.round_id, name: r.name, order: r.order })),
      normalizedFromLegacy: true,
    },
  };

  return {
    settings: {
      ...base,
      rounds,
      roundBeatmaps,
      beatmapDetails,
      prep,
      roundsNormalizedAt: new Date().toISOString(),
    },
    sheetContent,
    changed: true,
  };
}
