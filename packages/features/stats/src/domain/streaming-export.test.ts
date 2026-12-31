import { streamingExportSchema, streamingSetupSchema } from '@osutourney/contracts/streaming-export';
import { describe, expect, it } from 'vitest';
import {
  buildStreamingExport, buildStreamingSetup, setupFileName, type StreamingExportInput,
} from './streaming-export.js';

const player = (osuId: number, raw: number, adjusted: number) => ({
  osuId,
  username: `p${osuId}`,
  score: adjusted,
  accuracy: 968_200,
  combo: 812,
  statistics: { rawScore: raw, mods: ['EZ'], count300: 612, count100: 32, count50: 4, misses: 2 },
});

const input: StreamingExportInput = {
  tournament: { name: 'Example Tournament', acronym: 'ET' },
  teams: [
    { id: 1, name: 'Red Pandas', logoUrl: null, roster: [101] },
    { id: 2, name: 'Blue Wolves', logoUrl: 'https://cdn.example/w.png', roster: [201] },
  ],
  stages: [{
    roundId: 5,
    name: 'Quarterfinals',
    code: 'qf',
    roundSettings: { draft: { bestOf: 9, banOrder: 'abba' } },
    editionRules: { modMultipliers: { EZ: 1.4 } },
    pool: {
      id: 3,
      name: 'QF Pool',
      maps: [
        { osuBeatmapId: 11, slot: 'NM1', metadata: {} },
        { osuBeatmapId: 12, slot: 'FM1', metadata: { modMultipliers: { EZ: 1.5 } } },
        { osuBeatmapId: 13, slot: 'TB', metadata: {} },
      ],
    },
  }],
  match: {
    id: 9,
    status: 'live',
    roundId: 5,
    mappoolId: 3,
    leftTeamId: 1,
    rightTeamId: 2,
    result: {
      autoref: {
        draft: {
          protects: [{ side: 'red', beatmapId: '11', at: '2026-09-04T02:00:00.000Z' }],
          bans: [],
          picks: [{ side: 'red', beatmapId: '12', at: '2026-09-04T02:00:30.000Z' }],
          log: ['protect'],
        },
      },
    },
    scores: [
      {
        index: 0, teamId: 1, score: 975_000, won: false,
        details: { osuBeatmapId: '12', source: 'autoref', startedAt: '2026-09-04T02:01:00Z', finishedAt: '2026-09-04T02:04:20Z' },
        players: [player(101, 650_000, 975_000)],
      },
      {
        index: 0, teamId: 2, score: 1_700_000, won: true,
        details: { osuBeatmapId: '12', source: 'autoref' },
        players: [player(201, 1_700_000, 1_700_000)],
      },
    ],
  },
};

describe('setupFileName', () => {
  it('names the tournament, edition and division', () => {
    expect(setupFileName('Copa México', 'Edición 2026', 'Challenger'))
      .toBe('copa-mexico-edicion-2026-challenger-streaming.json');
  });
});

describe('buildStreamingExport', () => {
  const out = buildStreamingExport(input);

  it('matches the shape the client imports', () => {
    expect(() => streamingExportSchema.parse(out)).not.toThrow();
  });

  it('writes the fixed data alone, without a match', () => {
    const setup = buildStreamingSetup(input);
    expect(() => streamingSetupSchema.strict().parse(setup)).not.toThrow();
    expect(setup.config).toEqual(out.config);
  });

  it('writes the rules of the stage', () => {
    const [stage] = out.config.stages;
    expect(stage!.rules.draft.ban!.pattern).toEqual(['first', 'second', 'second', 'first']);
    expect(stage!.rules.scoring).toEqual({
      modMultipliers: [{ mods: ['EZ'], match: 'containsAll', multiplier: 1.4 }], rounding: 'floor',
    });
    expect(stage!.mappools[0]!.maps[1]!.multiplierRulesOverride![0]!.multiplier).toBe(1.5);
    expect(stage!.mappools[0]!.tiebreakerMapId).toBe('map-13');
  });

  it('writes the draft and the played map with its hits and times', () => {
    expect(out.match.config.draftSetup.firstSide).toEqual({ protect: 'left', ban: undefined, pick: 'left' });
    expect(out.match.draftActions.map((a) => a.type)).toEqual(['protect', 'pick']);
    const [map] = out.match.playedMaps;
    expect(map).toMatchObject({
      winner: { side: 'right', teamName: 'Blue Wolves' },
      selection: { type: 'pick', by: { side: 'left' } },
      startedAt: '2026-09-04T02:01:00Z',
      finishedAt: '2026-09-04T02:04:20Z',
    });
    expect(map!.teams.left).toMatchObject({ rawScore: 650_000, adjustedScore: 975_000 });
    expect(map!.players[0]).toMatchObject({
      multiplier: 1.5, accuracyPercent: 96.82, maxCombo: 812, hitResults: { count300: 612, misses: 2 },
    });
  });
});
