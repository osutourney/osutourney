"use client"

import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { getEdition, getTournament, patchEdition } from "@/lib/dashboard-api"
import { listEditionDivisions, patchEditionDivision } from "@/lib/divisions-api"
import { effectiveModules, readEditionSettings, readTournamentSettings } from "@/lib/edition-config"
import { useRuleImpact } from "@/components/use-rule-impact"
import { toEntityId } from "@/lib/public-id"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { asRecord } from "@/lib/format-record"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { useUrlFilters } from "@/lib/use-url-filters"
import { countriesFromStored, numberOrNull } from "@/features/screening/eligibility-model"
import { patchedEditionSettings, readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

export function useEligibilityPage() {
  const { t } = useSiteI18n()
  const { edition_id, tournament_id } = useParams<{ edition_id: string; tournament_id: string }>()
  const notify = useNotify()
  const qc = useQueryClient()
  useEditionRealtime(edition_id, ["dash-edition", "division-assignment"], ["eligibility", "edition", "division"])

  // `?division=` deep-links from a division's "Edit eligibility" action. Empty = All (shared).
  const filters = useUrlFilters(["q", "division"] as const, { searchKey: "q" })
  const divisionFilter = filters.values.division
  const [minRank, setMinRank] = useState("")
  const [maxRank, setMaxRank] = useState("")
  const [maxPerformance, setMaxPerformance] = useState("")
  const [minAccountAge, setMinAccountAge] = useState("")
  const [minPlayTime, setMinPlayTime] = useState("")
  const [countries, setCountries] = useState<string[]>([])
  const [playerId, setPlayerId] = useState("")
  const [playerLabel, setPlayerLabel] = useState("")
  const [playerProfile, setPlayerProfile] = useState<Record<string, unknown>>({})
  const [evalResult, setEvalResult] = useState<unknown>(null)

  const edition = useQuery({
    queryKey: ["dash-edition", edition_id],
    queryFn: () => getEdition(edition_id),
  })
  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
  })
  const tournament = useQuery({
    queryKey: ["dash-tournament", tournament_id],
    queryFn: () => getTournament(tournament_id),
    enabled: Boolean(tournament_id),
  })
  const multiDivisionEnabled = useMemo(
    () =>
      effectiveModules(
        readTournamentSettings(tournament.data?.settings),
        readEditionSettings(edition.data?.settings),
      ).multiDivision,
    [tournament.data?.settings, edition.data?.settings],
  )

  const divisionRows = divisions.data ?? []
  const divisionChoices = divisionRows.map((row) => ({ value: String(row.id), label: labelOf(row) }))
  const effectiveDivisionFilter = multiDivisionEnabled ? divisionFilter : ""
  const activeDivision = divisionRows.find((row) => String(row.id) === effectiveDivisionFilter) ?? null

  const storedEligibility = useMemo(
    () => readStoredEditionSettings(edition.data?.settings).eligibility ?? {},
    [edition.data],
  )

  // All = shared edition defaults (settings + columns); a division = eligibility_rules.
  const scopeRules = useMemo((): Record<string, unknown> => {
    if (activeDivision) {
      return asRecord(activeDivision.eligibilityRules) ?? {}
    }
    const fromSettings = asRecord(storedEligibility.rules) ?? storedEligibility
    const editionRow = edition.data
    return {
      minRank: fromSettings.minRank ?? editionRow?.minRank ?? null,
      maxRank: fromSettings.maxRank ?? editionRow?.maxRank ?? null,
      maxPp: fromSettings.maxPp ?? fromSettings.maxPerformance ?? null,
      maxPerformance: fromSettings.maxPerformance ?? fromSettings.maxPp ?? null,
      minAccountAge: fromSettings.minAccountAge ?? null,
      minPlayTime: fromSettings.minPlayTime ?? null,
      countries:
        Array.isArray(fromSettings.countries) && fromSettings.countries.length > 0
          ? fromSettings.countries
          : editionRow?.countries ?? [],
    }
  }, [activeDivision, storedEligibility, edition.data])

  useEffect(() => {
    const raw = scopeRules
    const valueOf = (...keys: string[]) => {
      for (const key of keys) {
        if (raw[key] != null && !Array.isArray(raw[key])) return String(raw[key])
      }
      return ""
    }
    setMinRank(valueOf("minRank"))
    setMaxRank(valueOf("maxRank"))
    setMaxPerformance(valueOf("maxPp", "maxPerformance"))
    setMinAccountAge(valueOf("minAccountAge"))
    setMinPlayTime(valueOf("minPlayTime"))
    setCountries(countriesFromStored(raw.countries))
    setEvalResult(null)
  }, [scopeRules])

  const rulesPayload = () => ({
    minRank: numberOrNull(minRank),
    maxRank: numberOrNull(maxRank),
    maxPp: numberOrNull(maxPerformance),
    maxPerformance: numberOrNull(maxPerformance),
    minAccountAge: numberOrNull(minAccountAge),
    minPlayTime: numberOrNull(minPlayTime),
    countries,
  })

  const { confirmRuleChange } = useRuleImpact(edition_id)
  const saveDefaults = useMutation({
    mutationFn: async () => {
      const payload = rulesPayload()
      const change = {
        minRank: payload.minRank, maxRank: payload.maxRank, countries: payload.countries,
        maxPerformance: payload.maxPerformance,
      }
      const scope = activeDivision ? { division_id: toEntityId(String(activeDivision.id)) } : {}
      if (!(await confirmRuleChange({ ...change, ...scope }))) return false
      if (activeDivision) {
        await patchEditionDivision(String(activeDivision.id), { rules: { ...scopeRules, ...payload } })
        return true
      }
      // Persist columns used by screening + settings.eligibility for extras (PP, etc.).
      await patchEdition(edition_id, {
        minRank: payload.minRank,
        maxRank: payload.maxRank,
        countries: payload.countries,
        settings: patchedEditionSettings(edition.data?.settings, { eligibility: payload }),
      })
      return true
    },
    onSuccess: (saved) => {
      if (!saved) return
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", edition_id] })
      void qc.invalidateQueries({ queryKey: ["division-assignment"] })
    },
    onError: (e) => notify.error(e),
  })

  return {
    t,
    filters,
    divisionFilter,
    minRank,
    setMinRank,
    maxRank,
    setMaxRank,
    maxPerformance,
    setMaxPerformance,
    minAccountAge,
    setMinAccountAge,
    minPlayTime,
    setMinPlayTime,
    countries,
    setCountries,
    playerId,
    setPlayerId,
    playerLabel,
    setPlayerLabel,
    playerProfile,
    setPlayerProfile,
    evalResult,
    setEvalResult,
    multiDivisionEnabled,
    divisionChoices,
    activeDivision,
    rulesPayload,
    saveDefaults,
  }
}

export type EligibilityPageModel = ReturnType<typeof useEligibilityPage>
