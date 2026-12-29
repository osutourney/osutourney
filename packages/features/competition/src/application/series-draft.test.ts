import { describe, expect, it, vi } from 'vitest';
import type { BracketNode, BracketRepository, CompetitionRepository, Entity } from '../domain/index.js';
import {
  applySeriesDraftAction,
  chooseSeriesDraft,
  confirmSeriesMapWinner,
  finalizeSeries,
  getSeriesDraft,
  importSeriesScores,
  rollSeriesDraft,
  setSeriesTiebreaker,
  startSeriesDraft,
  undoSeriesDraft,
} from './series-draft.js';

const RULES = { bestOf: 3, firstTo: 2, bansPerTeam: 0, protectsPerTeam: 0 };

function setup(state: Record<string, unknown> = {}) {
  let node: BracketNode = {
    id: 5,
    state: { mode: 'async', home_team_id: 1, away_team_id: 2, ...state },
  };
  const brackets = {
    getNode: vi.fn(async () => node),
    updateNodeState: vi.fn(async (_id: number, next: Record<string, unknown>) => {
      node = { ...node, state: { ...node.state, ...next } };
      return node;
    }),
  } as unknown as BracketRepository;
  const audit = vi.fn(async () => undefined);
  return { brackets, audit, deps: { brackets, audit }, node: () => node };
}

type Row = { index: number; team_id: number; score: number };

function scoredCompetition(home: Row[], away: Row[]) {
  const rowsByMatch: Record<number, Entity[]> = {
    10: home.map((row) => ({ ...row, beatmap_id: 100 + row.index, mods: [], details: {} })),
    11: away.map((row) => ({ ...row, beatmap_id: 100 + row.index, mods: [], details: {} })),
  };
  const upsertMatchScore = vi.fn(async () => ({}));
  const patchMatch = vi.fn(async () => ({}));
  const competition = {
    listLobbiesByBracketNode: vi.fn(async () => [
      { id: 1, settings: { playing_side: 'home' } },
      { id: 2, settings: { playing_side: 'away' } },
    ]),
    getMatchByLobby: vi.fn(async (lobbyId: number) => ({ id: lobbyId === 1 ? 10 : 11, result: {} })),
    listMatchScores: vi.fn(async (matchId: number) => rowsByMatch[matchId] ?? []),
    listTeamScores: vi.fn(async () => []),
    upsertMatchScore,
    upsertTeamScore: vi.fn(async () => ({})),
    patchMatch,
  } as unknown as CompetitionRepository;
  return { competition, upsertMatchScore, patchMatch };
}

async function draftSeries(env: ReturnType<typeof setup>) {
  await startSeriesDraft(env.deps, 5, { rules: RULES });
  await rollSeriesDraft(env.deps, 5, { red: 90, blue: 10 });
  await applySeriesDraftAction(env.deps, 5, { type: 'pick', side: 'red', beatmap_id: 100 });
  await applySeriesDraftAction(env.deps, 5, { type: 'pick', side: 'blue', beatmap_id: 101 });
  return setSeriesTiebreaker(env.deps, 5, 102);
}

