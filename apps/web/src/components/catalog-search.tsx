"use client"

import { Combobox, Stack, Text, type ComboboxOption } from "@osutourney/ui"
import { useEffect, useMemo, useState } from "react"
import {
  searchCatalog,
  type CatalogItem,
  type CatalogResource,
} from "@/features/catalogs/catalogs"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { EntityThumb } from "@/components/entity"

function itemLabel(item: CatalogItem): string {
  return String(item.label ?? item.username ?? item.name ?? item.id)
}

/**
 * Async catalog searcher: type to query, pick a suggestion from the Combobox list.
 */
export function CatalogSearch({
  resource,
  placeholder = "Search…",
  onSelect,
  valueLabel,
}: {
  resource: CatalogResource
  placeholder?: string
  onSelect: (item: CatalogItem) => void
  valueLabel?: string
}) {
  const { t } = useSiteI18n()
  const [q, setQ] = useState(valueLabel ?? "")
  const [items, setItems] = useState<CatalogItem[]>([])

  useEffect(() => {
    setQ(valueLabel ?? "")
  }, [valueLabel])

  useEffect(() => {
    if (q.trim().length < 1) {
      setItems([])
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      void searchCatalog(resource, q.trim())
        .then((res) => {
          if (!cancelled) setItems(res)
        })
        .catch(() => {
          if (!cancelled) setItems([])
        })
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [q, resource])

  const options = useMemo<ComboboxOption[]>(() => {
    return items.map((item) => {
      const label = itemLabel(item)
      if (resource !== "users") return label
      const avatar = typeof item.avatarUrl === "string" ? item.avatarUrl : null
      return {
        value: label,
        label,
        leading: (
          <EntityThumb kind="avatar" src={avatar} name={String(item.username ?? label)} />
        ),
      }
    })
  }, [items, resource])

  return (
    <Stack spacing="tight">
      {valueLabel ? <Text muted>{valueLabel}</Text> : null}
      <Combobox
        value={q}
        options={options}
        placeholder={placeholder}
        emptyText={t("dashboard:index.noResults")}
        aria-label={placeholder}
        onValueChange={(next) => {
          setQ(next)
          const match = items.find((item) => itemLabel(item) === next)
          if (match) onSelect(match)
        }}
      />
    </Stack>
  )
}
