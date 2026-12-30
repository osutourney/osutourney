export type StarSummary = {
  count: number;
  average: number | null;
  min: number | null;
  max: number | null;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Average and range of star ratings; unknown ratings are ignored. */
export function summarizeStars(values: ReadonlyArray<number | null | undefined>): StarSummary {
  const stars = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (stars.length === 0) return { count: 0, average: null, min: null, max: null };
  const total = stars.reduce((sum, v) => sum + v, 0);
  return {
    count: stars.length,
    average: round2(total / stars.length),
    min: round2(Math.min(...stars)),
    max: round2(Math.max(...stars)),
  };
}

export type RecordMatch = {
  round_id: number | null;
  home_team_id: number | null;
  away_team_id: number | null;
  winner_team_id: number | null;
  status: string;
};

export type RecordRound = { id: number; index: number; name: string };

export type TeamRecord = {
  team_id: number;
  wins: number;
  losses: number;
  /** Latest round (by index) the team has a match in. */
  currentRound: { id: number; name: string } | null;
};

const FINISHED = new Set(['completed', 'finished']);

/** Win-loss record and current round per team, from the edition's matches. */
export function computeTeamRecords(
  matchRows: readonly RecordMatch[],
  roundRows: readonly RecordRound[],
): TeamRecord[] {
  const roundById = new Map(roundRows.map((round) => [round.id, round]));
  const records = new Map<number, TeamRecord & { roundIndex: number }>();

  const recordFor = (teamId: number) => {
    const existing = records.get(teamId);
    if (existing) return existing;
    const created = { team_id: teamId, wins: 0, losses: 0, currentRound: null, roundIndex: -1 };
    records.set(teamId, created);
    return created;
  };

  for (const match of matchRows) {
    const teams = [match.home_team_id, match.away_team_id].filter((id): id is number => id != null);
    const round = match.round_id == null ? undefined : roundById.get(match.round_id);
    for (const teamId of teams) {
      const record = recordFor(teamId);
      if (round && round.index > record.roundIndex) {
        record.roundIndex = round.index;
        record.currentRound = { id: round.id, name: round.name };
      }
      if (!FINISHED.has(match.status) || match.winner_team_id == null) continue;
      if (match.winner_team_id === teamId) record.wins += 1;
      else record.losses += 1;
    }
  }

  return [...records.values()].map(({ roundIndex: _roundIndex, ...record }) => record);
}
