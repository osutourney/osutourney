import type { AuditWriter } from '@osutourney/audit';
import type { ForfeitSide } from '@osutourney/contracts/competition';
import { DomainError } from '@osutourney/domain-kit';
import {
  asLobbySettings, canAdvanceDualLobbyGroup, lobbyBracketNodeId,
  type BracketNode, type BracketRepository, type CompetitionRepository, type Entity,
} from '../domain/index.js';
import { readDraftFromResult } from '../domain/match-draft.js';
import { advanceBracketNode, forfeitBracketNode } from './rounds-brackets.js';

type Score = { red: number; blue: number };
type SeriesOutcome = { winnerTeamId: number; score?: Score };

const intOf = (value: unknown): number | undefined =>
  (typeof value === 'number' && Number.isInteger(value) ? value : undefined);

/** Red and blue teams of a lobby. Red is the home side unless the lobby says otherwise. */
function lobbySides(lobby: Entity, match: Entity | undefined, node: BracketNode | undefined) {
  const settings = asLobbySettings(lobby.settings);
  return {
    red: intOf(settings.red_team_id) ?? intOf(match?.home_team_id) ?? intOf(node?.state.home_team_id),
    blue: intOf(settings.blue_team_id) ?? intOf(match?.away_team_id) ?? intOf(node?.state.away_team_id),
  };
}

/**
 * Winner of a played match: the first team to reach first-to, by the score of the draft or, when
 * nobody kept it, by the maps won. Without a first-to the team with more maps wins. An unfinished
 * or tied match has no winner: staff decide it on the bracket.
 */
export function resolvePlayedMatch(input: {
  red?: number;
  blue?: number;
  result: unknown;
  scores: readonly Entity[];
}): SeriesOutcome | undefined {
  const { red, blue } = input;
  if (red === undefined || blue === undefined || red === blue) return undefined;
  const draft = readDraftFromResult(input.result);
  const firstTo = intOf(draft?.rules?.firstTo);
  const kept = draft?.score;
  const outcome = (score: Score): SeriesOutcome | undefined => {
    if (score.red === score.blue || (firstTo && Math.max(score.red, score.blue) < firstTo)) return undefined;
    return { winnerTeamId: score.red > score.blue ? red : blue, score };
  };
  if (kept && kept.red + kept.blue > 0) return outcome({ red: kept.red, blue: kept.blue });

  const won: Score = { red: 0, blue: 0 };
  const winners = input.scores.filter((row) => row.won === true && asLobbySettings(row.details).countsForMatch !== false);
  // A map outside the pool is a warmup, and one that both teams "won" is a tie: neither gives a point.
  const inPool = winners.some((row) => row.beatmap_id != null);
  const rows = winners
    .filter((row) => (!inPool || row.beatmap_id != null)
      && !winners.some((other) => other !== row && other.index === row.index))
    .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0));
  for (const row of rows) {
    if (row.team_id === red) won.red += 1;
    else if (row.team_id === blue) won.blue += 1;
    if (firstTo && Math.max(won.red, won.blue) >= firstTo) break;
  }
  return outcome(won);
}

/** Writes the result of a node on its matches, so lists, standings and the public site show it. */
async function recordNodeMatches(
  competition: CompetitionRepository,
  nodeId: number,
  winnerTeamId: number,
  result: Record<string, unknown>,
) {
  for (const lobby of await competition.listLobbiesByBracketNode(nodeId)) {
    const match = typeof lobby.id === 'number' ? await competition.getMatchByLobby(lobby.id) : undefined;
    if (typeof match?.id !== 'number') continue;
    await competition.patchMatch(match.id, {
      status: 'completed',
      winner_team_id: winnerTeamId,
      endedAt: match.endedAt ?? new Date(),
      result: { ...asLobbySettings(match.result), ...result },
    });
  }
}

/** Staff pick the winner of a node by hand. */
export async function advanceNodeWithResult(
  competition: CompetitionRepository,
  brackets: BracketRepository,
  audit: AuditWriter,
  nodeId: number,
  winnerTeamId: number,
  actor?: string,
) {
  const advanced = await advanceBracketNode(brackets, audit, nodeId, winnerTeamId, actor);
  await recordNodeMatches(competition, nodeId, winnerTeamId, {});
  return advanced;
}

