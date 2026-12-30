import type { ProductSources } from './infrastructure/sources.js';
import { insertLobby } from '@osutourney/competition';
import { DomainError } from '@osutourney/domain-kit';
import { scheduleRequests, type DbPair } from '@osutourney/database';
import { asArray, asObject, type JsonObject } from './team-sheet-fields.js';
import { scheduleNode } from './match-proposal.js';
import { moveTeamToQualifierLobby, updateLobbyTeams } from './qualifier-lobby-membership.js';

export function lobbySchedulePatch(type: string, payload: unknown): { lobby_id: number; scheduledAt: Date } | undefined {
  const value = asObject(payload);
  if (type !== 'qualifier_propose_lobby' || typeof value.schedule_at !== 'string') return;
  const lobbyRaw = value.lobby_id;
  const lobby_id = typeof lobbyRaw === 'number' ? lobbyRaw
    : (typeof lobbyRaw === 'string' && /^\d+$/.test(lobbyRaw) ? Number(lobbyRaw) : NaN);
  if (!Number.isFinite(lobby_id) || lobby_id <= 0) return;
  const scheduledAt = new Date(value.schedule_at);
  if (Number.isNaN(scheduledAt.getTime())) throw DomainError.invalid('Invalid schedule_at');
  return { lobby_id, scheduledAt };
}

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

export type Transaction = Parameters<Parameters<DbPair['dbWrite']['transaction']>[0]>[0];

export async function applyScheduleRequest(
  tx: Transaction,
  sources: ProductSources,
  kind: string,
  request: typeof scheduleRequests.$inferSelect,
  payload: JsonObject,
) {
  if (kind === 'qualifier_propose_lobby') {
    const round_id = requiredId(payload, 'round_id');
    const scheduledAt = optionalDate(payload.schedule_at ?? payload.proposedScheduleAt);
    const [created] = await insertLobby(tx, {
      edition_id: request.edition_id,
      round_id,
      name: typeof payload.name === 'string' ? payload.name : 'Qualifier lobby',
      scheduledAt,
      settings: request.team_id ? { team_ids: [request.team_id] } : {},
    }).returning();
    if (!created) throw new Error('Qualifier lobby could not be created');
    return;
  }

  if (kind === 'qualifier_join') {
    if (!request.team_id) throw DomainError.invalid('Schedule request has no team');
    await updateLobbyTeams(tx, sources, requiredId(payload, 'lobby_id'), request.team_id, 'add', request.edition_id);
    return;
  }

  if (kind === 'qualifier_switch_lobby') {
    if (!request.team_id) throw DomainError.invalid('Schedule request has no team');
    // The team may have moved since it asked: leave the lobby it is in now.
    await moveTeamToQualifierLobby(tx, sources, {
      edition_id: request.edition_id, lobby_id: requiredId(payload, 'lobby_id'), team_id: request.team_id,
    });
    return;
  }

  if (kind === 'bracket_propose_time') {
    const schedule_at = optionalDate(payload.schedule_at ?? payload.proposedScheduleAt);
    if (!schedule_at) throw DomainError.invalid('schedule_at is required');
    await scheduleNode(tx, sources, request.edition_id, requiredId(payload, 'bracket_node_id'), schedule_at);
    return;
  }

  throw DomainError.invalid(`Unsupported schedule request kind: ${kind}`);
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

export function requiredId(value: JsonObject, key: string): number {
  const field = value[key];
  if (typeof field === 'number' && field > 0) return field;
  if (typeof field === 'string' && /^\d+$/.test(field)) return Number(field);
  throw DomainError.invalid(`${key} is required`);
}

export function optionalDate(value: unknown): Date | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' && !(value instanceof Date)) throw DomainError.invalid('Invalid schedule_at');
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw DomainError.invalid('Invalid schedule_at');
  return date;
}
