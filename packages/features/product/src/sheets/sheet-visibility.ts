import { asArray, asObject, type JsonObject, type TeamSheetListField } from './team-sheet-fields.js';

/**
 * What an edition keeps private: rounds that are off and mappools not published yet, with their
 * maps. A team may have saved them while they were public; they are kept but never shown.
 */
export type HiddenFromTeams = {
  rounds: ReadonlySet<number>;
  mappools: ReadonlySet<number>;
  beatmaps: ReadonlySet<number>;
};

export const NOTHING_HIDDEN: HiddenFromTeams = { rounds: new Set(), mappools: new Set(), beatmaps: new Set() };

const LIST_FIELDS: TeamSheetListField[] = ['votes', 'marks', 'comments', 'lineup', 'comforts', 'scores'];

function omitKeys(value: unknown, hidden: ReadonlySet<number>): JsonObject {
  return Object.fromEntries(Object.entries(asObject(value)).filter(([key]) => !hidden.has(Number(key))));
}

function isHiddenEntry(entry: unknown, hidden: HiddenFromTeams): boolean {
  const row = asObject(entry);
  return hidden.beatmaps.has(Number(row.beatmap_id ?? row.beatmapId ?? row.id));
}

/** Pool of a sheet made for one mappool; null for the team's general sheet. */
export function sheetMappoolId(sheet: { name: string; content: unknown }): number | null {
  const { mappool_id } = asObject(asObject(sheet.content).meta);
  if (typeof mappool_id === 'number') return mappool_id;
  return /^\d+$/.test(sheet.name) ? Number(sheet.name) : null;
}

export function visibleWorkspaceSettings(settings: unknown, hidden: HiddenFromTeams): JsonObject {
  const own = asObject(settings);
  if (!hidden.rounds.size && !hidden.beatmaps.size) return own;
  const result: JsonObject = { ...own };
  if (own.rounds !== undefined) {
    result.rounds = asArray(own.rounds).filter((entry) => !hidden.rounds.has(Number(asObject(entry).round_id)));
  }
  if (own.roundBeatmaps !== undefined) {
    result.roundBeatmaps = Object.fromEntries(Object.entries(omitKeys(own.roundBeatmaps, hidden.rounds))
      .map(([round, ids]) => [round, asArray(ids).filter((id) => !hidden.beatmaps.has(Number(id)))]));
  }
  if (own.roundBeatmapDetails !== undefined) {
    result.roundBeatmapDetails = Object.fromEntries(
      Object.entries(omitKeys(own.roundBeatmapDetails, hidden.rounds))
        .map(([round, details]) => [round, omitKeys(details, hidden.beatmaps)]),
    );
  }
  if (own.prep !== undefined) result.prep = omitKeys(own.prep, hidden.rounds);
  return result;
}

/** A field of a sheet without the entries of hidden maps; `comforts` may be a `player:map` object. */
export function visibleSheetList(value: unknown, hidden: HiddenFromTeams): unknown {
  if (Array.isArray(value)) return value.filter((entry) => !isHiddenEntry(entry, hidden));
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !hidden.beatmaps.has(Number(key.split(':')[1] ?? NaN))));
}

export function visibleSheetContent(content: unknown, hidden: HiddenFromTeams): JsonObject {
  const own = asObject(content);
  if (!hidden.beatmaps.size) return own;
  const result: JsonObject = { ...own };
  for (const field of LIST_FIELDS) {
    if (own[field] !== undefined) result[field] = visibleSheetList(own[field], hidden);
  }
  const meta = asObject(own.meta);
  if (Array.isArray(meta.beatmaps) || Array.isArray(meta.maps)) {
    result.meta = {
      ...meta,
      ...(meta.beatmaps ? { beatmaps: visibleSheetList(meta.beatmaps, hidden) } : {}),
      ...(meta.maps ? { maps: visibleSheetList(meta.maps, hidden) } : {}),
    };
  }
  return result;
}

/** Someone saved a whole list without seeing its hidden entries: they stay as they were. */
export function keepHiddenEntries(field: string, saved: unknown, next: unknown, hidden: HiddenFromTeams): unknown {
  if (!LIST_FIELDS.includes(field as TeamSheetListField) || !Array.isArray(saved) || !Array.isArray(next)) return next;
  return [...saved.filter((entry) => isHiddenEntry(entry, hidden)), ...next];
}