/** `side` is the forfeiting (losing) side. */
export async function forfeitNodeWithResult(
  competition: CompetitionRepository,
  brackets: BracketRepository,
  audit: AuditWriter,
  nodeId: number,
  side: ForfeitSide,
  actor?: string,
) {
  const advanced = await forfeitBracketNode(brackets, audit, nodeId, side, actor);
  const winnerTeamId = intOf((await brackets.getNode(nodeId))?.state.winner_team_id);
  if (winnerTeamId) await recordNodeMatches(competition, nodeId, winnerTeamId, { forfeit: true, side });
  return advanced;
}

/** A forfeit in a lobby also decides its bracket node, unless the node already has a winner. */
export async function forfeitLobbyNode(
  competition: CompetitionRepository,
  brackets: BracketRepository,
  audit: AuditWriter,
  lobby: Entity,
  match: Entity,
  winnerTeamId: number,
  actor?: string,
) {
  const nodeId = lobbyBracketNodeId(lobby, match);
  const node = nodeId ? await brackets.getNode(nodeId) : undefined;
  if (!node || node.state.winner_team_id) return;
  if (node.state.home_team_id !== winnerTeamId && node.state.away_team_id !== winnerTeamId) {
    throw DomainError.invalid('Winner must be a team in the bracket node');
  }
  const side = node.state.home_team_id === winnerTeamId ? 'away' : 'home';
  await forfeitNodeWithResult(competition, brackets, audit, node.id, side, actor);
}

/**
 * Decides the match of a lobby that is over and moves its bracket node on. It waits for the paired
 * lobbies, and for staff when the maps played do not give a winner.
 */
export async function settleLobbyResult(
  competition: CompetitionRepository,
  brackets: BracketRepository,
  audit: AuditWriter,
  lobbyId: number,
  actor?: string,
) {
  const lobby = await competition.getLobby(lobbyId);
  if (!lobby) throw DomainError.notFound('Lobby not found');
  if (typeof lobby.edition_id !== 'number') throw DomainError.conflict('Lobby has no edition');

  const editionLobbies = await competition.listLobbies(lobby.edition_id);
  const gate = canAdvanceDualLobbyGroup(
    editionLobbies.flatMap((row) => (typeof row.id === 'number'
      ? [{
          id: row.id,
          status: String(row.status ?? 'scheduled'),
          settings: asLobbySettings(row.settings),
        }]
      : [])),
    lobbyId,
  );
  if (!gate.ok) {
    return {
      advanced: false,
      waitingForLobbies: gate.waitingFor,
      waitingForAsync: gate.waitingForAsync ?? false,
      dualLobbyGroup: gate.group,
    };
  }

  const match = await competition.getMatchByLobby(lobbyId);
  const nodeId = lobbyBracketNodeId(lobby, match);
  // Qualifier / non-bracket lobby: `syncQualifierRounds` seeds the bracket once the whole round is final.
  if (!nodeId) return { advanced: false, qualifier: true };

  const node = await brackets.getNode(nodeId);
  const decided = intOf(node?.state.winner_team_id) ?? intOf(match?.winner_team_id);
  // Each lobby of a pair only knows its own team: those are decided by the series, never by one lobby.
  const outcome: SeriesOutcome | undefined = decided
    ? { winnerTeamId: decided }
    : match?.id && !gate.group
      ? resolvePlayedMatch({
          ...lobbySides(lobby, match, node),
          result: match.result,
          scores: await competition.listMatchScores(match.id),
        })
      : undefined;
  if (!node || !outcome) return { advanced: false, waitingForWinner: true, node };

  const advanced = await advanceBracketNode(brackets, audit, nodeId, outcome.winnerTeamId, actor);
  const homeIsRed = node.state.home_team_id === lobbySides(lobby, match, node).red;
  await recordNodeMatches(competition, nodeId, outcome.winnerTeamId, outcome.score
    ? {
        home_score: homeIsRed ? outcome.score.red : outcome.score.blue,
        away_score: homeIsRed ? outcome.score.blue : outcome.score.red,
      }
    : {});
  return { advanced: true, node: advanced };
}
