"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useCallback, useMemo } from "react"

export type UrlFilters<K extends string> = {
  /** Current value per key; an empty string means "not filtered". */
  values: Record<K, string>
  /** Update one or more filters. An empty value removes the param. */
  set: (patch: Partial<Record<K, string>>) => void
  clear: () => void
  /** Number of filters with a value, excluding the free-text search key. */
  activeCount: number
}

/**
 * List filters kept in the query string so a filtered view can be shared and
 * survives back/forward navigation.
 */
export function useUrlFilters<K extends string>(
  keys: readonly K[],
  options: { searchKey?: K } = {},
): UrlFilters<K> {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()

  const values = useMemo(() => {
    const out = {} as Record<K, string>
    for (const key of keys) out[key] = params.get(key) ?? ""
    return out
  }, [keys, params])

  const write = useCallback(
    (next: URLSearchParams) => {
      const qs = next.toString()
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    },
    [pathname, router],
  )

  const set = useCallback(
    (patch: Partial<Record<K, string>>) => {
      const next = new URLSearchParams(params.toString())
      for (const [key, value] of Object.entries(patch) as [K, string | undefined][]) {
        if (value) next.set(key, value)
        else next.delete(key)
      }
      // A new filter starts the list again on the first page.
      next.delete("page")
      next.delete("wpage")
      next.delete("tpage")
      next.delete("epage")
      next.delete("upage")
      next.delete("mpage")
      write(next)
    },
    [params, write],
  )

  const clear = useCallback(() => {
    const next = new URLSearchParams(params.toString())
    for (const key of keys) next.delete(key)
    next.delete("page")
    next.delete("wpage")
    next.delete("tpage")
    next.delete("epage")
    next.delete("upage")
    next.delete("mpage")
    write(next)
  }, [keys, params, write])

  const activeCount = keys.filter((key) => key !== options.searchKey && values[key]).length

  return { values, set, clear, activeCount }
}
