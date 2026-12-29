import type { AuditWriter } from '@osutourney/audit';
import type { CompetitionRepository } from '../domain/index.js';
import {
  applyDraftAction,
  applyPlayResult,
  applyRoll,
  applyRollChoice,
  createMatchDraft,
  readDraftFromResult,
  skipActiveDraftStep,
  undoLastDraftAction,
  writeDraftToResult,
  type DraftLocks,
  type DraftMode,
  type DraftRules,
  type DraftSide,
  type MatchDraft,
  type RollChoice,
} from '../domain/match-draft.js';
import { DomainError } from '@osutourney/domain-kit';
import { ruled } from './draft-rules.js';

async function loadMatchDraft(repo: CompetitionRepository, lobbyId: number) {
  const lobby = await repo.getLobby(lobbyId);
  if (!lobby) throw DomainError.notFound('Lobby not found');
  let match = await repo.getMatchByLobby(lobbyId);
  if (!match?.id) {
    match = await repo.ensureMatch(lobbyId);
  }
  if (!match?.id) throw DomainError.notFound('Match not found for lobby');
  return { lobby, match, draft: readDraftFromResult(match.result) };
}

async function persistDraft(
  repo: CompetitionRepository,
  audit: AuditWriter,
  match: { id?: number; result?: unknown },
  draft: MatchDraft,
  action: string,
  actor_id?: string,
  lobbyId?: number,
  editionId?: number,
) {
  if (!match.id) throw DomainError.invalid('Match id required');
  const matchId = match.id;
  // Only the draft key: the autoreferee snapshot of the same match is saved at the same time.
  const updated = await repo.mergeMatchResult(matchId, writeDraftToResult({}, draft));
  const edition_id =
    typeof editionId === 'number' && Number.isInteger(editionId) ? editionId : undefined;
  await audit({
    actor_id,
    action,
    entityType: 'match',
    entityId: String(matchId),
    after: { draft, lobby_id: lobbyId, match_id: matchId, edition_id },
    metadata: {
      ...(lobbyId != null
        ? { room: `lobby:${lobbyId}`, lobby_id: lobbyId }
        : { room: `match:${matchId}` }),
      ...(edition_id != null ? { edition_id } : {}),
    },
  });
  return { match: updated ?? { ...match, id: matchId, result: writeDraftToResult(match.result, draft) }, draft };
}

export async function getLobbyDraft(repo: CompetitionRepository, lobbyId: number) {
  const { match, draft } = await loadMatchDraft(repo, lobbyId);
  return { match_id: match.id!, draft: draft ?? null };
}

/** Apply home/away → red/blue lobby settings (team matches only) + lineup cupo. */
export async function syncLobbyDraftTeamColors(
  repo: CompetitionRepository,
  lobbyId: number,
  match: { home_team_id?: unknown; away_team_id?: unknown },
  lobby: { settings?: unknown },
  lineup?: { playersPerSide?: number; lineupMode?: 'strict' | 'flexible' },
) {
  const home = typeof match.home_team_id === 'number' ? match.home_team_id : undefined;
  const away = typeof match.away_team_id === 'number' ? match.away_team_id : undefined;
  const prev = lobby.settings && typeof lobby.settings === 'object'
    ? lobby.settings as Record<string, unknown>
    : {};
  const players_per_side = typeof lineup?.playersPerSide === 'number' && lineup.playersPerSide > 0
    ? Math.floor(lineup.playersPerSide)
    : (typeof prev.players_per_side === 'number' && prev.players_per_side > 0
      ? Math.floor(prev.players_per_side)
      : (home && away ? 1 : 1));
  const lineup_mode = lineup?.lineupMode
    ?? (prev.lineup_mode === 'flexible' ? 'flexible' as const : 'strict' as const);

  if (home && away) {
    await repo.patchLobbySettings(lobbyId, {
      red_team_id: home,
      blue_team_id: away,
      draft_team_mode: true,
      players_per_side,
      lineup_mode,
    });
    return {
      draft_team_mode: true as const,
      red_team_id: home,
      blue_team_id: away,
      players_per_side,
      lineup_mode,
    };
  }
  await repo.patchLobbySettings(lobbyId, {
    draft_team_mode: false,
    players_per_side,
    lineup_mode,
  });
  return {
    draft_team_mode: false as const,
    players_per_side,
    lineup_mode,
  };
}

