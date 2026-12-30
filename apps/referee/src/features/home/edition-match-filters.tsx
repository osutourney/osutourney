import { t as i18nT, type Locale } from "@osutourney/i18n"
import { FilterSelect, ListFilters } from "@osutourney/ui"
import type { useEditionMatches } from "./use-edition-matches"

type EditionMatchFiltersProps = {
  locale: Locale
  filters: ReturnType<typeof useEditionMatches>["filters"]
}

export function EditionMatchFilters({ locale, filters }: EditionMatchFiltersProps) {
  const {
    search,
    setSearch,
    divisionFilter,
    setDivisionFilter,
    roundFilter,
    setRoundFilter,
    statusFilter,
    setStatusFilter,
    showDivision,
    divisionOptions,
    roundOptions,
    statusOptions,
    activeCount,
    clearFilters,
  } = filters

  return (
    <ListFilters
      search={search}
      onSearchChange={setSearch}
      searchPlaceholder={i18nT(locale, "dashboard:matches.filterPlaceholder")}
      activeCount={activeCount}
      onClear={clearFilters}
      labels={{
        search: i18nT(locale, "dashboard:list.search"),
        allFilters: i18nT(locale, "dashboard:list.allFilters"),
        clearFilters: i18nT(locale, "dashboard:list.clearFilters"),
      }}
    >
      {showDivision ? (
        <FilterSelect
          label={i18nT(locale, "dashboard:rows.division")}
          value={divisionFilter}
          onChange={setDivisionFilter}
          options={divisionOptions}
          allLabel={i18nT(locale, "dashboard:list.all")}
        />
      ) : null}
      <FilterSelect
        label={i18nT(locale, "dashboard:common.colRound")}
        value={roundFilter}
        onChange={setRoundFilter}
        options={roundOptions}
        allLabel={i18nT(locale, "dashboard:list.all")}
      />
      <FilterSelect
        label={i18nT(locale, "dashboard:common.colStatus")}
        value={statusFilter}
        onChange={setStatusFilter}
        options={statusOptions}
        allLabel={i18nT(locale, "dashboard:list.all")}
      />
    </ListFilters>
  )
}
