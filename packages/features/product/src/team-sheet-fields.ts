import { randomBytes } from 'node:crypto';

export type JsonObject = Record<string, unknown>;

export const TEAM_SHEET_LIST_FIELDS = ['votes', 'marks', 'comments', 'lineup', 'comforts', 'scores'] as const;
export type TeamSheetListField = (typeof TEAM_SHEET_LIST_FIELDS)[number];

export function asObject(value: unknown): JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonObject
    : {};
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function sheetFieldList(content: JsonObject, field: TeamSheetListField): unknown[] {
  if (field === 'comforts') {
    const comforts = content.comforts;
    if (Array.isArray(comforts)) return comforts;
    const asMap = asObject(comforts);
    return Object.entries(asMap).map(([key, comfort]) => {
      const [player_id, beatmap_id] = key.split(':');
      return { player_id, beatmap_id, comfort };
    });
  }
  return asArray(content[field]);
}

export function patchSheetContent(content: JsonObject, field: string, value: unknown): JsonObject {
  if (field === 'meta') {
    return { ...content, meta: { ...asObject(content.meta), ...asObject(value) } };
  }
  if (field === 'lineup' || field === 'comforts' || field === 'votes' || field === 'marks' || field === 'comments' || field === 'scores') {
    return { ...content, [field]: value };
  }
  return {
    ...content,
    meta: { ...asObject(content.meta), [field]: value },
  };
}

function entryKey(item: JsonObject, keys: string[]): string {
  return keys.map((key) => String(item[key] ?? '')).join(':');
}

export function upsertListEntry(
  list: unknown[],
  entry: JsonObject,
  keys: string[],
  remove = false,
): unknown[] {
  const target = entryKey(entry, keys);
  const next = list.filter((item) => entryKey(asObject(item), keys) !== target);
  if (remove) return next;
  return [...next, entry];
}

export function upsertVoteEntry(
  content: JsonObject,
  input: { player_id: number; beatmap_id: number; vote?: string | null },
): JsonObject {
  const list = sheetFieldList(content, 'votes');
  const remove = input.vote == null;
  return {
    ...content,
    votes: upsertListEntry(list, {
      player_id: input.player_id,
      beatmap_id: input.beatmap_id,
      vote: input.vote,
    }, ['player_id', 'beatmap_id'], remove),
  };
}

export function upsertMarkEntry(
  content: JsonObject,
  input: { beatmap_id: number; mark?: string | null },
): JsonObject {
  const list = sheetFieldList(content, 'marks');
  const remove = input.mark == null;
  return {
    ...content,
    marks: upsertListEntry(list, {
      beatmap_id: input.beatmap_id,
      mark: input.mark,
    }, ['beatmap_id'], remove),
  };
}

export function upsertCommentEntry(
  content: JsonObject,
  input: { player_id: number; beatmap_id: number; comment?: string | null },
): JsonObject {
  const list = sheetFieldList(content, 'comments');
  const remove = input.comment == null || input.comment === '';
  return {
    ...content,
    comments: upsertListEntry(list, {
      player_id: input.player_id,
      beatmap_id: input.beatmap_id,
      comment: input.comment,
    }, ['player_id', 'beatmap_id'], remove),
  };
}

export function upsertComfortEntry(
  content: JsonObject,
  input: { player_id: number; beatmap_id: number; comfort: number },
): JsonObject {
  const list = sheetFieldList(content, 'comforts');
  return {
    ...content,
    comforts: upsertListEntry(list, {
      player_id: input.player_id,
      beatmap_id: input.beatmap_id,
      comfort: input.comfort,
    }, ['player_id', 'beatmap_id']),
  };
}

export function upsertLineupEntry(
  content: JsonObject,
  input: JsonObject & { beatmap_id: number },
): JsonObject {
  const list = sheetFieldList(content, 'lineup');
  return {
    ...content,
    lineup: upsertListEntry(list, input, ['beatmap_id']),
  };
}

export function appendMetaListItem(
  content: JsonObject,
  key: 'rounds' | 'beatmaps',
  item: JsonObject,
): { content: JsonObject; item: JsonObject } {
  const meta = asObject(content.meta);
  const list = asArray(meta[key]);
  const nextItem = { id: typeof item.id === 'number' ? item.id : cryptoRandomId(), ...item };
  return {
    content: { ...content, meta: { ...meta, [key]: [...list, nextItem] } },
    item: nextItem,
  };
}

function cryptoRandomId(): string {
  return randomBytes(12).toString('hex');
}