export async function patchLobbyDraftSides(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  sides: { red_team_id: number; blue_team_id: number },
  actor_id?: string,
) {
  const lobby = await repo.getLobby(lobbyId);
  if (!lobby) throw DomainError.notFound('Lobby not found');
  const prev = lobby.settings && typeof lobby.settings === 'object'
    ? lobby.settings as Record<string, unknown>
    : {};
  const patch = {
    red_team_id: sides.red_team_id,
    blue_team_id: sides.blue_team_id,
    draft_team_mode: true,
  };
  await repo.patchLobbySettings(lobbyId, patch);
  await audit({
    actor_id,
    action: 'match.draft.sides',
    entityType: 'lobby',
    entityId: String(lobbyId),
    after: { ...prev, ...patch },
    metadata: { room: `lobby:${lobbyId}`, lobby_id: lobbyId },
  });
  return { lobby_id: lobbyId, ...sides, draft_team_mode: true as const };
}

/** Flip draft mode (e.g. auto → manual when staff disables autoreferee). */
export async function setLobbyDraftMode(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  mode: DraftMode,
  actor_id?: string,
) {
  const { match, lobby, draft } = await loadMatchDraft(repo, lobbyId);
  if (!draft) return { lobby_id: lobbyId, mode, changed: false as const };
  if (draft.mode === mode) return { lobby_id: lobbyId, mode, changed: false as const };
  const next = { ...draft, mode };
  const persisted = await persistDraft(
    repo,
    audit,
    match,
    next,
    'match.draft.mode',
    actor_id,
    lobbyId,
    typeof lobby.edition_id === 'number' ? lobby.edition_id : undefined,
  );
  return { ...persisted, mode, changed: true as const };
}

export async function startLobbyDraft(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  input: {
    mode: DraftMode;
    mappool_id?: number;
    rules?: Partial<DraftRules>;
    locks?: DraftLocks;
    allowAuto?: boolean;
  },
  actor_id?: string,
) {
  // Auto-referee is available to every edition; `allowAuto` is kept for
  // backwards-compatible callers and no longer gates the mode.
  const { match, lobby } = await loadMatchDraft(repo, lobbyId);
  const colors = await syncLobbyDraftTeamColors(
    repo,
    lobbyId,
    match as { home_team_id?: unknown; away_team_id?: unknown },
    lobby as { settings?: unknown },
    {
      playersPerSide: input.rules?.playersPerSide,
      lineupMode: input.rules?.lineupMode,
    },
  );
  const draft = ruled(() => createMatchDraft({
    mode: input.mode,
    mappool_id: input.mappool_id,
    rules: input.rules,
    locks: input.locks,
  }));
  const persisted = await persistDraft(
    repo,
    audit,
    match,
    draft,
    'match.draft.start',
    actor_id,
    lobbyId,
    typeof lobby.edition_id === 'number' ? lobby.edition_id : undefined,
  );
  return { ...persisted, team_colors: colors };
}

export async function rollLobbyDraft(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  rolls: { red: number; blue: number },
  actor_id?: string,
) {
  const { match, draft, lobby } = await loadMatchDraft(repo, lobbyId);
  if (!draft) throw DomainError.conflict('Draft not started');
  const next = ruled(() => applyRoll(draft, rolls.red, rolls.blue));
  return persistDraft(
    repo,
    audit,
    match,
    next,
    'match.draft.roll',
    actor_id,
    lobbyId,
    typeof lobby.edition_id === 'number' ? lobby.edition_id : undefined,
  );
}

