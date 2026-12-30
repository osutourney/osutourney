import { checkEditionEligibility } from '../roster-support.js';

type Rules = {
  teamSize: number; teamRoster: number; teamRosterMin?: number | null;
  minRank?: number | null; maxRank?: number | null; countries?: unknown; settings?: unknown;
  maxPerformance?: number | null;
};
export type RuleChange = Partial<Pick<Rules, 'teamRoster' | 'teamRosterMin' | 'minRank' | 'maxRank' | 'countries' | 'maxPerformance'>>;
type Entrant = Parameters<typeof checkEditionEligibility>[1] & { team_id: number | null };

/** Who meets the rules today and would stop meeting them with the change. */
export function ruleChangeImpact(current: Rules, change: RuleChange, entrants: Entrant[]) {
  const next = { ...current, ...change };
  const players = entrants.filter((player) =>
    checkEditionEligibility(current, player).ok && !checkEditionEligibility(next, player).ok).length;
  const sizes = new Map<number, number>();
  for (const { team_id } of entrants) {
    if (team_id != null) sizes.set(team_id, (sizes.get(team_id) ?? 0) + 1);
  }
  const fits = (rules: Rules, size: number) =>
    size <= rules.teamRoster && size >= (rules.teamRosterMin ?? rules.teamSize);
  const teams = [...sizes.values()].filter((size) => fits(current, size) && !fits(next, size)).length;
  return { entrants: entrants.length, players, teams };
}
