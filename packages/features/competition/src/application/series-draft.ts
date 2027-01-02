import type { AuditWriter } from '@osutourney/audit';
import type { BracketNode, BracketRepository, CompetitionRepository, Entity } from '../domain/index.js';
import {
  applyDraftAction,
  applyDraftEdit,
  applyRoll,
  applyRollChoice,
  asObject,
  createMatchDraft,
  setTiebreakerBeatmap,
  skipPlaySteps,
  type DraftEdit,
  type DraftLocks,
  type DraftRules,
  type DraftSide,
  type MatchDraft,
  type RollChoice,
} from '../domain/match-draft.js';
import {
  resolveSeries,
  seriesMapsFromDraft,
  undoSeriesAction,
  withSuggestedWinners,
  type SeriesMapResult,
  type SeriesState,
} from '../domain/series.js';
import { advanceBracketNode } from './rounds-brackets.js';
import { DomainError } from '@osutourney/domain-kit';
import { ruled } from './draft-rules.js';
import { readLobbySettings } from '@osutourney/contracts/lobby-settings';

const SERIES_KEY = 'series_draft';

/** One shared draft per async bracket node, stored in `bracket_nodes.state.series_draft`. */
export type SeriesDraftRecord = {
  draft: MatchDraft;
  results: SeriesMapResult[];
  finalizedAt?: string;
};

export type SeriesDraftView = {
  node_id: number;
  mode: string;
  home_team_id?: number;
  away_team_id?: number;
  series: SeriesDraftRecord | null;
  state: SeriesState | null;
};

type Deps = { brackets: BracketRepository; audit: AuditWriter };
type ScoreDeps = Deps & { competition: CompetitionRepository };

const numberOf = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

async function loadNode(brackets: BracketRepository, nodeId: number) {
  const node = await brackets.getNode(nodeId);
  if (!node) throw DomainError.notFound('Bracket node not found');
  return node;
}

function readSeries(node: BracketNode): SeriesDraftRecord | undefined {
  const raw = node.state[SERIES_KEY];
  if (!raw || typeof raw !== 'object') return undefined;
  const record = raw as Partial<SeriesDraftRecord>;
  if (!record.draft) return undefined;
  return { draft: record.draft, results: record.results ?? [], finalizedAt: record.finalizedAt };
}

function requireSeries(node: BracketNode) {
  const series = readSeries(node);
  if (!series) throw DomainError.conflict('The series draft has not been started');
  return series;
}

function assertEditable(series: SeriesDraftRecord) {
  if (series.finalizedAt) throw DomainError.conflict('The series is already finalized');
}

function computeState(series: SeriesDraftRecord): SeriesState {
  return resolveSeries({
    maps: seriesMapsFromDraft(series.draft),
    results: series.results,
    firstTo: series.draft.rules.firstTo,
  });
}

function toView(node: BracketNode, series: SeriesDraftRecord | undefined): SeriesDraftView {
  return {
    node_id: node.id,
    mode: typeof node.state.mode === 'string' ? node.state.mode : 'sync',
    home_team_id: numberOf(node.state.home_team_id),
    away_team_id: numberOf(node.state.away_team_id),
    series: series ?? null,
    state: series ? computeState(series) : null,
  };
}

async function persist(
  { brackets, audit }: Deps,
  node: BracketNode,
  series: SeriesDraftRecord,
  action: string,
  actor?: string,
) {
  const updated = await brackets.updateNodeState(node.id, { [SERIES_KEY]: series });
  await audit({
    actor_id: actor,
    action,
    entityType: 'bracket-node',
    entityId: String(node.id),
    after: { series },
    metadata: { room: `bracket-node:${node.id}`, bracket_node_id: node.id },
  });
  return toView(updated ?? node, series);
}

export async function getSeriesDraft(brackets: BracketRepository, nodeId: number) {
  const node = await loadNode(brackets, nodeId);
  return toView(node, readSeries(node));
}

export async function startSeriesDraft(
  deps: Deps,
  nodeId: number,
  input: { mappool_id?: number; rules?: Partial<DraftRules>; locks?: DraftLocks },
  actor?: string,
) {
  const node = await loadNode(deps.brackets, nodeId);
  if (node.state.mode !== 'async') throw DomainError.conflict('A series draft is only used by async bracket nodes');
  if (!numberOf(node.state.home_team_id) || !numberOf(node.state.away_team_id)) {
    throw DomainError.conflict('Both teams must be assigned before drafting the series');
  }
  const current = readSeries(node);
  if (current?.finalizedAt) throw DomainError.conflict('The series is already finalized');
  const draft = ruled(() => createMatchDraft({
    mode: 'manual',
    mappool_id: input.mappool_id,
    rules: { firstPick: 'roll', ...input.rules },
    locks: input.locks,
  }));
  return persist(deps, node, { draft, results: [] }, 'series.draft.start', actor);
}