export async function chooseLobbyDraft(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  choice: RollChoice,
  actor_id?: string,
) {
  const { match, draft, lobby } = await loadMatchDraft(repo, lobbyId);
  if (!draft) throw DomainError.conflict('Draft not started');
  const next = ruled(() => applyRollChoice(draft, choice));
  return persistDraft(
    repo,
    audit,
    match,
    next,
    'match.draft.choice',
    actor_id,
    lobbyId,
    typeof lobby.edition_id === 'number' ? lobby.edition_id : undefined,
  );
}

export async function draftLobbyAction(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  action: { type: 'protect' | 'ban' | 'pick'; side: DraftSide; beatmap_id: number; slot?: string },
  actor_id?: string,
) {
  const { match, draft, lobby } = await loadMatchDraft(repo, lobbyId);
  if (!draft) throw DomainError.conflict('Draft not started');
  const next = ruled(() => applyDraftAction(draft, action));
  return persistDraft(
    repo,
    audit,
    match,
    next,
    `match.draft.${action.type}`,
    actor_id,
    lobbyId,
    typeof lobby.edition_id === 'number' ? lobby.edition_id : undefined,
  );
}

export async function draftPlayResult(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  winner: DraftSide,
  actor_id?: string,
) {
  const { match, draft, lobby } = await loadMatchDraft(repo, lobbyId);
  if (!draft) throw DomainError.conflict('Draft not started');
  const next = ruled(() => applyPlayResult(draft, winner));
  return persistDraft(
    repo,
    audit,
    match,
    next,
    'match.draft.play',
    actor_id,
    lobbyId,
    typeof lobby.edition_id === 'number' ? lobby.edition_id : undefined,
  );
}

export async function undoLobbyDraft(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  actor_id?: string,
) {
  const { match, draft, lobby } = await loadMatchDraft(repo, lobbyId);
  if (!draft) throw DomainError.conflict('Draft not started');
  const next = ruled(() => undoLastDraftAction(draft));
  return persistDraft(
    repo,
    audit,
    match,
    next,
    'match.draft.undo',
    actor_id,
    lobbyId,
    typeof lobby.edition_id === 'number' ? lobby.edition_id : undefined,
  );
}

/** Manual omit of the active protect/ban/pick (timer expired with no response). */
export async function skipLobbyDraftStep(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  actor_id?: string,
) {
  const { match, draft, lobby } = await loadMatchDraft(repo, lobbyId);
  if (!draft) throw DomainError.conflict('Draft not started');
  const next = ruled(() => skipActiveDraftStep(draft));
  return persistDraft(
    repo,
    audit,
    match,
    next,
    'match.draft.skip',
    actor_id,
    lobbyId,
    typeof lobby.edition_id === 'number' ? lobby.edition_id : undefined,
  );
}

export async function patchLobbyDraftScore(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  score: { red: number; blue: number },
  actor_id?: string,
) {
  const { match, draft, lobby } = await loadMatchDraft(repo, lobbyId);
  if (!draft) throw DomainError.conflict('Draft not started');
  const next = { ...draft, score };
  return persistDraft(
    repo,
    audit,
    match,
    next,
    'match.draft.score',
    actor_id,
    lobbyId,
    typeof lobby.edition_id === 'number' ? lobby.edition_id : undefined,
  );
}

export async function appendLobbyMpId(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  mpId: string,
  actor_id?: string,
) {
  const { match, draft, lobby } = await loadMatchDraft(repo, lobbyId);
  const base = draft ?? ruled(() => createMatchDraft({ mode: 'manual' }));
  const next = { ...base, mpIds: [...new Set([...base.mpIds, mpId])] };
  const mpUrl = `https://osu.ppy.sh/mp/${mpId}`;
  const settings = {
    osuLobbyId: mpId,
    osuLobbyUrl: mpUrl,
    /** Canonical MP link for dashboard / staff lookup */
    mp_url: mpUrl,
  };
  await repo.patchLobby(lobbyId, { externalId: mpId });
  await repo.patchLobbySettings(lobbyId, settings);
  return persistDraft(
    repo,
    audit,
    match,
    next,
    'match.draft.mp',
    actor_id,
    lobbyId,
    typeof lobby.edition_id === 'number' ? lobby.edition_id : undefined,
  );
}
