"use client"

import { EmptyState, Panel, Text } from "@osutourney/ui"
import { DataTable } from "@/components/data-table"
import { asRecord, asRecordArray, formatCell, pickScalarFields } from "@/lib/format-record"

export function RecordDetail({
  title,
  data,
  empty = "No data",
  fields,
  exclude = ["createdAt", "created_at", "updatedAt", "updated_at"],
  nestedTables,
}: {
  title?: string
  data: unknown
  empty?: string
  fields?: string[]
  exclude?: string[]
  nestedTables?: Array<{
    key: string
    header: string
    columns: Array<{ key: string; header: string }>
  }>
}) {
  const record = asRecord(data)
  if (!record) {
    return <EmptyState compact title={empty} />
  }

  const scalars = pickScalarFields(record, {
    include: fields,
    exclude,
  })

  return (
    <Panel>
      {title ? (
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>{title}</Text>
        </Panel.Header>
      ) : null}
      <Panel.Body>
        {scalars.length ? (
          <dl className="record-detail">
            {scalars.map((row) => (
              <div key={row.key} className="record-detail__row">
                <dt className="record-detail__key">{row.key}</dt>
                <dd className="record-detail__value">{row.value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <EmptyState compact title="No scalar fields" />
        )}
        {nestedTables?.map((table) => {
          const rows = asRecordArray(record[table.key])
          if (!rows.length) return null
          return (
            <DataTable
              key={table.key}
              rows={rows}
              emptyTitle={`No ${table.header.toLowerCase()}`}
              columns={table.columns.map((col) => ({
                key: col.key,
                header: col.header,
                cell: (row) => formatCell((row as Record<string, unknown>)[col.key]),
              }))}
            />
          )
        })}
      </Panel.Body>
    </Panel>
  )
}