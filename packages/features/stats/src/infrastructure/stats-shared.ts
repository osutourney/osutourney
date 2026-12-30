import { DomainError } from '@osutourney/domain-kit';
import { type RoundStatsVisibility } from '@osutourney/contracts/competition';
import { matchScores } from '@osutourney/database/competition';
import { phases } from '@osutourney/database/edition';
import { divisions } from '@osutourney/database/tournament';
import { eq, or, sql } from 'drizzle-orm';
import { type DraftActionSource } from '../domain/draft-stats.js';

/** A played map has one row per team. */
export const timesPlayed = sql<number>`count(distinct (${matchScores.match_id}, ${matchScores.index})) filter (where ${matchScores.id} is not null)`;

export function roundsForEdition(editionId: number) {
  return or(eq(divisions.edition_id, editionId), eq(phases.edition_id, editionId));
}

export type SiteRoundStatsMeta = {
  id: number;
  name: string;
  index: number;
  divisionId: number | null;
  statsVisibility: RoundStatsVisibility;
  visible: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
};

/** Private and missing rounds are both reported as 404 so visibility never leaks. */
export class SiteStatsVisibilityError extends DomainError {
  constructor(message: string, code: 'ROUND_NOT_FOUND' | 'ROUND_PRIVATE' = 'ROUND_PRIVATE') {
    super(message, 'not_found', code);
    this.name = 'SiteStatsVisibilityError';
  }
}

export type HeadToHeadMatch = {
  id?: number;
  home_team_id: number | null;
  away_team_id: number | null;
  winner_team_id: number | null;
};

export function countHeadToHeadWins(rows: HeadToHeadMatch[], teamA: number, teamB: number) {
  const result = rows.reduce((result, row) => {
    if (row.winner_team_id === teamA) result.teamAWins += 1;
    if (row.winner_team_id === teamB) result.teamBWins += 1;
    if (!row.winner_team_id) result.draws += 1;
    result.matches += 1;
    return result;
  }, { teamA, teamB, teamAWins: 0, teamBWins: 0, draws: 0, matches: 0 });
  return { ...result, recentMatchIds: rows.flatMap((row) => row.id ? [row.id] : []).slice(0, 5) };
}

export type QualifierSeedRow = {
  id: string;
  rank: number;
  seed: number | null;
  score: number;
  advances: boolean;
  provisional: boolean;
  team_id: number | null;
  team_name: string | null;
  player_id: number | null;
  osu_id: string | null;
  username: string | null;
  maps_played: number;
  round_id: number;
  round_name: string;
  top_n: number | null;
};

export type QualifierSeedsResponse = {
  edition_id: number;
  round_id: number | null;
  /** `closed`: staff ended the round without waiting for every team. */
  rounds: Array<{ id: number; name: string; has_results: boolean; final: boolean; closed: boolean }>;
  rows: QualifierSeedRow[];
};

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function numeric(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function textValue(value: unknown): string | null {
  if (typeof value === 'string' && value.trim() !== '') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

export function isQualifierSettings(settings: Record<string, unknown>) {
  return settings.format === 'qualifier' || settings.code === 'qualifiers' || settings.type === 'qualifiers';
}

export type DraftMatchRow = { round_id: number | null; status: string; result: unknown; bracket_node_id: number | null };

export const draftOf = (value: unknown): DraftActionSource | null => {
  const draft = asRecord(value);
  if (Object.keys(draft).length === 0) return null;
  const list = (entry: unknown) => (Array.isArray(entry) ? entry as DraftActionSource['picks'] : []);
  return { round_id: null, picks: list(draft.picks), bans: list(draft.bans), protects: list(draft.protects) };
};

/** One draft per async node (series draft) or per sync match; fully forfeited matches are skipped. */
export function collectDraftSources(
  matchRows: readonly DraftMatchRow[],
  nodeRows: ReadonlyArray<{ id: number; state: unknown }>,
): DraftActionSource[] {
  const seriesByNode = new Map(nodeRows.flatMap((node) => {
    const draft = draftOf(asRecord(asRecord(node.state).series_draft).draft);
    return draft ? [[node.id, draft] as const] : [];
  }));
  const sources: DraftActionSource[] = [];
  const seenNodes = new Set<number>();
  for (const match of matchRows) {
    const forfeit = match.status === 'forfeit' || asRecord(match.result).forfeit === true;
    const node = match.bracket_node_id;
    const series = node == null ? undefined : seriesByNode.get(node);
    if (node != null && series) {
      const nodeMatches = matchRows.filter((row) => row.bracket_node_id === node);
      if (seenNodes.has(node)) continue;
      seenNodes.add(node);
      if (nodeMatches.every((row) => row.status === 'forfeit' || asRecord(row.result).forfeit === true)) continue;
      sources.push({ ...series, round_id: match.round_id });
      continue;
    }
    if (forfeit) continue;
    const own = draftOf(asRecord(match.result).draft);
    if (own) sources.push({ ...own, round_id: match.round_id });
  }
  return sources;
}
