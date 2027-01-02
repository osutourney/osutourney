import { type BbxEditionContext, type BbxLine } from '@osutourney/contracts/bbx-context';
import {
  editionTeamFormation,
  editionTeamRoster,
  editionTeamSize,
  isIndividualEdition,
  isRegistrationOpen,
  isStaffRegistrationOpen,
} from '@osutourney/rules/edition-registration';
import {
  describeFormat,
  formatInputFromDivision,
  summarizeFormat,
  type FormatLine,
} from '@osutourney/rules/format-summary';
import { refereeRulesFacts } from '@osutourney/rules/referee-rules-facts';
import {
  readRosterRules,
  rosterMin,
  tierLimitsLabel,
  type RosterMetric,
  type RosterTier,
} from '@osutourney/rules/roster-rules';
import { STAFF_APPLY_ROLES, humanizeOptionValue } from '@osutourney/rules/staff-card';
import { type Row, num, int, record, strings, type BbxMapContext } from './bbx-map-shared.js';
import { mapRound } from './bbx-map-entities.js';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';

/** What the registration page offers, from the edition settings and dates. */
export function buildRegistration(edition: Row, now: Date) {
  const teamSize = editionTeamSize(edition) ?? 1;
  const roster = Math.max(teamSize, editionTeamRoster(edition) ?? teamSize);
  const min = editionRosterMin(edition);
  return {
    open: isRegistrationOpen(edition, now.getTime()),
    staffOpen: isStaffRegistrationOpen(edition, now.getTime()),
    individual: isIndividualEdition(edition),
    playersForm: editionTeamFormation(edition) === 'players',
    teamSize,
    roster,
    memberMin: min - 1,
    memberMax: Math.max(0, roster - 1),
    // Nobody applies for host: the API refuses it.
    staffRoles: STAFF_APPLY_ROLES.filter((value) => value !== 'host').map((value) => ({ value, label: humanizeOptionValue(value) })),
    requirements: mapRequirements(edition),
  };
}

/* ------------------------------------------------------------------ format */

const bbxLine = ({ key, vars }: FormatLine): BbxLine => ({ labelKey: key, labelVars: vars ?? {}, label: null });

/** Fewest players a team of the edition needs. */
export function editionRosterMin(edition: Row): number {
  const teamSize = editionTeamSize(edition) ?? 1;
  return rosterMin({
    teamSize,
    teamRoster: Math.max(teamSize, editionTeamRoster(edition) ?? teamSize),
    teamRosterMin: int(edition.teamRosterMin),
  });
}

/** "#10,000 – #49,999", "#50,000+", "≤ #9,999", or null for a tier without limits. */
function tierRange({ from, to }: Pick<RosterTier, 'from' | 'to'>, metric: RosterMetric): string | null {
  const value = (n: number) => (metric === 'rating' ? String(n) : `#${n.toLocaleString('en-US')}`);
  if (from != null && to != null) return `${value(from)} – ${value(to)}`;
  if (from != null) return `${value(from)}+`;
  return to == null ? null : `≤ ${value(to)}`;
}

/** Who can play, from the edition: only what it limits. */
export function mapRequirements(edition: Row): BbxLine[] {
  const eligibility = record(readEditionSettings(edition.settings).eligibility);
  const key = 'edition.formatGuide.requirements';
  const size = editionTeamSize(edition) ?? 1;
  const roster = Math.max(size, editionTeamRoster(edition) ?? size);
  const min = editionRosterMin(edition);
  const rules = readRosterRules(edition.settings);
  const composition = tierLimitsLabel(rules, 'perTeam');
  const range = rankRange(int(edition.minRank) ?? int(eligibility.minRank), int(edition.maxRank) ?? int(eligibility.maxRank));
  const countries = strings(edition.countries);
  const maxPerformance = num(eligibility.maxPerformance);
  const teamSizeLine = (): BbxLine => {
    if (size <= 1) return bbxLine({ key: `${key}.individual` });
    if (min === roster && roster > size) return bbxLine({ key: `${key}.teamsExact`, vars: { size, roster } });
    if (min > size) return bbxLine({ key: `${key}.teamsMin`, vars: { size, roster, min } });
    return bbxLine({ key: `${key}.teams`, vars: { size, roster } });
  };
  return [
    teamSizeLine(),
    ...(composition ? [bbxLine({ key: `${key}.composition`, vars: { tiers: composition } })] : []),
    ...(rules?.tiers ?? []).flatMap((tier) => {
      const tierValues = tierRange(tier, rules!.metric);
      return tierValues ? [bbxLine({ key: `${key}.tier.${rules!.metric}`, vars: { tier: tier.name, range: tierValues } })] : [];
    }),
    ...(range ? [bbxLine({ key: rules?.bws ? `${key}.rankBws` : `${key}.rank`, vars: { range } })] : []),
    ...(rules?.bws ? [bbxLine({ key: rules.bws.badgesSince ? `${key}.bwsSince` : `${key}.bws`, vars: { date: rules.bws.badgesSince ?? '' } })] : []),
    ...(maxPerformance ? [bbxLine({ key: `${key}.performance`, vars: { pp: maxPerformance } })] : []),
    ...(countries.length ? [bbxLine({ key: `${key}.countries`, vars: { countries: countries.join(', ') } })] : []),
  ];
}

