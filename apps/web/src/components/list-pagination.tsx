"use client"

import { ListPagination as UiListPagination } from "@osutourney/ui"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { pageRange } from "@/lib/paged-list"

export function ListPagination({
  page,
  limit,
  total,
  pages,
  shown,
  disabled,
  onPageChange,
  onLimitChange,
}: {
  page: number
  limit: number
  total: number
  pages: number
  shown: number
  disabled?: boolean
  onPageChange: (page: number) => void
  onLimitChange: (limit: number) => void
}) {
  const { t } = useSiteI18n()
  const range = pageRange(page, limit, total, shown)
  return (
    <UiListPagination
      page={page}
      pages={pages}
      total={total}
      limit={limit}
      from={range.from}
      to={range.to}
      disabled={disabled}
      onPageChange={onPageChange}
      onLimitChange={onLimitChange}
      labels={{
        nav: t("dashboard:list.pagination"),
        range: t("dashboard:list.pageRange", {
          from: range.from,
          to: range.to,
          total,
        }),
        page: t("dashboard:list.pageStatus", { page, pages }),
        previous: t("dashboard:list.previousPage"),
        next: t("dashboard:list.nextPage"),
        pageSize: t("dashboard:list.pageSize"),
        pageSizeOption: (size) => t("dashboard:list.pageSizeOption", { size }),
        goTo: t("dashboard:list.goToPage"),
        go: t("dashboard:list.go"),
        pageOf: t("dashboard:list.pageOf", { pages }),
        pageNumber: (value) => t("dashboard:list.pageNumber", { page: value }),
      }}
    />
  )
}
