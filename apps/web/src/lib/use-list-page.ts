"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useCallback, useMemo } from "react"
import { DEFAULT_LIST_LIMIT } from "@/lib/paged-list"

const PAGE_SIZES = new Set([10, 20, 50])

function readPage(raw: string | null): number {
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1) return 1
  return value
}

function readLimit(raw: string | null): number {
  const value = Number(raw)
  if (PAGE_SIZES.has(value)) return value
  return DEFAULT_LIST_LIMIT
}

/** Page and page size kept in the query string next to list filters. */
export function useListPage(pageKey = "page") {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const page = readPage(params.get(pageKey))
  const limit = readLimit(params.get("limit"))

  const write = useCallback(
    (next: URLSearchParams) => {
      const qs = next.toString()
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    },
    [pathname, router],
  )

  const setPage = useCallback(
    (nextPage: number) => {
      const next = new URLSearchParams(params.toString())
      if (nextPage <= 1) next.delete(pageKey)
      else next.set(pageKey, String(nextPage))
      write(next)
    },
    [pageKey, params, write],
  )

  const setLimit = useCallback(
    (nextLimit: number) => {
      const next = new URLSearchParams(params.toString())
      next.delete(pageKey)
      if (nextLimit === DEFAULT_LIST_LIMIT) next.delete("limit")
      else next.set("limit", String(nextLimit))
      write(next)
    },
    [pageKey, params, write],
  )

  return useMemo(
    () => ({ page, limit, setPage, setLimit }),
    [page, limit, setPage, setLimit],
  )
}
