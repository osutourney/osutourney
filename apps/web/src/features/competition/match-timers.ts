import { resolveMatchTimers, type MatchDeadlineTimers } from '@osutourney/contracts/match-meta';
import { asRecord } from "@/lib/format-record"
import { readEditionSettings as readStoredEditionSettings } from '@osutourney/contracts/stored-edition-settings';

/** Deadline timers of a match: the round's timers win over the edition's `match_rules.timers`. */
export function matchTimersFor(editionSettings: unknown, roundSettings: unknown): MatchDeadlineTimers {
  const edition = readStoredEditionSettings(editionSettings)
  const rules = asRecord(edition.match_rules ?? edition.matchRules) ?? {}
  const round = asRecord(roundSettings) ?? {}
  return resolveMatchTimers(rules.timers, round.timers)
}