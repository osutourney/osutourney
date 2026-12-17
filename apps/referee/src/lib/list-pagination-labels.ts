import { t as i18nT, type Locale } from "@osutourney/i18n"
import type { ListPaginationLabels } from "@osutourney/ui"
import { pageRange } from "./paged-list"

export function refereeListPaginationLabels(
  locale: Locale,
  page: number,
  pages: number,
  from: number,
  to: number,
  total: number,
): ListPaginationLabels {
  return {
    nav: i18nT(locale, "dashboard:list.pagination"),
    range: i18nT(locale, "dashboard:list.pageRange", { from, to, total }),
    page: i18nT(locale, "dashboard:list.pageStatus", { page, pages }),
    previous: i18nT(locale, "dashboard:list.previousPage"),
    next: i18nT(locale, "dashboard:list.nextPage"),
    pageSize: i18nT(locale, "dashboard:list.pageSize"),
    pageSizeOption: (size) => i18nT(locale, "dashboard:list.pageSizeOption", { size }),
    goTo: i18nT(locale, "dashboard:list.goToPage"),
    go: i18nT(locale, "dashboard:list.go"),
    pageOf: i18nT(locale, "dashboard:list.pageOf", { pages }),
    pageNumber: (value) => i18nT(locale, "dashboard:list.pageNumber", { page: value }),
  }
}

export function refereePageRange(page: number, limit: number, total: number, shown: number) {
  return pageRange(page, limit, total, shown)
}
