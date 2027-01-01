import { DomainError } from '@osutourney/domain-kit';
import type { ProductSources } from '../../sources.js';
import type { LobbyTx, ScheduleRequestRow } from '../../stores.js';
import { asObject, type JsonObject } from '../../domain/sheets/team-sheet-fields.js';
import { scheduleNode } from './match-proposal.js';
import { moveTeamToQualifierLobby, updateLobbyTeams } from './qualifier-lobby-membership.js';

export function lobbySchedulePatch(type: string, payload: unknown): { lobby_id: number; scheduledAt: Date } | undefined {
  const value = asObject(payload);
  if (type !== 'qualifier_propose_lobby' || typeof value.schedule_at !== 'string') return;
  const lobbyRaw = value.lobby_id;
  const numeric = typeof lobbyRaw === 'number' || (typeof lobbyRaw === 'string' && /^\d+$/.test(lobbyRaw));
  const lobby_id = numeric ? Number(lobbyRaw) : NaN;
  if (!Number.isFinite(lobby_id) || lobby_id <= 0) return;
  const scheduledAt = new Date(value.schedule_at);
  if (Number.isNaN(scheduledAt.getTime())) throw DomainError.invalid('Invalid schedule_at');
  return { lobby_id, scheduledAt };
}

export async function applyScheduleRequest(
  tx: LobbyTx,
  sources: ProductSources,
  kind: string,
  request: ScheduleRequestRow,
  payload: JsonObject,
) {
  if (kind === 'qualifier_propose_lobby') {
    const round_id = requiredId(payload, 'round_id');
    const scheduledAt = optionalDate(payload.schedule_at ?? payload.proposedScheduleAt);
    const created = await sources.insertLobby(tx.handle, {
      edition_id: request.edition_id,
      round_id,
      name: typeof payload.name === 'string' ? payload.name : 'Qualifier lobby',
      scheduledAt,
      settings: request.team_id ? { team_ids: [request.team_id] } : {},
    });
    if (!created) throw new Error('Qualifier lobby could not be created');
    return;
  }

  if (kind === 'qualifier_join') {
    if (!request.team_id) throw DomainError.invalid('Schedule request has no team');
    await updateLobbyTeams(tx.handle, sources, requiredId(payload, 'lobby_id'), request.team_id, 'add', request.edition_id);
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
    await scheduleNode(tx.handle, sources, request.edition_id, requiredId(payload, 'bracket_node_id'), schedule_at);
    return;
  }

  throw DomainError.invalid(`Unsupported schedule request kind: ${kind}`);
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
