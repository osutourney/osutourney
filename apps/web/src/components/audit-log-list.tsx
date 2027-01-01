"use client"

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  LoadingState,
  Stack,
  Text,
} from "@osutourney/ui"
import {
  IconFileText,
  IconShield,
  IconTrophy,
  IconUser,
  IconUsers,
} from "@tabler/icons-react"
import { useState, type ReactNode } from "react"
import { StatusChip, type StatusKind } from "@/components/status-chip"
import { DateField } from "@/components/datetime-range-field"
import { JsonBlock } from "@/components/json-block"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { formatDateTime } from "@/lib/format-date"
import "./audit-log-list.css"

export type AuditLogRow = {
  id: string
  action?: string | null
  resource_type?: string | null
  resource_id?: string | null
  occurred_at?: string | Date | null
  actor_name?: string | null
  actor_avatar?: string | null
  actor_kind?: string | null
  before?: Record<string, unknown> | null
  after?: Record<string, unknown> | null
  request_id?: string | null
  ip?: string | null
  user_agent?: string | null
  edition_id?: string | null
  edition_name?: string | null
  tournament_id?: string | null
  tournament_name?: string | null
  subject?: {
    title?: string
    subtitle?: string
    image?: string
    status?: string
    missing?: boolean
    facts?: Array<{ key: string; value: string }>
  } | null
}

function formatWhen(value: string | Date | null | undefined, locale: string) {
  if (!value) return ""
  return formatDateTime(value, { locale })
}

function actionTone(action?: string | null) {
  if (!action) return "neutral"
  if (/delete|remove|reject|unverify|withdraw/i.test(action)) return "danger"
  if (/create|add|approve|verify|register/i.test(action)) return "success"
  if (/update|edit|change|move/i.test(action)) return "info"
  return "neutral"
}

const STATUS_KINDS: Record<string, StatusKind> = {
  edition: "edition", team: "team", player: "player", match: "match", lobby: "lobby",
  round: "round", screening: "screening", division: "division",
}

function statusKindOf(resourceType?: string | null): StatusKind {
  return STATUS_KINDS[resourceType ?? ""] ?? "generic"
}

function resourceIcon(type?: string | null) {
  if (type === "player") return <IconUser size={16} />
  if (type === "team" || type === "staff" || type === "staff_member") return <IconUsers size={16} />
  if (type === "tournament" || type === "edition") return <IconTrophy size={16} />
  if (type === "verification") return <IconShield size={16} />
  return <IconFileText size={16} />
}

function ResourceIcon({ type }: { type?: string | null }) {
  return <span className="ops-log__mark">{resourceIcon(type)}</span>
}

function DiffValue({ value }: { value: unknown }) {
  if (value == null || value === "") return "—"
  if (typeof value === "object") return <JsonBlock value={value} />
  return String(value)
}

function changeRows(row: AuditLogRow) {
  const before = row.before ?? {}
  const after = row.after ?? {}
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])]
  return keys.map((key) => ({ key, before: before[key], after: after[key] }))
}

