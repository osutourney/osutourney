import { describe, expect, it } from 'vitest';
import {
  bwsRank,
  countBadges,
  derivePlayerStats,
  missingTiersLabel,
  parseRatingsCsv,
  readRosterRules,
  rosterBlock,
  rosterMin,
  rosterRulesProblems,
  teamComposition,
  tierLimitsLabel,
} from './roster-rules.js';
import { rosterRulesSchema } from '@osutourney/contracts/roster-rules';
import { buildFormatPreset, FORMAT_PRESET_SIZES } from './format-presets.js';

const limits = (min: number, max: number | null = min) => ({ min, max });
const suiji = rosterRulesSchema.parse({
  metric: 'rating',
  tiers: [
    { name: 'T1', from: 2000, perTeam: limits(1), perMap: limits(0, 1) },
    { name: 'T2', from: 1500, to: 1999, perTeam: limits(2), perMap: limits(0, 1) },
    { name: 'T3', to: 1499, perTeam: limits(3), perMap: limits(1, 3) },
  ],
});

it('writes the limits of each tier', () => {
  expect(tierLimitsLabel(suiji, 'perTeam')).toBe('1×T1, 2×T2, 3×T3');
  expect(tierLimitsLabel(suiji, 'perMap')).toBe('≤1×T1, ≤1×T2, 1–3×T3');
  expect(tierLimitsLabel(rosterRulesSchema.parse({ tiers: [{ name: 'A', perMap: { min: 1 } }] }), 'perMap')).toBe('≥1×A');
  expect(tierLimitsLabel(null, 'perMap')).toBe('');
});

it('no preset asks for a team that cannot be made', () => {
  for (const id of Object.keys(FORMAT_PRESET_SIZES) as Array<keyof typeof FORMAT_PRESET_SIZES>) {
    const { edition, rosterRules, rules } = buildFormatPreset(id);
    if (rosterRules) expect(rosterRulesProblems(rosterRules, edition)).toEqual([]);
    if (rules.tierBan) expect(rosterRules?.tiers.map((tier) => tier.name)).toContain(rules.tierBan.tier);
    expect(edition.teamRosterMin ?? 0).toBeLessThanOrEqual(edition.teamRoster);
  }
});

describe('BWS', () => {
  it('follows the formula of each tournament', () => {
    const draft = { base: 0.9937, exponent: 2, badgesSince: null, maxRank: null };
    expect(bwsRank(1000, 0, draft)).toBe(1000);
    expect(bwsRank(1000, 3, draft)).toBe(Math.round(1000 ** (0.9937 ** 9)));
    const country = { base: 0.989, exponent: 2.2, badgesSince: '2023-01-01', maxRank: 100_000 };
    expect(bwsRank(100_001, 5, country)).toBe(100_001);
    expect(bwsRank(100_000, 5, country)).toBeLessThan(100_000);
    expect(countBadges(['2022-12-31T23:00:00Z', '2023-01-01T00:00:00Z'], '2023-01-01')).toBe(1);
  });

  it('needs the badges: without them the tier is unknown, not wrong', () => {
    const rules = rosterRulesSchema.parse({ metric: 'bws', bws: {}, tiers: [{ name: 'A', to: 5000 }] });
    const player = { rank: 1000, rating: null, tier: null };
    expect(derivePlayerStats(rules, { ...player, profile: {} })).toEqual({ bws: null, tier: null });
    expect(derivePlayerStats(rules, { ...player, profile: { badges: [] } })).toEqual({ bws: 1000, tier: 'A' });
  });
});

describe('tiers', () => {
  it('places by the metric and respects the tier set by staff', () => {
    const player = { rank: 1, tier: 'T3', profile: {} };
    expect(derivePlayerStats(suiji, { ...player, rating: 2100 }).tier).toBe('T1');
    expect(derivePlayerStats(suiji, { ...player, rating: 2100, profile: { tierManual: true } }).tier).toBe('T3');
    expect(derivePlayerStats(suiji, { ...player, tier: 'Gone', rating: 1600, profile: { tierManual: true } }).tier).toBe('T2');
    expect(derivePlayerStats(null, { ...player, rating: 1 })).toEqual({ bws: null, tier: null });
  });

  it('rejects ranges that overlap, repeated names and BWS without its formula', () => {
    const ok = (value: object) => rosterRulesSchema.safeParse(value).success;
    expect(ok({ tiers: [{ name: 'A', to: 100 }, { name: 'B', from: 100 }] })).toBe(false);
    expect(ok({ tiers: [{ name: 'A', to: 100 }, { name: 'a', from: 101 }] })).toBe(false);
    expect(ok({ tiers: [{ name: 'A', to: 100 }, { name: 'B', from: 101 }] })).toBe(true);
    expect(ok({ metric: 'bws' })).toBe(false);
    expect(readRosterRules({ rosterRules: { metric: 'bws' } })).toBeNull();
  });

  it('says what a team still needs', () => {
    const composition = teamComposition(suiji, ['T1', 'T3', 'T3', null]);
    expect(missingTiersLabel(composition)).toBe('2×T2, 1×T3');
    expect(composition[0]).toMatchObject({ full: true, missing: 0 });
    expect(teamComposition(null, ['T1'])).toEqual([]);
  });

  it('stops a team at its size and at the limit of each tier', () => {
    const edition = { teamSize: 3, teamRoster: 6, settings: { rosterRules: suiji } };
    expect(rosterBlock(edition, ['T1'], 'T1')?.code).toBe('TIER_FULL');
    expect(rosterBlock(edition, ['T1'], 'T2')).toBeNull();
    expect(rosterBlock(edition, ['T1'], null)).toBeNull();
    expect(rosterBlock(edition, Array(6).fill(null), 'T1')?.code).toBe('TEAM_FULL');
  });

  it('warns when the tiers cannot fill the team', () => {
    expect(rosterRulesProblems(suiji, { teamSize: 3, teamRoster: 6 })).toEqual([]);
    expect(rosterRulesProblems(suiji, { teamSize: 3, teamRoster: 5 })).toEqual(['perTeamTooMany']);
    expect(rosterRulesProblems(suiji, { teamSize: 6, teamRoster: 6 })).toEqual(['perMapTooFew']);
  });
});

it('keeps the minimum roster between the team on the field and the cap', () => {
  expect(rosterMin({ teamSize: 4, teamRoster: 8, teamRosterMin: 6 })).toBe(6);
  expect(rosterMin({ teamSize: 4, teamRoster: 8, teamRosterMin: 2 })).toBe(4);
  expect(rosterMin({ teamSize: 4, teamRoster: 8 })).toBe(4);
});

it('reads pasted ratings and returns the lines it cannot read', () => {
  expect(parseRatingsCsv('player,rating\r\n123,1500.5\n"Cookiezi";2000\n\nmrekk\t\nx,1,2')).toEqual({
    rows: [{ player: '123', rating: 1500.5 }, { player: 'Cookiezi', rating: 2000 }],
    invalid: ['mrekk', 'x,1,2'],
  });
});
