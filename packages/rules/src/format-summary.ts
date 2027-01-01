import { groupDestination, groupStageTotals, readGroupStageConfig, type GroupDestination, type GroupStageConfig } from './group-stage.js';
import { type GroupTiebreaker } from '@osutourney/contracts/group-stage';
import { computeQualifierTopN, groupBypassTeamCount, type GroupBypassLike } from './qualifier-advancement.js';
import { BRACKET_ROUND_CODES, capacityFromEnabledCodes, DEFAULT_ENABLED_ROUND_CODES, normalizeEnabledRoundCodes, roundCodeLabel, type RoundCode } from './round-templates.js';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';

/** A sentence of the site catalog and the values of its `{placeholders}`. */
export type FormatLine = { key: string; vars?: Record<string, string | number> };

export type FormatInput = {
  enabledCodes: readonly string[];
  bracketType: 'single' | 'double';
  grandFinalReset?: boolean;
  /** Automatic groups; `null` when staff run them by hand. */
  groupStage?: GroupStageConfig | null;
  /** Teams that enter groups run by hand. */
  groupTeams?: number | null;
  groupBypass?: GroupBypassLike | null;
};

export type FormatSummary = {
  double: boolean;
  grandFinalReset: boolean;
  /** `advance` is `null` while the next stage has no size. */
  qualifiers: { advance: number | null } | null;
  groups: {
    config: GroupStageConfig | null;
    teams: number | null;
    groups: number | null;
    matches: number | null;
    /** Seeds that skip the groups. */
    bypass: number;
  } | null;
  bracket: {
    firstRound: string;
    capacity: number;
    /** Teams on each side, `null` when groups by hand decide it. */
    winners: number | null;
    losers: number;
    byes: number;
    matches: number | null;
  } | null;
  warnings: FormatLine[];
};

const PREFIX = 'edition.formatGuide';

const line = (key: string, vars?: FormatLine['vars']): FormatLine => ({ key: `${PREFIX}.${key}`, ...(vars ? { vars } : {}) });

/** Format of a stored division, with the seed bypass of its edition. */
export function formatInputFromDivision(divisionSettings: unknown, editionSettings: unknown): FormatInput {
  const object = (value: unknown) =>
    value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
  const settings = object(divisionSettings);
  const structure = object(readEditionSettings(editionSettings).structure);
  const enabledCodes = normalizeEnabledRoundCodes(settings.enabledRoundCodes);
  return {
    enabledCodes: enabledCodes.length > 0 ? enabledCodes : DEFAULT_ENABLED_ROUND_CODES,
    bracketType: (settings.bracketType ?? structure.bracketType) === 'double' ? 'double' : 'single',
    grandFinalReset: settings.grandFinalReset === true,
    groupStage: readGroupStageConfig(settings),
    groupTeams: typeof settings.groupTeams === 'number' ? settings.groupTeams : null,
    groupBypass: object(structure.groupBypass) as GroupBypassLike,
  };
}

/** Every loss counts: two to be out on the winners side, one for teams that start in losers. */
export function eliminationMatches(double: boolean, winners: number, losers = 0): number {
  if (winners < 1) return 0;
  return double ? Math.max(0, 2 * winners + losers - 2) : winners - 1;
}

export function summarizeFormat(input: FormatInput): FormatSummary {
  const codes = normalizeEnabledRoundCodes([...input.enabledCodes]);
  const double = input.bracketType === 'double';
  const warnings: FormatLine[] = [];

  const hasGroups = codes.includes('groups');
  const hasQualifiers = codes.includes('qualifiers');
  const config = hasGroups ? input.groupStage ?? null : null;
  const totals = config ? groupStageTotals(config, double) : null;
  const bypass = groupBypassTeamCount(input.groupBypass);

  const ladder = BRACKET_ROUND_CODES.filter((code) => codes.includes(code));
  const first = ladder[0];
  const capacity = first ? capacityFromEnabledCodes([first]) : null;

  const groups: FormatSummary['groups'] = hasGroups ? {
    config,
    teams: totals?.teams ?? input.groupTeams ?? null,
    groups: totals?.groups ?? null,
    matches: config
      ? config.pools.reduce((sum, pool) => sum + pool.groups * (pool.size * (pool.size - 1)) / 2, 0)
      : null,
    bypass,
  } : null;

  const qualifiers = hasQualifiers ? {
    advance: computeQualifierTopN({
      enabledCodes: codes, groupTeams: groups?.teams ?? null, groupBypass: input.groupBypass,
    })?.topN ?? null,
  } : null;

  let bracket: FormatSummary['bracket'] = null;
  if (first && capacity != null) {
    const fromGroups = totals ? totals.winners + bypass : null;
    const winners = hasGroups ? fromGroups : capacity;
    const losers = totals?.losers ?? 0;
    const seated = winners == null ? null : Math.min(winners, capacity);
    bracket = {
      firstRound: roundCodeLabel(first),
      capacity,
      winners,
      losers,
      byes: seated == null ? 0 : capacity - seated,
      matches: seated == null ? null : eliminationMatches(double, seated, losers),
    };
    if (winners != null && winners > capacity) warnings.push(line('warnOverflow', { winners, capacity }));
    if (winners != null && winners < 2) warnings.push(line('warnNoQualified'));
    const missing = BRACKET_ROUND_CODES.slice(BRACKET_ROUND_CODES.indexOf(first))
      .filter((code: RoundCode) => !codes.includes(code));
    if (missing.length > 0) warnings.push(line('warnGap', { rounds: missing.map(roundCodeLabel).join(', ') }));
    if (codes.includes('gf') && !double) warnings.push(line('warnGrandFinal'));
    if (!hasGroups && hasQualifiers && bypass > 0) {
      warnings.push(line('warnBypass', { teams: capacity + bypass, capacity }));
    }
  } else {
    warnings.push(line('warnNoBracket'));
  }

  return {
    double,
    grandFinalReset: double && input.grandFinalReset === true,
    qualifiers,
    groups,
    bracket,
    warnings,
  };
}

