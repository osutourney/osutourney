"use client"

import { Children, isValidElement, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { FilterSelect, ListFilters } from "@/components/list-filters"
import { isPicker, PickerControl, SETTLE_MS, settles, SheetField, startValue, type SheetFieldProps } from "./bbx-field"
import { SheetContext } from "./sheet-context"

type NamedField = SheetFieldProps & { name: string }

/** The `[field]`s a sheet wrote in the bar, at any depth. */
export function fieldsOf(children: ReactNode): NamedField[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement<{ children?: ReactNode }>(child)) return []
    if (child.type !== SheetField) return fieldsOf(child.props.children)
    const field = child.props as SheetFieldProps
    return field.name ? [field as NamedField] : []
  })
}

/** A list with an "all" option: it counts as a filter in use, and is cleared with the others. */
const isFilter = (field: SheetFieldProps) => field.type === "select" && field.placeholder !== undefined

/** Query of the page with these filters; empty ones are left out. */
export function filterQuery(values: Record<string, string>): string {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(values)) if (value.trim()) query.append(name, value.trim())
  return query.size ? `?${query}` : ""
}

/**
 * `[filters]`: the filter bar of the site (`ListFilters`) with the fields of the sheet. The
 * search field is its search box, a list with a placeholder (its "all" option) one of its filters, any other list
 * or picker a control beside them. They live in the URL and apply on change.
 */
export function SheetFilterBar({ children }: { children?: ReactNode }) {
  const { locale, applyFilters } = useContext(SheetContext)
  const fields = fieldsOf(children)
  const search = fields.find((field) => field.type === "search")
  const searchName = search?.name
  const filters = fields.filter(isFilter)
  const applied = JSON.stringify(Object.fromEntries(fields.map((field) => [field.name, startValue(field)])))
  const [values, setValues] = useState<Record<string, string>>(() => JSON.parse(applied))
  const settling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    const next = JSON.parse(applied) as Record<string, string>
    setValues((current) => {
      const typed = searchName === undefined ? undefined : current[searchName]
      // The results of a search arrive while the visitor types the next one, or a space.
      const keep = typed !== undefined && (settling.current !== undefined || typed.trim() === next[searchName!])
      return keep ? { ...next, [searchName!]: typed } : next
    })
  }, [applied, searchName])
  useEffect(() => () => clearTimeout(settling.current), [])

  const change = (changes: Record<string, string>, wait = false) => {
    const next = { ...values, ...changes }
    setValues(next)
    clearTimeout(settling.current)
    const apply = () => {
      settling.current = undefined
      applyFilters?.(`${window.location.pathname}${filterQuery(next)}`)
    }
    if (wait) settling.current = setTimeout(apply, SETTLE_MS)
    else apply()
  }

  const controls = fields.filter(isPicker)
  return (
    <ListFilters
      locale={locale}
      search={searchName === undefined ? "" : (values[searchName] ?? "")}
      searchPlaceholder={search?.placeholder}
      onSearchChange={searchName === undefined ? undefined : (next) => change({ [searchName]: next }, true)}
      activeCount={filters.filter((field) => values[field.name]).length}
      onClear={() =>
        change(Object.fromEntries([...filters, ...(search ? [search] : [])].map((field) => [field.name, ""])))}
    >
      {controls.length
        ? controls.map((field) => {
            const label = field.label ?? field.name
            const value = values[field.name] ?? ""
            return isFilter(field) ? (
              <FilterSelect
                key={field.name}
                label={label}
                value={value}
                allLabel={field.placeholder}
                options={field.options ?? []}
                onChange={(next) => change({ [field.name]: next })}
              />
            ) : (
              <div key={field.name} className="list-filters__field">
                <span className="list-filters__label">{label}</span>
                <PickerControl
                  field={{ ...field, label }}
                  value={value}
                  size="sm"
                  onChange={(next) => change({ [field.name]: next }, settles(field))}
                />
              </div>
            )
          })
        : null}
    </ListFilters>
  )
}
