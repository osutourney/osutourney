import { secondBanSchema } from "@osutourney/contracts/competition";
import { readEditionSettings } from "@osutourney/contracts/stored-edition-settings";
/** Draft rules of a round (`rounds.settings.draft`) as the API expects them. */

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

export function roundDraftRules(
  round: Record<string, unknown> | null,
  editionSettings?: unknown,
) {
  const edition = readEditionSettings(editionSettings)
  const defaults =
    asRecord(asRecord(edition.match_rules ?? edition.matchRules)?.draft) ?? {}
  const draft = { ...defaults, ...(asRecord(asRecord(round?.settings)?.draft) ?? {}) }
  const flag = (value: unknown) => (typeof value === "boolean" ? value : undefined)
  const order = (value: unknown) => (typeof value === "string" ? value : undefined)
  const streak = (value: unknown) => {
    const n = Number(value)
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined
  }
  const secondBan = secondBanSchema.safeParse(draft.secondBan).data
  return {
    ...(secondBan ? { secondBan } : {}),
    bansPerTeam: Number(draft.bansPerTeam ?? 2),
    protectsPerTeam: Number(draft.protectsPerTeam ?? 1),
    bestOf: Number(draft.bestOf ?? 5),
    firstTo: Number(draft.firstTo ?? 3),
    firstPick: "roll" as const,
    ...(flag(draft.doublePick) !== undefined ? { doublePick: flag(draft.doublePick) } : {}),
    ...(flag(draft.doubleBan) !== undefined ? { doubleBan: flag(draft.doubleBan) } : {}),
    ...(order(draft.protectOrder) ? { protectOrder: order(draft.protectOrder) } : {}),
    ...(order(draft.banOrder) ? { banOrder: order(draft.banOrder) } : {}),
    ...(streak(draft.maxSameModPickStreak) != null
      ? { maxSameModPickStreak: streak(draft.maxSameModPickStreak) }
      : {}),
    ...(streak(draft.maxSameModBanStreak) != null
      ? { maxSameModBanStreak: streak(draft.maxSameModBanStreak) }
      : {}),
  }
}