/** Rules of every match, from the edition defaults: only the ones staff set. */
export function mapMatchRules(edition: Row): BbxLine[] {
  const facts = refereeRulesFacts({ editionSettings: edition.settings });
  const key = 'edition.formatGuide.match';
  const lines: BbxLine[] = [];
  const add = (name: string, vars?: FormatLine['vars']) => lines.push(bbxLine({ key: `${key}.${name}`, vars }));
  if (facts.winConditionLabel !== '—') add('winCondition', { condition: facts.winConditionLabel });
  if (facts.bansPerTeam) add(facts.banOrder === 'abba' ? 'bansAbba' : 'bans', { count: facts.bansPerTeam });
  if (facts.tierBan) add('tierBan', { count: facts.tierBan.perTeam, tier: facts.tierBan.tier });
  if (facts.secondBan) {
    add('secondBan', { count: facts.secondBan.bansPerTeam, after: facts.secondBan.afterPicks });
  }
  if (facts.protectsPerTeam) add('protects', { count: facts.protectsPerTeam });
  if (facts.protectsPerTeam && facts.blindProtects) add('blindProtects');
  if (facts.rollOutcome === 'higher_seed_chooses') add('higherSeed');
  if (facts.lineupTiers) add('lineupTiers', { tiers: facts.lineupTiers });
  if (facts.fmRules?.minMods) add('fmMinMods', { count: facts.fmRules.minMods });
  if (facts.lineupMode === 'flexible') add('lineupFlexible');
  if (facts.timeoutsPerTeam) add('timeouts', { count: facts.timeoutsPerTeam });
  if (facts.warmups) add('warmups');
  return lines;
}

/** The format of the edition explained from its divisions, rounds and rules. */
export function mapFormat(
  edition: Row,
  divisionRows: Array<{ id: number; name: string; settings: unknown }>,
  rounds: Row[],
  ctx: BbxMapContext,
): NonNullable<BbxEditionContext['format']> {
  return {
    divisions: divisionRows.map((division) => ({
      id: division.id,
      name: divisionRows.length > 1 ? division.name : null,
      steps: describeFormat(summarizeFormat(formatInputFromDivision(division.settings, edition.settings))).map((step) => ({
        kind: step.kind,
        titleLabelKey: step.title.key,
        titleLabel: null,
        lines: step.lines.map(bbxLine),
        tiebreakers: step.tiebreakers.map(({ key }) => ({ labelKey: key, label: null })),
      })),
      rounds: rounds
        .filter((round) => int(round.division_id) === division.id)
        .sort((a, b) => (int(a.index) ?? 0) - (int(b.index) ?? 0))
        .map((row) => {
          const round = mapRound(row, ctx);
          const facts = refereeRulesFacts({ roundSettings: row.settings, editionSettings: edition.settings });
          const drafts = facts.format !== 'qualifier' && facts.format !== 'play_all';
          return {
            id: round.id,
            name: round.name,
            href: round.href,
            startsAt: round.startsAt,
            endsAt: round.endsAt,
            // A qualifier plays the whole pool: a best-of means nothing there.
            bestOfValue: drafts ? round.bestOfValue : null,
            bansLabel: drafts && facts.bansPerTeam != null ? String(facts.bansPerTeam) : null,
            protectsLabel: drafts && facts.protectsPerTeam != null ? String(facts.protectsPerTeam) : null,
            mappool: round.mappool && { name: round.mappool.name, href: round.mappool.href },
          };
        }),
    })),
    requirements: mapRequirements(edition),
    match: mapMatchRules(edition),
  };
}

function compactRank(value: number): string {
  return value >= 1000 ? `#${Math.round(value / 1000)}K` : `#${value}`;
}

/** "#100K - #999K", "#100K+", "≤ #999K" or null when the edition has no rank limit. */
export function rankRange(min: number | null, max: number | null): string | null {
  if (min != null && max != null) return `${compactRank(min)} - ${compactRank(max)}`;
  if (min != null) return `${compactRank(min)}+`;
  return max == null ? null : `≤ ${compactRank(max)}`;
}
