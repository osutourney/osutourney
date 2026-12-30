import { asArray, asObject, type JsonObject } from '../../domain/sheets/team-sheet-fields.js';

export type WorkspaceInviteNotifier = (input: {
  user_id: number;
  discord_id: string | null;
  edition_id: number | null;
  editionName: string | null;
  teamName: string;
  inviteUrl?: string;
}) => Promise<void>;

export function slugifyWorkspaceName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'sheet';
}

export function shortNameFromWorkspace(name: string): string {
  const compact = name.replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
  return compact || 'SHEET';
}

/** Past every id in use, so a new round never inherits the maps or notes of a deleted one. */
export function nextRoundId(settings: JsonObject): number {
  const used = [
    ...asArray(settings.rounds).map((entry) => Number(asObject(entry).round_id)),
    ...[settings.roundBeatmaps, settings.roundBeatmapDetails, settings.prep]
      .flatMap((value) => Object.keys(asObject(value)).map(Number)),
  ].filter((value) => Number.isInteger(value));
  return Math.max(0, ...used) + 1;
}

export function isPlainObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Settings that say who is in the sheet and who leads it. */
export const PEOPLE_SETTINGS = new Set(['members', 'member_user_ids', 'owner_user_id', 'captain_user_id']);

export function withoutPeople(settings: JsonObject): JsonObject {
  return Object.fromEntries(Object.entries(settings).filter(([key]) => !PEOPLE_SETTINGS.has(key)));
}

export function mergeSettings(base: JsonObject, incoming: JsonObject): JsonObject {
  const next: JsonObject = { ...base };
  for (const [key, value] of Object.entries(incoming)) {
    next[key] = isPlainObject(value) && isPlainObject(next[key])
      ? mergeSettings(next[key] as JsonObject, value)
      : value;
  }
  return next;
}
