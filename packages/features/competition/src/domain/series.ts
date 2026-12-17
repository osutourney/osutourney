import { undoLastDraftAction, type DraftSide, type MatchDraft } from './match-draft.js';

/**
 * One map of a series, in play order. In an async series both lobbies play this same list.
 * `red` is the home team and `blue` the away team.
 */
export type SeriesMap = {
  index: number;
  tiebreaker: boolean;
  /** Side that picked the map (absent for the tiebreaker). */
  side?: DraftSide;
  beatmap_id?: number;
  slot?: string;
};

export type LobbyMapScores = { red?: number; blue?: number };

export type SeriesMapResult = {
  index: number;
  winner?: DraftSide;
  /** `auto` = suggested from the imported lobby scores, `manual` = set or overridden by the referee. */
  source?: 'auto' | 'manual';
  /** Score of each team in its own lobby (informative; every score still counts for stats). */
  scores?: LobbyMapScores;
};

export type SeriesMapOutcome = SeriesMap & {
  winner?: DraftSide;
  /** The winner of this map is known. */
  decided: boolean;
  /**
   * Counts for the match result (score and winner). A map played after the series was clinched, or a
   * tiebreaker that is not needed, does not: it is informative only and still counts for stats.
   */
  countsForMatch: boolean;
};

export type SeriesState = {
  score: { red: number; blue: number };
  winner?: DraftSide;
  /** `finished` once a team reaches first-to; `pending` while a result is missing. */
  status: 'pending' | 'finished';
  maps: SeriesMapOutcome[];
};

/** Maps of the draft in play order: each play step takes its pick; the tiebreaker is the last map. */
export function seriesMapsFromDraft(draft: MatchDraft): SeriesMap[] {
  const maps: SeriesMap[] = [];
  let pickCursor = 0;
  for (const step of draft.phases) {
    if (step.type === 'play') {
      const pick = draft.picks[pickCursor++];
      maps.push({
        index: maps.length, tiebreaker: false, side: pick?.side, beatmap_id: pick?.beatmap_id, slot: pick?.slot,
      });
    } else if (step.type === 'tiebreaker') {
      maps.push({
        index: maps.length, tiebreaker: true, beatmap_id: step.beatmap_id, slot: step.slot,
      });
    }
  }
  return maps;
}

/**
 * Resolves the match from the results of every map. Walks the maps in order: once a team reaches
 * `firstTo` the series is closed and later maps do not count; the tiebreaker only counts when both
 * teams are one map away (firstTo - 1 each). A map without a result stops the walk and leaves the
 * series pending: every later map is then unknown and does not count yet.
 */
export function resolveSeries(input: {
  maps: SeriesMap[];
  results: SeriesMapResult[];
  firstTo: number;
}): SeriesState {
  const byIndex = new Map(input.results.map((row) => [row.index, row]));
  const score = { red: 0, blue: 0 };
  let winner: DraftSide | undefined;
  let open = true;
  const maps: SeriesMapOutcome[] = [];

  for (const map of input.maps) {
    const result = byIndex.get(map.index);
    const tiedForTiebreaker = score.red === input.firstTo - 1 && score.blue === input.firstTo - 1;
    const needed = open && (!map.tiebreaker || tiedForTiebreaker);
    const decided = result?.winner !== undefined;
    maps.push({ ...map, winner: result?.winner, decided, countsForMatch: needed });
    if (!needed || !result?.winner) {
      if (needed && !decided) open = false;
      continue;
    }
    score[result.winner] += 1;
    if (score[result.winner] >= input.firstTo) {
      winner = result.winner;
      open = false;
    }
  }

  return { score, winner, status: winner ? 'finished' : 'pending', maps };
}

/**
 * Suggests who won a map played in two separate lobbies by comparing each team's score
 * (higher wins; accuracy and combo are also "higher is better"). A tie needs a human decision.
 */
export function suggestMapWinner(scores: LobbyMapScores): DraftSide | undefined {
  const { red, blue } = scores;
  if (red === undefined || blue === undefined) return undefined;
  if (red === blue) return undefined;
  return red > blue ? 'red' : 'blue';
}

/** Applies the suggestion unless the referee already decided that map by hand. */
export function withSuggestedWinners(results: SeriesMapResult[]): SeriesMapResult[] {
  return results.map((row) => {
    if (row.source === 'manual' && row.winner) return row;
    const suggested = row.scores ? suggestMapWinner(row.scores) : undefined;
    return suggested ? { ...row, winner: suggested, source: 'auto' as const } : row;
  });
}

const isPlayStep = (type: string) => type === 'play' || type === 'tiebreaker';

/**
 * Undoes the last protect/ban/pick of a series draft. Play steps were closed automatically after
 * each pick, so they are reopened together with the pick that preceded them.
 */
export function undoSeriesAction(draft: MatchDraft): MatchDraft {
  let next = draft;
  for (;;) {
    const last = [...next.phases].reverse().find((step) => step.status === 'done');
    if (!last || !isPlayStep(last.type)) break;
    next = undoLastDraftAction(next);
  }
  return undoLastDraftAction(next);
}