async function mutateDraft(
  deps: Deps,
  nodeId: number,
  action: string,
  change: (series: SeriesDraftRecord) => SeriesDraftRecord,
  actor?: string,
) {
  const node = await loadNode(deps.brackets, nodeId);
  const series = requireSeries(node);
  assertEditable(series);
  return persist(deps, node, change(series), action, actor);
}

export const rollSeriesDraft = (deps: Deps, nodeId: number, roll: { red: number; blue: number }, actor?: string) =>
  mutateDraft(deps, nodeId, 'series.draft.roll', (series) => ({
    ...series,
    draft: skipPlaySteps(ruled(() => applyRoll(series.draft, roll.red, roll.blue))),
  }), actor);

export const chooseSeriesDraft = (deps: Deps, nodeId: number, choice: RollChoice, actor?: string) =>
  mutateDraft(deps, nodeId, 'series.draft.choice', (series) => ({
    ...series,
    draft: skipPlaySteps(ruled(() => applyRollChoice(series.draft, choice))),
  }), actor);

export type SeriesDraftAction = {
  type: 'protect' | 'ban' | 'pick';
  side: DraftSide;
  beatmap_id: number;
  slot?: string;
};

export const applySeriesDraftAction = (deps: Deps, nodeId: number, action: SeriesDraftAction, actor?: string) =>
  mutateDraft(deps, nodeId, `series.draft.${action.type}`, (series) => ({
    ...series,
    draft: skipPlaySteps(ruled(() => applyDraftAction(series.draft, action))),
  }), actor);

export const editSeriesDraft = (deps: Deps, nodeId: number, edit: DraftEdit, actor?: string) =>
  mutateDraft(deps, nodeId, 'series.draft.edit', (series) => ({
    ...series,
    // Series winners are confirmed per map, not in the draft.
    draft: ruled(() => applyDraftEdit(series.draft, { ...edit, winner: undefined })),
  }), actor);

export const setSeriesTiebreaker = (deps: Deps, nodeId: number, beatmapId: number, actor?: string) =>
  mutateDraft(deps, nodeId, 'series.draft.tiebreaker', (series) => ({
    ...series,
    draft: setTiebreakerBeatmap(series.draft, beatmapId),
  }), actor);

export const undoSeriesDraft = (deps: Deps, nodeId: number, actor?: string) =>
  mutateDraft(deps, nodeId, 'series.draft.undo', (series) => {
    const draft = undoSeriesAction(series.draft);
    const playable = seriesMapsFromDraft(draft).filter((map) => map.beatmap_id !== undefined).length;
    return { ...series, draft, results: series.results.filter((row) => row.index < playable) };
  }, actor);

/** Which side of the shared draft a lobby plays for (`home` = red, `away` = blue). */
export function lobbySide(lobby: Entity): DraftSide | undefined {
  const playing = readLobbySettings(lobby.settings).playing_side;
  // Same normalization as the dual-lobby gate: legacy `blue` meant the home lobby.
  if (playing === 'home' || playing === 'blue') return 'red';
  if (playing === 'away' || playing === 'red') return 'blue';
  return undefined;
}

/** Sum of the scores a lobby recorded for one map, preferring the rows of the lobby's own team. */
function lobbyMapScore(rows: Entity[], index: number, teamId: number | undefined) {
  const forMap = rows.filter((row) => row.index === index);
  if (forMap.length === 0) return undefined;
  const own = teamId === undefined ? [] : forMap.filter((row) => row.team_id === teamId);
  const used = own.length > 0 ? own : forMap;
  return used.reduce((total, row) => total + (numberOf(row.score) ?? 0), 0);
}

/**
 * Reads the scores each team made in its own lobby and suggests the winner of every map. A
 * suggestion never overrides a winner the referee already confirmed by hand.
 */
export async function importSeriesScores({ competition, brackets, audit }: ScoreDeps, nodeId: number, actor?: string) {
  const node = await loadNode(brackets, nodeId);
  const series = requireSeries(node);
  assertEditable(series);
  const teamBySide: Record<DraftSide, number | undefined> = {
    red: numberOf(node.state.home_team_id),
    blue: numberOf(node.state.away_team_id),
  };
  const maps = seriesMapsFromDraft(series.draft).filter((map) => map.beatmap_id !== undefined);
  const scoresBySide = new Map<DraftSide, Entity[]>();

  for (const lobby of await competition.listLobbiesByBracketNode(nodeId)) {
    const side = lobbySide(lobby);
    const lobbyId = numberOf(lobby.id);
    if (!side || lobbyId === undefined) continue;
    const match = await competition.getMatchByLobby(lobbyId);
    const matchId = numberOf(match?.id);
    if (matchId === undefined) continue;
    scoresBySide.set(side, await competition.listMatchScores(matchId));
  }

  const byIndex = new Map(series.results.map((row) => [row.index, row]));
  const merged: SeriesMapResult[] = maps.map((map) => {
    const previous = byIndex.get(map.index) ?? { index: map.index };
    const scores = { ...previous.scores };
    for (const side of ['red', 'blue'] as const) {
      const rows = scoresBySide.get(side);
      const value = rows ? lobbyMapScore(rows, map.index, teamBySide[side]) : undefined;
      if (value !== undefined) scores[side] = value;
    }
    return { ...previous, scores };
  });
  const results = withSuggestedWinners(merged);
  return persist({ brackets, audit }, node, { ...series, results }, 'series.scores.import', actor);
}

