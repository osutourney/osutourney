"use client"

import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  Button,
  Input,
  Panel,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { CountryRegionPicker } from "@/components/country-region-picker"
import { FormField } from "@/components/form-field"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import {
  getEdition,
  getTournament,
  patchEdition,
} from "@/features/dashboard/api"
import { FilterSelect, ListFilters } from "@/components/list-filters"
import { listEditionDivisions, patchEditionDivision } from "@/features/divisions/api"
import { CatalogSearch } from "@/components/catalog-search"
import {
  effectiveModules,
  readEditionSettings,
  readTournamentSettings,
} from "@/features/settings/config"
import { useNotify } from "@/components/notify/toast"
import { EligibilityEvalPanel, EligibilityRulesPanel } from "@/components/eligibility-result-panel"
import { labelOf } from "@/components/resource-list"
import { asRecord } from "@/lib/format-record"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { useUrlFilters } from "@/lib/use-url-filters"

function numberOrNull(value: string): number | null {
  if (!value.trim()) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function countriesFromStored(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).map((c) => c.toUpperCase()).filter(Boolean)
  if (typeof value === "string") {
    return value
      .split(",")
      .map((entry) => entry.trim().toUpperCase())
      .filter(Boolean)
  }
  return []
}

function localEvaluate(rules: Record<string, unknown>, profile: Record<string, unknown>) {
  const reasons: string[] = []
  let eligible = true
  const rank = profile.rank == null ? null : Number(profile.rank)
  const minRank = rules.minRank == null ? null : Number(rules.minRank)
  const maxRank = rules.maxRank == null ? null : Number(rules.maxRank)
  if (minRank != null || maxRank != null) {
    if (rank == null || !Number.isFinite(rank)) {
      eligible = false
      reasons.push("rank is required")
    } else if ((minRank != null && rank < minRank) || (maxRank != null && rank > maxRank)) {
      eligible = false
      reasons.push(`rank ${rank} outside range`)
    } else {
      reasons.push(`rank ${rank} fits`)
    }
  }
  return { eligible, reasons, rules }
}

