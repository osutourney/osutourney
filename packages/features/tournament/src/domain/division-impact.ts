import { evaluateDivisionFit, rulesForDivision, type DivisionRecord } from './division-assignment.js';

type Entry = { rank?: number | null; performance?: number | null; country?: string | null };

/** How many of a division's entries fit its rules today and would stop with `change`. */
export function divisionRuleImpact(
  division: DivisionRecord, editionDefaults: unknown, change: Record<string, unknown>, entries: Entry[],
): number {
  const rules = rulesForDivision(division, editionDefaults);
  const next = rulesForDivision(
    { ...division, eligibility_rules: { ...(division.eligibility_rules as object), ...change } }, editionDefaults,
  );
  const fits = (applied: typeof rules, entry: Entry) => evaluateDivisionFit(
    { type: 'player', id: 1, name: '', ...entry, screened: true, accepted: true } as never, division, applied,
  ).eligible;
  return entries.filter((entry) => fits(rules, entry) && !fits(next, entry)).length;
}