/** Referee confirms (or overrides) the winner of a map; `null` goes back to the suggestion. */
export const confirmSeriesMapWinner = (
  deps: Deps,
  nodeId: number,
  input: { index: number; winner: DraftSide | null },
  actor?: string,
) =>
  mutateDraft(deps, nodeId, 'series.map.confirm', (series) => {
    const known = seriesMapsFromDraft(series.draft).some(
      (map) => map.index === input.index && map.beatmap_id !== undefined,
    );
    if (!known) throw DomainError.invalid('That map is not part of the series yet');
    const previous = series.results.find((row) => row.index === input.index) ?? { index: input.index };
    const rest = series.results.filter((row) => row.index !== input.index);
    const { winner: _winner, source: _source, ...kept } = previous;
    const next: SeriesMapResult = input.winner
      ? { ...kept, winner: input.winner, source: 'manual' }
      : kept;
    return { ...series, results: withSuggestedWinners([...rest, next]).sort((a, b) => a.index - b.index) };
  }, actor);

/**
 * Closes the series: sets the match result of both lobbies from the maps that count, marks every
 * score row with `countsForMatch` (all rows still count for stats) and advances the bracket node.
 */
export async function finalizeSeries({ competition, brackets, audit }: ScoreDeps, nodeId: number, actor?: string) {
  const node = await loadNode(brackets, nodeId);
  const series = requireSeries(node);
  assertEditable(series);
  if (node.state.winner_team_id) throw DomainError.conflict('Bracket node already has a winner');
  const state = computeState(series);
  if (state.status !== 'finished' || !state.winner) {
    throw DomainError.conflict('The series has no winner yet: confirm the result of every map first');
  }
  const home = numberOf(node.state.home_team_id);
  const away = numberOf(node.state.away_team_id);
  const winnerTeamId = state.winner === 'red' ? home : away;
  if (!home || !away || !winnerTeamId) throw DomainError.conflict('Both teams must be assigned before finalizing');
  const sideOfTeam = (teamId: unknown): DraftSide | undefined => {
    if (teamId === home) return 'red';
    return teamId === away ? 'blue' : undefined;
  };
  const outcomes = new Map(state.maps.map((map) => [map.index, map]));
  const endedAt = new Date();

  for (const lobby of await competition.listLobbiesByBracketNode(nodeId)) {
    const lobbyId = numberOf(lobby.id);
    const match = lobbyId === undefined ? undefined : await competition.getMatchByLobby(lobbyId);
    const matchId = numberOf(match?.id);
    if (matchId === undefined) continue;
    const lobbySideValue = lobbySide(lobby);

    for (const row of await competition.listMatchScores(matchId)) {
      const index = numberOf(row.index);
      const outcome = index === undefined ? undefined : outcomes.get(index);
      if (index === undefined || !outcome) continue;
      const side = sideOfTeam(row.team_id) ?? lobbySideValue;
      await competition.upsertMatchScore({
        match_id: matchId,
        beatmap_id: numberOf(row.beatmap_id) ?? null,
        index,
        team_id: numberOf(row.team_id) ?? null,
        score: numberOf(row.score) ?? 0,
        mods: Array.isArray(row.mods) ? row.mods : [],
        won: outcome.winner !== undefined && outcome.winner === side,
        details: { ...asObject(row.details), countsForMatch: outcome.countsForMatch },
      });
    }
    for (const row of await competition.listTeamScores(matchId)) {
      const teamId = numberOf(row.team_id);
      if (teamId === undefined) continue;
      await competition.upsertTeamScore({
        match_id: matchId,
        team_id: teamId,
        score: numberOf(row.score) ?? 0,
        won: teamId === winnerTeamId,
        details: asObject(row.details),
      });
    }
    await competition.patchMatch(matchId, {
      status: 'completed',
      winner_team_id: winnerTeamId,
      endedAt,
      result: {
        ...asObject(match?.result),
        home_score: state.score.red,
        away_score: state.score.blue,
        series: { node_id: nodeId, winner: state.winner },
      },
    });
  }

  const finalized: SeriesDraftRecord = { ...series, finalizedAt: endedAt.toISOString() };
  const view = await persist({ brackets, audit }, node, finalized, 'series.finalize', actor);
  await advanceBracketNode(brackets, audit, nodeId, winnerTeamId, actor);
  return view;
}
