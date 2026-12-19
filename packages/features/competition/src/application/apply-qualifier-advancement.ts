import type { AuditWriter } from '@osutourney/audit';
import {
  advancementSettingsSchema,
  lobbyAdvancementTargetSchema,
} from '@osutourney/contracts';
import type { BracketRepository, CompetitionRepository, Entity } from '../domain/index.js';
import { DomainError } from '@osutourney/domain-kit';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function standingRank(teamId: number, standings: unknown): number {
  if (!Array.isArray(standings)) return Number.MAX_SAFE_INTEGER;
  for (const row of standings) {
    const rec = asRecord(row);
    if (rec.teamId === teamId || rec.team_id === teamId) {
      return typeof rec.rank === 'number' ? rec.rank : Number.MAX_SAFE_INTEGER;
    }
  }
  return Number.MAX_SAFE_INTEGER;
}

/**
 * Seed advanced qualifier teams into empty bracket nodes (rank → home/away pairs).
 * Idempotent when `advancement_applied_at` is already set.
 */
export async function applyQualifierAdvancement(
  competition: CompetitionRepository,
  brackets: BracketRepository,
  audit: AuditWriter,
  lobbyId: number,
  actor?: string,
): Promise<Entity> {
  const lobby = await competition.getLobby(lobbyId);
  if (!lobby) throw DomainError.notFound('Lobby not found');

  const status = String(lobby.status ?? '');
  if (status !== 'finished' && status !== 'closed' && status !== 'forfeit') {
    throw DomainError.conflict('Lobby must be finished/closed before applying advancement');
  }

  const settings = asRecord(lobby.settings);
  if (typeof settings.advancement_applied_at === 'string' && settings.advancement_applied_at) {
    return lobby;
  }

  const advanced = Array.isArray(settings.advanced_team_ids)
    ? settings.advanced_team_ids.filter((id): id is number => typeof id === 'number')
    : [];
  if (!advanced.length) throw DomainError.invalid('No advanced_team_ids on lobby');

  const advancement = advancementSettingsSchema.safeParse(
    settings.advancement ?? asRecord(settings.match_rules).advancement ?? {},
  );
  const adv = advancement.success ? advancement.data : { type: 'none' as const };
  if (adv.type !== 'top_n') throw DomainError.invalid('Advancement type must be top_n');

  const targetParsed = lobbyAdvancementTargetSchema.safeParse(settings.advancement_target);
  const bracketId = targetParsed.success
    ? targetParsed.data.bracket_id
    : (typeof adv.bracketId === 'number' ? adv.bracketId : undefined);
  if (!bracketId) throw DomainError.invalid('advancement_target.bracket_id (or advancement.bracketId) required');

  const bracket = await brackets.get(bracketId);
  if (!bracket) throw DomainError.notFound('Target bracket not found');

  const roundFilter = targetParsed.success
    ? targetParsed.data.round_id
    : (typeof adv.roundId === 'number' ? adv.roundId : undefined);

  const nodes = await brackets.listNodesByBracket(bracketId);
  const ordered = [...nodes]
    .filter((node) => {
      if (!roundFilter) return true;
      return node.round_id === roundFilter;
    })
    .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0));

  const teamsByRank = [...advanced].sort(
    (a, b) => standingRank(a, settings.standings) - standingRank(b, settings.standings),
  );

  const placed: Array<{ team_id: number; node_id: number; slot: 'home' | 'away' }> = [];
  let teamIdx = 0;
  for (const node of ordered) {
    if (teamIdx >= teamsByRank.length) break;
    const state = asRecord(node.state);
    const nextState = { ...state };
    let changed = false;

    if (!nextState.home_team_id && teamIdx < teamsByRank.length) {
      const teamId = teamsByRank[teamIdx++]!;
      nextState.home_team_id = teamId;
      placed.push({ team_id: teamId, node_id: node.id, slot: 'home' });
      changed = true;
    }
    if (!nextState.away_team_id && teamIdx < teamsByRank.length) {
      const teamId = teamsByRank[teamIdx++]!;
      nextState.away_team_id = teamId;
      placed.push({ team_id: teamId, node_id: node.id, slot: 'away' });
      changed = true;
    }
    if (changed) {
      await brackets.updateNodeState(node.id, nextState);
    }
  }

  const appliedAt = new Date().toISOString();
  const updated = await competition.patchLobbySettings(lobbyId, {
    advancement_applied_at: appliedAt,
    advancement_placements: placed,
  });

  await audit({
    actor_id: actor,
    action: 'lobby.apply-advancement',
    entityType: 'lobby',
    entityId: String(lobbyId),
    after: { bracketId, placed, appliedAt },
    metadata: { edition_id: lobby.edition_id, bracket_id: bracketId },
  });

  return updated ?? { ...lobby, settings: { ...settings, advancement_applied_at: appliedAt, advancement_placements: placed } };
}

/**
 * Cron helper: seed qualifier standings into the bracket after the lobby finishes.
 * Delay defaults to 0 (apply as soon as standings exist). Staff can still call
 * apply-advancement manually; there is no separate “config de avance” gate.
 */
export function shouldAutoApplyAdvancement(lobby: Entity, now = new Date()): boolean {
  const settings = asRecord(lobby.settings);
  if (typeof settings.advancement_applied_at === 'string' && settings.advancement_applied_at) {
    return false;
  }
  const advanced = Array.isArray(settings.advanced_team_ids) ? settings.advanced_team_ids : [];
  if (!advanced.length) return false;

  const status = String(lobby.status ?? '');
  if (status !== 'finished' && status !== 'closed') return false;

  const target = lobbyAdvancementTargetSchema.safeParse(settings.advancement_target);
  const advancement = advancementSettingsSchema.safeParse(
    settings.advancement ?? asRecord(settings.match_rules).advancement ?? {},
  );
  const adv = advancement.success ? advancement.data : { type: 'none' as const };
  if (adv.type !== 'top_n') return false;

  const delaySec = target.success && target.data.autoApplyAfterSec != null
    ? target.data.autoApplyAfterSec
    : (adv.autoApplyAfterSec ?? 0);

  const endedAt = lobby.endedAt instanceof Date
    ? lobby.endedAt
    : typeof lobby.endedAt === 'string'
      ? new Date(lobby.endedAt)
      : typeof settings.finished_at === 'string'
        ? new Date(settings.finished_at)
        : undefined;
  if (!endedAt || Number.isNaN(endedAt.getTime())) return false;
  return now.getTime() >= endedAt.getTime() + Math.max(0, delaySec) * 1000;
}

export async function applyPendingQualifierAdvancements(
  competition: CompetitionRepository,
  brackets: BracketRepository,
  audit: AuditWriter,
  now = new Date(),
  actor = 'system:cron',
): Promise<{ applied: string[]; skipped: number; errors: Array<{ lobbyId: number; error: string }> }> {
  const applied: string[] = [];
  const errors: Array<{ lobbyId: number; error: string }> = [];
  let skipped = 0;

  const lobbies = await competition.listLobbiesPendingAdvancement();
  for (const lobby of lobbies) {
    if (!lobby.id) continue;
    if (!shouldAutoApplyAdvancement(lobby, now)) {
      skipped += 1;
      continue;
    }
    try {
      await applyQualifierAdvancement(competition, brackets, audit, lobby.id, actor);
      applied.push(String(lobby.id));
    } catch (error) {
      errors.push({ lobbyId: lobby.id, error: String(error) });
    }
  }

  return { applied, skipped, errors };
}
