export type PageWindowItem = number | "gap"

/** Compact page list: 1 … 4 5 6 … 20. Short lists show every page. */
export function pageWindow(page: number, pages: number): PageWindowItem[] {
  const total = Math.max(1, pages)
  const current = Math.min(Math.max(page, 1), total)
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1)

  const items: PageWindowItem[] = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  if (start > 2) items.push("gap")
  for (let value = start; value <= end; value += 1) items.push(value)
  if (end < total - 1) items.push("gap")
  items.push(total)
  return items
}
