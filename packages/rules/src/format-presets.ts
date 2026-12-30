import { groupStageConfigSchema } from '@osutourney/contracts/group-stage';
import { groupStageTotals, type GroupStageConfig } from './group-stage.js';
import { type DraftOrder } from '@osutourney/contracts/competition';
import { rosterRulesSchema } from '@osutourney/contracts/roster-rules';
import { type RosterRules, type TierBan } from './roster-rules.js';
import { type FormatInput } from './format-summary.js';
import { bracketRoundCodes, capacityFromEnabledCodes, normalizeEnabledRoundCodes, type RoundCode } from './round-templates.js';

export const FORMAT_PRESET_IDS = ['knockout', 'traditional', 'groups', 'suiji', 'draft', 'custom'] as const;

export type FormatPresetId = (typeof FORMAT_PRESET_IDS)[number];

/** Sizes each preset is offered in; the first is the default. */
export const FORMAT_PRESET_SIZES: Record<Exclude<FormatPresetId, 'custom'>, readonly number[]> = {
  knockout: [16, 8, 32, 64],
  traditional: [32, 16, 64],
  groups: [16, 32, 40],
  suiji: [32, 16, 64],
  draft: [8, 16],
};

export type FormatPreset = {
  id: Exclude<FormatPresetId, 'custom'>;
  /** Teams that reach the first stage after qualifiers, or register when there are none. */
  teams: number;
  edition: { teamSize: number; teamRoster: number; teamRosterMin: number | null; teamFormationMode: 'players' | 'staff' };
  division: {
    enabledRoundCodes: RoundCode[];
    bracketType: 'single' | 'double';
    grandFinalReset: boolean;
    groupStage: GroupStageConfig | null;
    groupTeams: number | null;
    capacity: number;
  };
  groupBypass: { enabled: false } | { enabled: true; seedFrom: number; seedTo: number };
  rules: { bansPerTeam: number; protectsPerTeam: number; banOrder: DraftOrder; bestOf: number; tierBan: TierBan | null };
  /** Tiers of the edition; `null` in the formats that have none. */
  rosterRules: RosterRules | null;
  /** Rounds that are not played at `rules.bestOf`. */
  roundBestOf: Partial<Record<RoundCode, number>>;
};

const groups = (pools: Array<{ name?: string; groups: number; places: string[] }>, extra: object = {}) =>
  groupStageConfigSchema.parse({ pools: pools.map((pool) => ({ size: 4, ...pool })), ...extra });

/** One T1, two T2 and three T3 per team. The ranks are only an example: each tournament has its own. */
const SUIJI_ROSTER_RULES = rosterRulesSchema.parse({
  tiers: [
    { name: 'T1', to: 9_999, perTeam: { min: 1, max: 1 } },
    { name: 'T2', from: 10_000, to: 49_999, perTeam: { min: 2, max: 2 } },
    { name: 'T3', from: 50_000, perTeam: { min: 3, max: 3 }, perMap: { min: 1 } },
  ],
});

const LATE_ROUNDS_LONGER = { ro64: 9, ro32: 9, ro16: 9, qf: 11, sf: 11, f: 13, gf: 13 } as const;

export function buildFormatPreset(id: FormatPreset['id'], teams = FORMAT_PRESET_SIZES[id][0]!): FormatPreset {
  const size = FORMAT_PRESET_SIZES[id].includes(teams) ? teams : FORMAT_PRESET_SIZES[id][0]!;
  const build = (
    bracketTeams: number,
    stages: RoundCode[],
    groupStage: GroupStageConfig | null,
    rest: Pick<FormatPreset, 'edition' | 'rules'> & Partial<Pick<FormatPreset, 'groupBypass' | 'rosterRules'>>,
    bracketType: FormatPreset['division']['bracketType'] = 'double',
  ): FormatPreset => {
    const enabledRoundCodes = normalizeEnabledRoundCodes([
      ...stages,
      ...bracketRoundCodes(bracketTeams),
      // Single elimination ends at the final; there is no second match to win.
      bracketType === 'double' ? 'gf' : 'f',
    ]);
    return {
      id,
      teams: size,
      edition: rest.edition,
      division: {
        enabledRoundCodes,
        bracketType,
        grandFinalReset: false,
        groupStage,
        groupTeams: groupStage ? groupStageTotals(groupStage, true).teams : null,
        capacity: capacityFromEnabledCodes(enabledRoundCodes) ?? bracketTeams,
      },
      groupBypass: rest.groupBypass ?? { enabled: false },
      rules: rest.rules,
      rosterRules: rest.rosterRules ?? null,
      roundBestOf: Object.fromEntries(
        Object.entries(LATE_ROUNDS_LONGER).filter(([code, bestOf]) =>
          enabledRoundCodes.includes(code as RoundCode) && bestOf !== rest.rules.bestOf),
      ),
    };
  };
  const rules: FormatPreset['rules'] = {
    bansPerTeam: 2, protectsPerTeam: 1, banOrder: 'abab', bestOf: 9, tierBan: null,
  };

  if (id === 'knockout') {
    // Straight single elimination: a loss and the team is out. No qualifiers.
    return build(size, [], null, {
      edition: { teamSize: 4, teamRoster: 8, teamRosterMin: null, teamFormationMode: 'players' }, rules,
    }, 'single');
  }
  if (id === 'traditional') {
    return build(size, ['qualifiers'], null, {
      edition: { teamSize: 4, teamRoster: 8, teamRosterMin: null, teamFormationMode: 'players' }, rules,
    });
  }
  if (id === 'suiji') {
    return build(size, ['qualifiers'], null, {
      edition: { teamSize: 3, teamRoster: 6, teamRosterMin: 6, teamFormationMode: 'players' },
      rules: { ...rules, banOrder: 'abba', tierBan: { tier: 'T1', perTeam: 1 } },
      rosterRules: SUIJI_ROSTER_RULES,
    });
  }
  if (id === 'draft') {
    // First of each group to winners, second and third to losers.
    return build(size / 4, ['groups'], groups([{ groups: size / 4, places: ['winners', 'losers', 'losers'] }]), {
      edition: { teamSize: 4, teamRoster: 8, teamRosterMin: null, teamFormationMode: 'staff' }, rules,
    });
  }
  const edition: FormatPreset['edition'] = {
    teamSize: 4, teamRoster: 8, teamRosterMin: null, teamFormationMode: 'players',
  };
  if (size === 40) {
    // The best 8 seeds skip the groups (the format of 5WC).
    return build(16, ['qualifiers', 'groups'], groups([
      { name: 'Challenger', groups: 4, places: ['winners', 'winners', 'losers', 'losers'] },
      { name: 'Contender', groups: 4, places: ['losers', 'losers'] },
    ], { draw: 'pots' }), { edition, rules, groupBypass: { enabled: true, seedFrom: 1, seedTo: 8 } });
  }
  return build(size / 2, ['groups'], groups([{ groups: size / 4, places: ['winners', 'winners'] }], { draw: 'pots' }), {
    edition, rules,
  });
}

export function formatInputFromPreset(preset: FormatPreset): FormatInput {
  const { enabledRoundCodes, ...division } = preset.division;
  return { ...division, enabledCodes: enabledRoundCodes, groupBypass: preset.groupBypass };
}
