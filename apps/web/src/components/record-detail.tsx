"use client"

import { EmptyState, Panel, Text } from "@osutourney/ui"
import { DataTable } from "@/components/data-table"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecord, asRecordArray, fieldLabel, formatCell, pickScalarFields } from "@/lib/format-record"

export function RecordDetail({
  title,
  data,
  empty,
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
  const { t } = useSiteI18n()
  const record = asRecord(data)
  if (!record) {
    return <EmptyState compact title={empty ?? t("dashboard:record.empty")} />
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
                <dt className="record-detail__key">{fieldLabel(row.key)}</dt>
                <dd className="record-detail__value">{row.value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <EmptyState compact title={t("dashboard:record.noFields")} />
        )}
        {nestedTables?.map((table) => {
          const rows = asRecordArray(record[table.key])
          if (!rows.length) return null
          return (
            <DataTable
              key={table.key}
              rows={rows}
              emptyTitle={t("dashboard:record.empty")}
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