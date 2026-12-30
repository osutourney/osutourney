import type { FormatPreset } from "@osutourney/rules/format-presets"
import { normalizeEnabledRoundCodes } from "@osutourney/rules/round-templates"
import { patchedEditionSettings, readEditionSettings } from "@osutourney/contracts/stored-edition-settings"
import { listRounds, patchRound } from "@/features/competition/api"
import { patchEdition } from "@/lib/dashboard-api"
import { createEditionDivision, patchEditionDivision } from "@/lib/divisions-api"
import { asRecord } from "@/lib/format-record"
import { rowsOf } from "@/lib/paged-list"
import { toEntityId } from "@/lib/public-id"
import { firstToFromSeries } from "@/lib/rule-extras"
import { readFormatPreset } from "./setup-readiness"
import { DEFAULT_TIMERS } from "./wizard-config-steps"

type Row = Record<string, unknown>

/** Edition settings with the rounds, rules and team size of the preset; the rest stays. */
function editionPatch(edition: Row, preset: FormatPreset) {
  const settings = readEditionSettings(edition.settings)
  const structure = settings.structure ?? {}
  const rules = asRecord(settings.match_rules ?? settings.matchRules) ?? {}
  const { bestOf, ...draft } = preset.rules
  // Leaving Suiji takes its tiers away; BWS and tiers set by hand in another format stay.
  const rosterRules = preset.rosterRules
    ?? (readFormatPreset(edition)?.id === "suiji" ? null : settings.rosterRules)
  return {
    ...preset.edition,
    settings: {
      ...patchedEditionSettings(edition.settings, {}),
      structure: {
        ...structure,
        groupBypass: preset.groupBypass,
        formatPreset: { id: preset.id, teams: preset.teams },
      },
      ...(rosterRules !== undefined ? { rosterRules } : {}),
      match_rules: {
        maxAbortsPerMap: 2,
        timeoutsPerTeam: 1,
        optionalTb: true,
        warmups: true,
        lineupMode: "strict",
        ...rules,
        format: "team_match",
        playersPerSide: preset.edition.teamSize,
        draft: {
          ...(asRecord(rules.draft) ?? {}),
          ...draft,
          preset: "classic",
          bestOf,
          firstTo: firstToFromSeries(undefined, bestOf),
        },
        timers: { ...DEFAULT_TIMERS, ...(asRecord(rules.timers) ?? {}) },
      },
    },
  }
}

/**
 * Writes a preset into an edition: rules and team size, its main division and the series of its
 * rounds. `kept` counts rounds of the previous format that the server did not remove.
 */
export async function applyFormatPreset({
  editionId,
  edition,
  divisions,
  preset,
}: {
  editionId: string
  edition: Row
  divisions: readonly Row[]
  preset: FormatPreset
}): Promise<{ kept: number }> {
  await patchEdition(editionId, editionPatch(edition, preset))
  // With several divisions each one has its own format: staff edit them one by one.
  if (divisions.length > 1) return { kept: 0 }

  const { capacity, ...settings } = preset.division
  const current = divisions[0]
  const saved = current
    ? await patchEditionDivision(String(current.id), { capacity, settings })
    : await createEditionDivision(editionId, { name: "Main", slug: "main", isDefault: true, capacity, settings })
  const divisionId = String(saved.id ?? current?.id)
  const rounds = rowsOf(await listRounds(toEntityId(editionId)))
    .filter((round) => String(round.division_id) === divisionId)
  const codeOf = (round: Row) => normalizeEnabledRoundCodes([asRecord(round.settings)?.code])[0]
  for (const round of rounds) {
    const code = codeOf(round)
    const bestOf = code && preset.roundBestOf[code]
    const roundSettings = asRecord(round.settings) ?? {}
    const draft = asRecord(roundSettings.draft) ?? {}
    if (!code || (!bestOf && draft.bestOf == null)) continue
    const series = bestOf ?? preset.rules.bestOf
    await patchRound(String(round.id), {
      settings: { ...roundSettings, draft: { ...draft, bestOf: series, firstTo: firstToFromSeries(undefined, series) } },
    })
  }
  // The server keeps rounds that already have a mappool or dates.
  return { kept: rounds.filter((round) => {
    const code = codeOf(round)
    return code != null && !preset.division.enabledRoundCodes.includes(code)
  }).length }
}
