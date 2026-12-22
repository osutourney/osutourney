"use client"

import {
  EmptyState,
  LoadingState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Text,
} from "@osutourney/ui"
import { cn } from "@osutourney/ui"
import type { ReactNode } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export type DataColumn<T> = {
  key: string
  header: ReactNode
  cell: (row: T) => ReactNode
  className?: string
}

export function DataTable<T extends { id?: unknown }>({
  columns,
  rows,
  loading,
  error,
  emptyTitle,
  emptyDescription,
  rowKey,
  actions,
  wrapClassName,
}: {
  columns: DataColumn<T>[]
  rows: T[]
  loading?: boolean
  error?: string | null
  emptyTitle?: string
  emptyDescription?: string
  rowKey?: (row: T, index: number) => string
  actions?: (row: T) => ReactNode
  wrapClassName?: string
}) {
  const { t } = useSiteI18n()
  if (loading) return <LoadingState />
  if (error) return <Text className="toast--error">{error}</Text>
  if (rows.length === 0) {
    return <EmptyState title={emptyTitle ?? t("dashboard:common.empty")} description={emptyDescription} />
  }

  const cols = actions
    ? [
        ...columns,
        {
          key: "__actions",
          header: "",
          cell: (row: T) => actions(row),
          className: "table__cell--actions",
        } satisfies DataColumn<T>,
      ]
    : columns

  const table = (
    <Table className={wrapClassName ? "data-table" : undefined}>
      <TableHeader>
        <TableRow>
          {cols.map((col) => (
            <TableHead key={col.key} className={col.className}>
              {col.header}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => (
          <TableRow key={rowKey?.(row, index) ?? String(row.id ?? index)}>
            {cols.map((col) => (
              <TableCell key={col.key} className={col.className}>
                {col.cell(row)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )

  if (wrapClassName) {
    return <div className={cn("dash-table-wrap", wrapClassName)}>{table}</div>
  }

  return table
}
