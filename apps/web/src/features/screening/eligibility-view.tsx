"use client"

import {
  Button,
  Input,
  Panel,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { CountryRegionPicker } from "@/components/country-region-picker"
import { FormField } from "@/components/form-field"
import { FilterSelect, ListFilters } from "@/components/list-filters"
import { CatalogSearch } from "@/features/catalogs/catalog-search"
import { EligibilityEvalPanel, EligibilityRulesPanel } from "@/components/eligibility-result-panel"
import { labelOf } from "@/components/resource-list"
import { asRecord } from "@/lib/format-record"
import { localEvaluate } from "@/features/screening/eligibility-model"
import type { EligibilityPageModel } from "@/features/screening/use-eligibility-page"

export function EligibilityView({ model }: { model: EligibilityPageModel }) {
  const {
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
  } = model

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
          <Text muted>{t("dashboard:eligibility.optionalHint")}</Text>
        </Stack>
        <div className="page-grid page-grid--cards">
          <FormField
            label={t("dashboard:eligibility.minRank")}
            description={t("dashboard:eligibility.minRankHint")}
          >
            <Input
              value={minRank}
              onChange={(e) => setMinRank(e.target.value)}
              placeholder={t("dashboard:eligibility.openPlaceholder")}
            />
          </FormField>
          <FormField
            label={t("dashboard:eligibility.maxRank")}
            description={t("dashboard:eligibility.maxRankHint")}
          >
            <Input
              value={maxRank}
              onChange={(e) => setMaxRank(e.target.value)}
              placeholder={t("dashboard:eligibility.openPlaceholder")}
            />
          </FormField>
          <FormField
            label={t("dashboard:settings.maxPp")}
            description={t("dashboard:eligibility.maxPpHint")}
          >
            <Input
              value={maxPerformance}
              onChange={(e) => setMaxPerformance(e.target.value)}
              placeholder={t("dashboard:eligibility.openPlaceholder")}
            />
          </FormField>
          <FormField
            label={t("dashboard:settings.minAccountAge")}
            description={t("dashboard:eligibility.minAccountAgeHint")}
          >
            <Input
              value={minAccountAge}
              onChange={(e) => setMinAccountAge(e.target.value)}
              placeholder={t("dashboard:eligibility.openPlaceholder")}
            />
          </FormField>
          <FormField
            label={t("dashboard:settings.minPlayTime")}
            description={t("dashboard:eligibility.minPlayTimeHint")}
          >
            <Input
              value={minPlayTime}
              onChange={(e) => setMinPlayTime(e.target.value)}
              placeholder={t("dashboard:eligibility.openPlaceholder")}
            />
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