export type FormatStep = {
  kind: 'direct' | 'qualifiers' | 'groups' | 'bracket';
  title: FormatLine;
  lines: FormatLine[];
  /** Order that breaks ties in the groups. */
  tiebreakers: Array<{ key: string }>;
};

/** Path of a team through the tournament, stage by stage. */
export function describeFormat(summary: FormatSummary): FormatStep[] {
  const steps: FormatStep[] = [];
  const add = (kind: FormatStep['kind'], lines: FormatLine[], tiebreakers: readonly GroupTiebreaker[] = []) =>
    steps.push({
      kind,
      title: line(`title.${kind}`),
      lines,
      tiebreakers: tiebreakers.map((tiebreaker) => ({ key: `${PREFIX}.tiebreaker.${tiebreaker}` })),
    });
  const { qualifiers, groups, bracket, double } = summary;

  if (qualifiers) {
    add('qualifiers', [
      line('qualifiers'),
      ...(qualifiers.advance != null ? [line('qualifiersAdvance', { teams: qualifiers.advance })] : []),
    ]);
  } else {
    add('direct', [line('direct')]);
  }

  if (groups) {
    const lines: FormatLine[] = [];
    if (groups.bypass > 0) lines.push(line('bypass', { teams: groups.bypass }));
    if (groups.config) {
      const { config } = groups;
      lines.push(line('groups', { teams: groups.teams ?? 0, groups: groups.groups ?? 0, matches: groups.matches ?? 0 }));
      config.pools.forEach((pool) => {
        // Without a name there is nothing to tell the categories apart, and one needs no line.
        if (config.pools.length > 1 && pool.name) {
          lines.push(line('groupPool', { name: pool.name, groups: pool.groups, size: pool.size }));
        }
        const placesOf = (destination: GroupDestination) => Array.from({ length: pool.size }, (_, i) => i + 1)
          .filter((rank) => groupDestination(pool, rank, double) === destination)
          .join(', ');
        const winners = placesOf('winners');
        const losers = placesOf('losers');
        const out = placesOf('out');
        if (winners) lines.push(line(double ? 'placesWinners' : 'placesBracket', { places: winners }));
        if (losers) lines.push(line('placesLosers', { places: losers }));
        if (out) lines.push(line('placesOut', { places: out }));
      });
    } else {
      lines.push(line('groupsManual'));
    }
    add('groups', lines, groups.config?.tiebreakers);
  }

  if (bracket) {
    const lines: FormatLine[] = [line(double ? 'double' : 'single', { round: bracket.firstRound })];
    if (bracket.losers > 0) lines.push(line('startLosers', { teams: bracket.losers }));
    if (double) lines.push(line(summary.grandFinalReset ? 'grandFinalReset' : 'grandFinalSingle'));
    if (bracket.byes > 0) lines.push(line('byes', { teams: bracket.byes }));
    if (bracket.matches != null && summary.groups) lines.push(line('matches', { matches: bracket.matches }));
    // Without groups the field may not fill up, so the count is only a maximum.
    else if (bracket.matches != null) lines.push(line('matchesMax', { matches: bracket.matches, teams: bracket.capacity }));
    add('bracket', lines);
  }
  return steps;
}

/** Teams that enter the tournament as its format tells it, when that is known. */
function flowEntrants({ qualifiers, groups, bracket }: FormatSummary) {
  if (qualifiers) return qualifiers.advance;
  if (!groups) return bracket?.capacity ?? null;
  return groups.teams == null ? null : groups.teams + groups.bypass;
}

/** The format in one row: each entry is a stage, with the groups of teams it splits into. */
export function formatFlow(summary: FormatSummary): FormatLine[][] {
  const { qualifiers, groups, bracket, double } = summary;
  const flow: FormatLine[][] = [];
  const entrants = flowEntrants(summary);
  if (entrants != null) flow.push([line('flow.teams', { teams: entrants })]);
  if (groups?.teams != null) {
    flow.push([
      ...(groups.bypass > 0 ? [line('flow.direct', { teams: groups.bypass })] : []),
      line('flow.groups', { teams: groups.teams }),
    ]);
  }
  if (groups && bracket?.winners != null) {
    flow.push([
      line(double ? 'flow.winners' : 'flow.bracket', { teams: bracket.winners }),
      ...(bracket.losers > 0 ? [line('flow.losers', { teams: bracket.losers })] : []),
    ]);
  }
  if (bracket?.matches != null) flow.push([line('flow.matches', { matches: bracket.matches })]);
  return flow;
}