export default function EligibilityPage() {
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

  const divisionRows = (divisions.data ?? []) as Record<string, unknown>[]
  const divisionChoices = divisionRows.map((row) => ({ value: String(row.id), label: labelOf(row) }))
  const effectiveDivisionFilter = multiDivisionEnabled ? divisionFilter : ""
  const activeDivision = divisionRows.find((row) => String(row.id) === effectiveDivisionFilter) ?? null

  const storedEligibility = useMemo(
    () => asRecord((edition.data as Record<string, unknown> | undefined)?.eligibility)
      ?? asRecord(asRecord(edition.data?.settings)?.eligibility)
      ?? {},
    [edition.data],
  )

  // All = shared edition defaults; a division = that division's eligibility_rules.
  const scopeRules = useMemo(() => {
    if (activeDivision) return asRecord(activeDivision.eligibility_rules ?? activeDivision.eligibilityRules) ?? {}
    return asRecord(storedEligibility.rules) ?? storedEligibility
  }, [activeDivision, storedEligibility])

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

  const saveDefaults = useMutation({
    mutationFn: () => {
      if (activeDivision) {
        const payload: Record<string, unknown> = { ...rulesPayload() }
        return patchEditionDivision(String(activeDivision.id), { rules: { ...scopeRules, ...payload } })
      }
      return patchEdition(edition_id, {
        eligibility: rulesPayload(),
        settings: {
          ...asRecord(edition.data?.settings),
          eligibility: rulesPayload(),
        },
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", edition_id] })
      void qc.invalidateQueries({ queryKey: ["division-assignment"] })
    },
    onError: (e) => notify.error(e),
  })

  return (
    <EditionPageChrome
      title={t("dashboard:eligibility.rulesTitle")}
      crumb={t("dashboard:eligibility.rulesTitle")}
      description={t("dashboard:eligibility.rulesDescription")}
    >
      <Stack spacing="loose">
        {multiDivisionEnabled ? (
          <ListFilters
            search={filters.values.q}
            onSearchChange={(q) => filters.set({ q })}
            searchPlaceholder={t("dashboard:eligibility.searchPlaceholder")}
            activeCount={filters.activeCount}
            onClear={filters.clear}
          >
            <FilterSelect
              label={t("dashboard:common.colDivision")}
              value={divisionFilter}
              onChange={(division) => filters.set({ division })}
              options={divisionChoices}
            />
          </ListFilters>
        ) : null}

        <Stack spacing="tight">
          <Text style={{ fontWeight: 600 }}>
            {activeDivision
              ? t("dashboard:eligibility.scopeDivision", { name: labelOf(activeDivision) })
              : t("dashboard:eligibility.scopeEdition")}
          </Text>
          <Text muted>
            {activeDivision
              ? t("dashboard:eligibility.scopeDivisionHint")
              : t("dashboard:eligibility.scopeAllHint")}
          </Text>
        </Stack>
        <div className="page-grid page-grid--cards">
          <FormField
            label={t("dashboard:eligibility.minRank")}
            description={t("dashboard:eligibility.minRankHint")}
          >
            <Input
              value={minRank}
              onChange={(e) => setMinRank(e.target.value)}
              placeholder={t("dashboard:eligibility.minRankExample")}
            />
          </FormField>
          <FormField
            label={t("dashboard:eligibility.maxRank")}
            description={t("dashboard:eligibility.maxRankHint")}
          >
            <Input
              value={maxRank}
              onChange={(e) => setMaxRank(e.target.value)}
              placeholder={t("dashboard:eligibility.maxRankExample")}
            />
          </FormField>
          <FormField
            label={t("dashboard:settings.maxPp")}
            description={t("dashboard:eligibility.maxPpHint")}
          >
            <Input value={maxPerformance} onChange={(e) => setMaxPerformance(e.target.value)} />
          </FormField>
          <FormField
            label={t("dashboard:settings.minAccountAge")}
            description={t("dashboard:eligibility.minAccountAgeHint")}
          >
            <Input value={minAccountAge} onChange={(e) => setMinAccountAge(e.target.value)} />
          </FormField>
          <FormField
            label={t("dashboard:settings.minPlayTime")}
            description={t("dashboard:eligibility.minPlayTimeHint")}
          >
            <Input value={minPlayTime} onChange={(e) => setMinPlayTime(e.target.value)} />
          </FormField>
        </div>
        <FormField
          label={t("dashboard:settings.countries")}
          description={t("dashboard:eligibility.countriesHint")}
        >
          <CountryRegionPicker value={countries} onChange={setCountries} />
        </FormField>
        <Toolbar>
          <Button loading={saveDefaults.isPending} onClick={() => saveDefaults.mutate()}>
            {t("dashboard:common.save")}
          </Button>
        </Toolbar>

        <Panel>
          <Panel.Header>
            <Text style={{ fontWeight: 600 }}>{t("dashboard:eligibility.evaluateTitle")}</Text>
          </Panel.Header>
          <Panel.Body>
            <Stack spacing="loose">
              <CatalogSearch
                resource="players"
                placeholder={t("dashboard:eligibility.playerPlaceholder")}
                valueLabel={playerLabel}
                onSelect={(item) => {
                  setPlayerId(item.id)
                  setPlayerLabel(String(item.label ?? item.name ?? item.id))
                  setPlayerProfile(asRecord(item) ?? {})
                  setEvalResult(null)
                }}
              />
              <Toolbar>
                <Button
                  disabled={!playerId}
                  onClick={() => setEvalResult(localEvaluate(rulesPayload(), playerProfile))}
                >
                  {t("dashboard:eligibility.evaluate")}
                </Button>
              </Toolbar>
              <EligibilityRulesPanel rules={rulesPayload()} />
              <EligibilityEvalPanel result={evalResult} />
            </Stack>
          </Panel.Body>
        </Panel>
      </Stack>
    </EditionPageChrome>
  )
}
