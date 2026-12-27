"use client"

import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react"
import { useEffect, useState } from "react"
import { pageWindow } from "../lib/page-window"
import { Button } from "./button"
import { Input } from "./input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select"

export const LIST_PAGE_SIZES = [10, 20, 50] as const

export type ListPaginationLabels = {
  nav: string
  range: string
  page: string
  previous: string
  next: string
  pageSize: string
  pageSizeOption: (size: number) => string
  goTo: string
  go: string
  pageOf: string
  pageNumber: (page: number) => string
}

export function ListPagination({
  page,
  pages,
  total,
  limit,
  from,
  to,
  disabled,
  labels,
  onPageChange,
  onLimitChange,
}: {
  page: number
  pages: number
  total: number
  limit: number
  from: number
  to: number
  disabled?: boolean
  labels: ListPaginationLabels
  onPageChange: (page: number) => void
  onLimitChange: (limit: number) => void
}) {
  const [draft, setDraft] = useState(String(page))
  useEffect(() => {
    setDraft(String(page))
  }, [page])

  if (total <= 0) return null

  const safePages = Math.max(1, pages)
  const windowItems = pageWindow(page, safePages)

  function jump(raw = draft) {
    const next = Number(raw)
    if (!Number.isFinite(next)) {
      setDraft(String(page))
      return
    }
    onPageChange(Math.min(Math.max(Math.trunc(next), 1), safePages))
  }

  return (
    <nav className="list-pagination" aria-label={labels.nav}>
      <div className="list-pagination__main">
        <div className="list-pagination__controls">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={labels.previous}
            disabled={disabled || page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            <IconChevronLeft size={16} aria-hidden />
            <span className="list-pagination__label">{labels.previous}</span>
          </Button>

          <ol className="list-pagination__pages">
            {windowItems.map((item, index) =>
              item === "gap" ? (
                <li key={`gap-${index}`} className="list-pagination__gap" aria-hidden>
                  …
                </li>
              ) : (
                <li key={item}>
                  <Button
                    type="button"
                    size="sm"
                    variant={item === page ? "secondary" : "ghost"}
                    className={
                      item === page
                        ? "list-pagination__page list-pagination__page--current"
                        : "list-pagination__page"
                    }
                    aria-label={labels.pageNumber(item)}
                    aria-current={item === page ? "page" : undefined}
                    disabled={disabled}
                    onClick={() => onPageChange(item)}
                  >
                    {item}
                  </Button>
                </li>
              ),
            )}
          </ol>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={labels.next}
            disabled={disabled || page >= safePages}
            onClick={() => onPageChange(page + 1)}
          >
            <span className="list-pagination__label">{labels.next}</span>
            <IconChevronRight size={16} aria-hidden />
          </Button>
        </div>

        <div className="list-pagination__tools">
          <p className="list-pagination__range">
            {labels.range
              .replace("{from}", String(from))
              .replace("{to}", String(to))
              .replace("{total}", String(total))}
          </p>

          <label className="list-pagination__field list-pagination__field--size">
            <span className="list-pagination__sr-only">{labels.pageSize}</span>
            <Select
              value={String(limit)}
              onValueChange={(value) => {
                const next = Number(value)
                if (Number.isFinite(next)) onLimitChange(next)
              }}
            >
              <SelectTrigger size="sm" aria-label={labels.pageSize}>
                <SelectValue>{labels.pageSizeOption(limit)}</SelectValue>
              </SelectTrigger>
              <SelectContent align="end">
                {LIST_PAGE_SIZES.map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {labels.pageSizeOption(size)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>

          <label className="list-pagination__field list-pagination__field--jump">
            <span className="list-pagination__sr-only">{labels.goTo}</span>
            <Input
              inputMode="numeric"
              value={draft}
              disabled={disabled}
              aria-label={labels.goTo}
              className="list-pagination__jump-input"
              onChange={(event) => setDraft(event.target.value)}
              onBlur={() => jump()}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  jump(event.currentTarget.value)
                }
              }}
            />
            <span className="list-pagination__jump-suffix" aria-hidden>
              {labels.pageOf.replace("{pages}", String(safePages))}
            </span>
          </label>
        </div>
      </div>
    </nav>
  )
}
