"use client"

import { IconChevronDown, IconFilter, IconSearch, IconFilterOff } from "@tabler/icons-react"
import { useId, useState, type ReactNode } from "react"
import { Badge } from "./badge"
import { useUiLabels } from "../lib/ui-labels"
import { Button, IconButton } from "./button"
import { Input } from "./input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select"

export type FilterSelectOption = {
  value: string
  label: string
}

export type ListFiltersLabels = {
  search?: string
  allFilters?: string
  clearFilters?: string
}

/**
 * Search + filter row shared across web dashboard and desktop referee lists.
 * Selects go in `children` and toggle in a simple accordion below the search row.
 */
export function ListFilters({
  search,
  onSearchChange,
  searchPlaceholder,
  activeCount,
  onClear,
  labels,
  defaultOpen,
  children,
}: {
  search: string
  /** Without it there is no search box. */
  onSearchChange?: (value: string) => void
  searchPlaceholder?: string
  /** Filters in use besides the search text; drives the badge and clear button. */
  activeCount: number
  onClear: () => void
  labels?: ListFiltersLabels
  /** Start expanded (defaults to `activeCount > 0`). */
  defaultOpen?: boolean
  children?: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen ?? activeCount > 0)
  const panelId = useId()
  const canClear = activeCount > 0 || search.length > 0
  const searchLabel = searchPlaceholder ?? labels?.search ?? "Search…"

  return (
    <div className="list-filters">
      <div className="list-filters__top">
        {onSearchChange ? (
          <label className="list-filters__search">
            <IconSearch size={16} aria-hidden />
            <Input
              type="search"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder={searchLabel}
              aria-label={searchLabel}
            />
          </label>
        ) : null}
        {children ? (
          <Button
            type="button"
            variant="outline"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((current) => !current)}
          >
            <IconFilter size={16} aria-hidden />
            {labels?.allFilters ?? "All filters"}
            {activeCount > 0 ? <Badge variant="secondary">{activeCount}</Badge> : null}
            <IconChevronDown
              size={16}
              aria-hidden
              className={
                open
                  ? "list-filters__chevron list-filters__chevron--open"
                  : "list-filters__chevron"
              }
            />
          </Button>
        ) : null}
        {canClear ? (
          <IconButton
            type="button"
            variant="ghost"
            size="icon"
            aria-label={labels?.clearFilters ?? "Clear"}
            onClick={onClear}
          >
            <IconFilterOff aria-hidden />
          </IconButton>
        ) : null}
      </div>
      {children ? (
        <div id={panelId} className="list-filters__row" hidden={!open}>
          {children}
        </div>
      ) : null}
    </div>
  )
}

const ALL = "__all__"

/** One select for `ListFilters`; picking "All" clears the filter (empty string). */
export function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel: allLabelProp,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: FilterSelectOption[]
  allLabel?: string
}) {
  const uiLabels = useUiLabels()
  const allLabel = allLabelProp ?? uiLabels.all
  const currentValue = value || ALL
  // Options often come from the current result page (facets). While that reloads or fails,
  // keep the picked value listed so the trigger never falls back to "All" for an active filter.
  const missing = currentValue !== ALL && !options.some((opt) => opt.value === currentValue)
  const allOptions: FilterSelectOption[] = [
    { value: ALL, label: allLabel },
    ...options,
    ...(missing ? [{ value: currentValue, label: currentValue }] : []),
  ]
  const currentLabel =
    allOptions.find((opt) => opt.value === currentValue)?.label ?? allLabel

  return (
    <div className="list-filters__field">
      <span className="list-filters__label">{label}</span>
      <Select
        value={currentValue}
        onValueChange={(next) => onChange(!next || next === ALL ? "" : String(next))}
      >
        <SelectTrigger size="sm" aria-label={label}>
          <SelectValue>{currentLabel}</SelectValue>
        </SelectTrigger>
        <SelectContent align="start">
          {allOptions.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** Result counter shown under the filters, e.g. "12 of 40". */
export function ListCount({
  shown,
  total,
  label,
}: {
  shown: number
  total: number
  label?: string
}) {
  return (
    <p className="list-filters__count" aria-live="polite">
      {label ?? (shown === total ? `${total}` : `${shown} / ${total}`)}
    </p>
  )
}
