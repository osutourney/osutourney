import { createContext } from "react"

/** What the components of a sheet get from the page that shows it. */
export const SheetContext = createContext<{
  /** Language the sheet was written in. */
  locale?: string
  /** Shows a page with other filters in place of this one; without it (editor preview) nothing loads. */
  applyFilters?: (href: string) => void
}>({})