function Meta({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

function AuditDetailView({
  row,
  locale,
}: {
  row: AuditLogRow
  locale: string
}) {
  const { t } = useSiteI18n()
  const changes = changeRows(row)
  const subject = row.subject
  return (
    <>
      <DialogHeader>
        <DialogTitle>{row.action || t("dashboard:audit.detail")}</DialogTitle>
        <DialogDescription>
          {row.occurred_at ? formatWhen(row.occurred_at, locale) : ""}
        </DialogDescription>
      </DialogHeader>
      <div className="ops-log__who">
        <Avatar>
          {row.actor_avatar ? <AvatarImage src={row.actor_avatar} alt="" /> : null}
          <AvatarFallback>{(row.actor_name || "?").slice(0, 1)}</AvatarFallback>
        </Avatar>
        <div>
          <Text style={{ fontWeight: 600 }}>
            {row.actor_name || row.actor_kind || "—"}
          </Text>
          <Text muted>
            {[row.actor_kind, row.resource_type, row.resource_id, row.tournament_name, row.edition_name]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </div>
      </div>
      {subject?.missing ? (
        <Text muted>{t("dashboard:audit.missing")}</Text>
      ) : null}
      {subject && !subject.missing ? (
        <div className="ops-subject">
          {subject.image ? (
            <img src={subject.image} alt="" className="ops-subject__image" />
          ) : (
            <ResourceIcon type={row.resource_type} />
          )}
          <div>
            <Text style={{ fontWeight: 600 }}>{subject.title || "—"}</Text>
            {subject.subtitle ? <Text muted>{subject.subtitle}</Text> : null}
          </div>
          {subject.status ? <StatusChip kind={statusKindOf(row.resource_type)} status={subject.status} /> : null}
        </div>
      ) : null}
      {subject?.facts?.length ? (
        <dl className="ops-meta">
          {subject.facts.map((item) => (
            <Meta key={item.key} label={item.key} value={item.value} />
          ))}
        </dl>
      ) : null}
      {changes.length ? (
        <table className="ops-table">
          <thead>
            <tr>
              <th>{t("dashboard:audit.field")}</th>
              <th>{t("dashboard:audit.before")}</th>
              <th>{t("dashboard:audit.after")}</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((change) => (
              <tr key={change.key}>
                <td>{change.key}</td>
                <td>
                  <DiffValue value={change.before} />
                </td>
                <td>
                  <DiffValue value={change.after} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Text muted>{t("dashboard:audit.noDiff")}</Text>
      )}
      <dl className="ops-meta">
        <Meta label={t("dashboard:audit.request")} value={row.request_id} />
        <Meta label={t("dashboard:audit.ip")} value={row.ip} />
        <Meta label={t("dashboard:audit.agent")} value={row.user_agent} />
      </dl>
    </>
  )
}

export function AuditLogList({
  rows,
  loading,
  error,
  emptyTitle,
  locale,
  header,
  total,
  page = 1,
  pages = 1,
  limit = 20,
  query = "",
  action = "",
  resource = "",
  from = "",
  to = "",
  actionOptions: actionChoices,
  resourceOptions: resourceChoices,
  onQueryChange,
  onActionChange,
  onResourceChange,
  onFromChange,
  onToChange,
  onClear,
  onPageChange,
  onLimitChange,
  fetching,
}: {
  rows: AuditLogRow[]
  loading?: boolean
  error?: string | null
  emptyTitle?: string
  locale?: string
  header?: ReactNode
  total?: number
  page?: number
  pages?: number
  limit?: number
  query?: string
  action?: string
  resource?: string
  from?: string
  to?: string
  actionOptions?: { value: string; label: string }[]
  resourceOptions?: { value: string; label: string }[]
  onQueryChange?: (value: string) => void
  onActionChange?: (value: string) => void
  onResourceChange?: (value: string) => void
  onFromChange?: (value: string) => void
  onToChange?: (value: string) => void
  onClear?: () => void
  onPageChange?: (page: number) => void
  onLimitChange?: (limit: number) => void
  fetching?: boolean
}) {
  const { t, lng } = useSiteI18n()
  const resolvedLocale = locale ?? lng
  const [open, setOpen] = useState<AuditLogRow | null>(null)

  const actionOptions = actionChoices ?? []
  const resourceOptions = resourceChoices ?? []
  const filtered = rows
  const listTotal = total ?? rows.length

  const activeCount = [query, action, resource, from, to].filter(Boolean).length
  const clearFilters = () => onClear?.()

  if (loading) return <LoadingState />

  return (
    <Stack spacing="loose">
      {header}
      {error ? <EmptyState title={error} /> : null}
      <ListFilters
        search={query}
        onSearchChange={(value) => onQueryChange?.(value)}
        searchPlaceholder={t("dashboard:audit.searchPlaceholder")}
        activeCount={activeCount}
        onClear={clearFilters}
      >
        <FilterSelect
          label={t("dashboard:audit.anyAction")}
          value={action}
          onChange={(value) => onActionChange?.(value)}
          options={actionOptions}
        />
        <FilterSelect
          label={t("dashboard:audit.anyResource")}
          value={resource}
          onChange={(value) => onResourceChange?.(value)}
          options={resourceOptions}
        />
        <label className="ops-filters__date">
          <span>{t("dashboard:audit.from")}</span>
          <DateField
            value={from}
            onChange={(value) => onFromChange?.(value)}
            empty={t("common.pickDate")}
          />
        </label>
        <label className="ops-filters__date">
          <span>{t("dashboard:audit.to")}</span>
          <DateField
            value={to}
            onChange={(value) => onToChange?.(value)}
            empty={t("common.pickDate")}
          />
        </label>
      </ListFilters>

      {listTotal > 0 ? <ListCount shown={filtered.length} total={listTotal} /> : null}

      {filtered.length === 0 ? (
        <EmptyState title={emptyTitle ?? t("dashboard:audit.empty")} />
      ) : (
        <ul className="ops-list">
          {filtered.map((row) => (
            <li key={String(row.id)}>
              <button
                type="button"
                className="ops-card ops-log"
                onClick={() => setOpen(row)}
              >
                <ResourceIcon type={row.resource_type} />
                <Avatar className="ops-log__avatar">
                  {row.actor_avatar ? (
                    <AvatarImage src={row.actor_avatar} alt="" />
                  ) : null}
                  <AvatarFallback>
                    {(row.actor_name || "?").slice(0, 1)}
                  </AvatarFallback>
                </Avatar>
                <span className="ops-log__body">
                  <span className="ops-log__title">
                    <span className={`ops-chip ops-chip--${actionTone(row.action)}`}>
                      {row.action || "—"}
                    </span>
                    <span className="ops-chip">{row.resource_type || "—"}</span>
                    {row.tournament_name ? (
                      <span className="ops-chip">{row.tournament_name}</span>
                    ) : null}
                  </span>
                  <Text muted>
                    {row.actor_name || row.actor_kind || "—"}
                    {row.occurred_at
                      ? ` · ${formatWhen(row.occurred_at, resolvedLocale)}`
                      : ""}
                    {row.edition_name ? ` · ${row.edition_name}` : ""}
                  </Text>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {onPageChange && onLimitChange ? (
        <ListPagination
          page={page}
          limit={limit}
          total={listTotal}
          pages={pages}
          shown={filtered.length}
          disabled={fetching}
          onPageChange={onPageChange}
          onLimitChange={onLimitChange}
        />
      ) : null}

      <Dialog
        open={open != null}
        onOpenChange={(next) => {
          if (!next) setOpen(null)
        }}
      >
        <DialogContent size="xl">
          {open ? <AuditDetailView row={open} locale={resolvedLocale} /> : null}
        </DialogContent>
      </Dialog>
    </Stack>
  )
}