describe('series draft', () => {
  it('only starts on async nodes with both teams', async () => {
    const sync = setup({ mode: 'sync' });
    await expect(startSeriesDraft(sync.deps, 5, {})).rejects.toThrow(/async/);
    const noTeams = setup({ away_team_id: undefined });
    await expect(startSeriesDraft(noTeams.deps, 5, {})).rejects.toThrow(/Both teams/);
  });

  it('builds the draft once and keeps it in the node state with an audit entry', async () => {
    const env = setup();
    const view = await draftSeries(env);
    expect(view.state?.maps.map((map) => map.beatmap_id)).toEqual([100, 101, 102]);
    expect(view.state?.maps[2]?.tiebreaker).toBe(true);
    expect(env.node().state.series_draft).toBeDefined();
    expect(env.audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'series.draft.pick' }));
  });

  it('lets the roll winner choose the order before anything is drafted', async () => {
    const env = setup();
    await startSeriesDraft(env.deps, 5, { rules: RULES });
    await rollSeriesDraft(env.deps, 5, { red: 90, blue: 10 });
    const view = await chooseSeriesDraft(env.deps, 5, 'second_pick');
    expect(view.series?.draft.phases.find((step) => step.type === 'pick')?.side).toBe('blue');
  });

  it('undoes a pick together with the play step that followed it', async () => {
    const env = setup();
    await draftSeries(env);
    const view = await undoSeriesDraft(env.deps, 5);
    expect(view.state?.maps.filter((map) => map.beatmap_id !== undefined && !map.tiebreaker)).toHaveLength(1);
  });

  it('suggests winners from both lobbies and keeps the series pending until all are decided', async () => {
    const env = setup();
    await draftSeries(env);
    const { competition } = scoredCompetition(
      [{ index: 0, team_id: 1, score: 500 }, { index: 1, team_id: 1, score: 300 }],
      [{ index: 0, team_id: 2, score: 400 }, { index: 1, team_id: 2, score: 350 }],
    );
    const view = await importSeriesScores({ ...env.deps, competition }, 5);
    expect(view.series?.results.map((row) => row.winner)).toEqual(['red', 'blue', undefined]);
    expect(view.state?.status).toBe('pending');
    await expect(finalizeSeries({ ...env.deps, competition }, 5)).rejects.toThrow(/no winner yet/);
  });

  it('keeps a manual confirmation over the suggestion and reverts it with null', async () => {
    const env = setup();
    await draftSeries(env);
    const { competition } = scoredCompetition(
      [{ index: 0, team_id: 1, score: 500 }],
      [{ index: 0, team_id: 2, score: 400 }],
    );
    await importSeriesScores({ ...env.deps, competition }, 5);
    const manual = await confirmSeriesMapWinner(env.deps, 5, { index: 0, winner: 'blue' });
    expect(manual.series?.results[0]).toMatchObject({ winner: 'blue', source: 'manual' });
    const again = await importSeriesScores({ ...env.deps, competition }, 5);
    expect(again.series?.results[0]?.winner).toBe('blue');
    const reverted = await confirmSeriesMapWinner(env.deps, 5, { index: 0, winner: null });
    expect(reverted.series?.results[0]).toMatchObject({ winner: 'red', source: 'auto' });
  });

  it('finalizes at first-to, marks the unneeded tiebreaker as informative and advances the node', async () => {
    const env = setup();
    await draftSeries(env);
    const { competition, upsertMatchScore, patchMatch } = scoredCompetition(
      [
        { index: 0, team_id: 1, score: 500 },
        { index: 1, team_id: 1, score: 500 },
        { index: 2, team_id: 1, score: 100 },
      ],
      [
        { index: 0, team_id: 2, score: 400 },
        { index: 1, team_id: 2, score: 400 },
        { index: 2, team_id: 2, score: 900 },
      ],
    );
    await importSeriesScores({ ...env.deps, competition }, 5);
    await finalizeSeries({ ...env.deps, competition }, 5);

    expect(patchMatch).toHaveBeenCalledWith(10, expect.objectContaining({
      winner_team_id: 1,
      result: expect.objectContaining({ home_score: 2, away_score: 0 }),
    }));
    // The tiebreaker was played but does not count for the match: score and map winner stay for stats.
    expect(upsertMatchScore).toHaveBeenCalledWith(expect.objectContaining({
      match_id: 11, index: 2, score: 900, won: true, details: { countsForMatch: false },
    }));
    expect(upsertMatchScore).toHaveBeenCalledWith(expect.objectContaining({
      match_id: 10, index: 0, won: true, details: { countsForMatch: true },
    }));
    expect(env.node().state.winner_team_id).toBe(1);
    expect((await getSeriesDraft(env.brackets, 5)).series?.finalizedAt).toBeDefined();
    await expect(rollSeriesDraft(env.deps, 5, { red: 1, blue: 2 })).rejects.toThrow(/finalized/);
  });

  it('counts the tiebreaker when both teams are one map away', async () => {
    const env = setup();
    await draftSeries(env);
    const { competition, upsertMatchScore } = scoredCompetition(
      [
        { index: 0, team_id: 1, score: 500 },
        { index: 1, team_id: 1, score: 300 },
        { index: 2, team_id: 1, score: 100 },
      ],
      [
        { index: 0, team_id: 2, score: 400 },
        { index: 1, team_id: 2, score: 350 },
        { index: 2, team_id: 2, score: 900 },
      ],
    );
    await importSeriesScores({ ...env.deps, competition }, 5);
    await finalizeSeries({ ...env.deps, competition }, 5);
    expect(env.node().state.winner_team_id).toBe(2);
    expect(upsertMatchScore).toHaveBeenCalledWith(expect.objectContaining({
      match_id: 11, index: 2, won: true, details: { countsForMatch: true },
    }));
  });
});
