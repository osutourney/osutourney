/**
 * What is known about a match once it is drafted and played: the data behind the results message,
 * whatever draws it. Nothing unknown is filled in.
 */
import { draftLog, type DraftLogType } from './draft-log.js';
import type { DraftScore, DraftSide, NodeDraft } from './node-draft.js';

export type ReportMapInfo = { slot?: string };

export type ReportGame = {
  /** Pool row of the map, as the draft names it. */
  beatmapId?: number;
  slot?: string;
  red?: number;
  blue?: number;
};

export type StaffRole = 'referee' | 'streamer' | 'caster';

export type ReportStaff = {
  role: StaffRole;
  /** Absent for the autoreferee. */
  name?: string;
  avatarUrl?: string | null;
  auto?: boolean;
};

export type MatchReportInput = {
  /** Tournament and edition, e.g. `6DMBT #2`. */
  title?: string;
  stage?: string;
  /** Edition match index (bracket `#N`), never a database id. */
  number?: string | number;
  /** Home plays red. */
  home: string;
  away: string;
  /** The score to show; the one of the draft when absent. */
  score?: DraftScore;
  /** The series is over; the draft says so when absent. */
  finished?: boolean;
  bestOf?: number;
  /** The match page. */
  url?: string;
  mpLink?: string;
  streams?: readonly string[];
  vods?: readonly string[];
  draft?: NodeDraft | null;
  mapOf?: (entry: { beatmap_id?: number; slot?: string }) => ReportMapInfo | undefined;
  /** Scores of the maps played. */
  games?: readonly ReportGame[];
  staff?: readonly ReportStaff[];
  /** The best individual score of the match. */
  topScore?: { player: string; score: number; slot?: string };
};

export type ReportRow = {
  action: DraftLogType;
  side?: DraftSide;
  slot: string;
  red?: number;
  blue?: number;
  winner?: DraftSide;
  difference?: number;
  /** The series score after this map. */
  running?: DraftScore;
};

export type MatchReport = {
  title: string;
  stage: string;
  number: string;
  names: Record<DraftSide, string>;
  /** Absent while nothing was played. */
  score?: DraftScore;
  bestOf?: number;
  winner?: DraftSide;
  url?: string;
  mpLink?: string;
  streams: string[];
  vods: string[];
  rows: ReportRow[];
  closest?: { slot: string; difference: number };
  topScore?: MatchReportInput['topScore'];
  staff: ReportStaff[];
};

const collapse = (line: string | undefined) => (line ?? '').replace(/\s+/g, ' ').trim();

const winnerOfGame = (game: ReportGame): DraftSide | undefined => {
  if (game.red === undefined || game.blue === undefined || game.red === game.blue) return undefined;
  return game.red > game.blue ? 'red' : 'blue';
};

const leaderOf = (score: DraftScore): DraftSide | undefined => {
  if (score.red === score.blue) return undefined;
  return score.red > score.blue ? 'red' : 'blue';
};

function reportRows(input: MatchReportInput): ReportRow[] {
  const games = input.games ?? [];
  const slotOf = (entry: { beatmap_id?: number; slot?: string }) =>
    entry.slot || input.mapOf?.(entry)?.slot || '';
  const gameOf = (beatmapId: number | undefined, slot: string) =>
    games.find((game) => beatmapId !== undefined && game.beatmapId === beatmapId) ??
    games.find((game) => slot !== '' && game.slot === slot);

  const drafted = input.draft
    ? draftLog(input.draft).sections
      .flatMap((section) => section.rows)
      .sort((a, b) => a.key - b.key)
      .flatMap((row) => {
        if (row.type !== 'tiebreaker' && row.index === undefined) return [];
        if (row.type === 'tiebreaker' && row.state !== 'done' && !row.awaitingResult) return [];
        const slot = slotOf(row);
        const played = row.type === 'pick' || row.type === 'tiebreaker';
        const game = played ? gameOf(row.beatmap_id, slot) : undefined;
        const winner = played ? row.winner ?? (game && winnerOfGame(game)) : undefined;
        // A tiebreaker nobody has played yet says nothing.
        if (row.type === 'tiebreaker' && !winner) return [];
        return [{ action: row.type, side: row.side, slot, game, winner }];
      })
    : [];
  // Scores imported into a match that was never drafted.
  const imported = input.draft ? [] : games.map((game) => ({
    action: 'pick' as const, side: undefined, slot: game.slot ?? '', game, winner: winnerOfGame(game),
  }));

  const running: DraftScore = { red: 0, blue: 0 };
  return [...drafted, ...imported].map(({ game, winner, ...row }): ReportRow => {
    const scored = game?.red !== undefined && game.blue !== undefined;
    if (winner) running[winner] += 1;
    return {
      ...row,
      red: game?.red,
      blue: game?.blue,
      winner,
      difference: scored ? Math.abs(game.red! - game.blue!) : undefined,
      running: winner ? { ...running } : undefined,
    };
  });
}

export function matchReport(input: MatchReportInput): MatchReport {
  const rows = reportRows(input);
  const counted = rows.filter((row) => row.running).at(-1)?.running;
  const score = input.score ?? input.draft?.score ?? counted;
  const finished = input.finished ?? (input.draft ? input.draft.status === 'finished' : Boolean(score));
  const closest = rows
    .filter((row) => row.difference !== undefined && row.slot)
    .sort((a, b) => a.difference! - b.difference!)[0];
  return {
    title: collapse(input.title),
    stage: collapse(input.stage),
    number: input.number == null ? '' : String(input.number).trim(),
    names: { red: collapse(input.home), blue: collapse(input.away) },
    score,
    bestOf: input.bestOf ?? input.draft?.rules.bestOf,
    winner: finished && score ? leaderOf(score) : undefined,
    url: input.url,
    mpLink: input.mpLink,
    streams: [...(input.streams ?? [])],
    vods: [...(input.vods ?? [])],
    rows,
    closest: closest ? { slot: closest.slot, difference: closest.difference! } : undefined,
    topScore: input.topScore,
    staff: [...(input.staff ?? [])],
  };
}
