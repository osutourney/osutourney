"use client"

import {
  FilterSelect as UiFilterSelect,
  ListCount as UiListCount,
  ListFilters as UiListFilters,
  type FilterSelectOption,
} from "@osutourney/ui"
import type { ReactNode } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/**
 * Search + filter row shared by dashboard lists. Thin i18n wrapper around `@osutourney/ui`.
 */
export function ListFilters({
  locale,
  search,
  onSearchChange,
  searchPlaceholder,
  activeCount,
  onClear,
  children,
}: {
  /** Language, when it is not the one of the page. */
  locale?: string
  search: string
  /** Without it there is no search box. */
  onSearchChange?: (value: string) => void
  searchPlaceholder?: string
  /** Filters in use besides the search text; drives the badge and the clear button. */
  activeCount: number
  onClear: () => void
  children?: ReactNode
}) {
  const { t } = useSiteI18n(locale)
  return (
    <UiListFilters
      search={search}
      onSearchChange={onSearchChange}
      searchPlaceholder={searchPlaceholder}
      activeCount={activeCount}
      onClear={onClear}
      labels={{
        search: t("dashboard:list.search"),
        allFilters: t("dashboard:list.allFilters"),
        clearFilters: t("dashboard:list.clearFilters"),
      }}
    >
      {children}
    </UiListFilters>
  )
}

/** One select for `ListFilters`; picking "All" clears the filter (empty string). */
export function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: FilterSelectOption[]
  allLabel?: string
}) {
  const { t } = useSiteI18n()
  return (
    <UiFilterSelect
      label={label}
      value={value}
      onChange={onChange}
      options={options}
      allLabel={allLabel ?? t("dashboard:list.all")}
    />
  )
}

/** Result counter shown under the filters, e.g. "12 of 40". */
export function ListCount({ shown, total }: { shown: number; total: number }) {
  const { t } = useSiteI18n()
  return (
    <UiListCount
      shown={shown}
      total={total}
      label={
        shown === total
          ? t("dashboard:list.count", { count: total })
          : t("dashboard:list.countFiltered", { shown, total })
      }
    />
  )
}
