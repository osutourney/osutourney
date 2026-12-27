"use client"

import {
  EmptyState,
  Heading,
  LoadingState,
  PageHeader,
  Panel,
  Stack,
  Text,
} from "@osutourney/ui"
import type { ReactNode } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export function ResourceList({
  title,
  description,
  loading,
  error,
  empty,
  emptyTitle,
  emptyDescription,
  children,
  actions,
}: {
  title: string
  description?: string
  loading?: boolean
  error?: string | null
  empty?: boolean
  emptyTitle?: string
  emptyDescription?: string
  children?: ReactNode
  actions?: ReactNode
}) {
  const { t } = useSiteI18n()
  return (
    <Stack spacing="loose">
      <PageHeader title={title} description={description} actions={actions} />
      {loading ? <LoadingState /> : null}
      {error ? <Text className="toast--error">{error}</Text> : null}
      {!loading && !error && empty ? (
        <EmptyState title={emptyTitle ?? t("dashboard:common.empty")} description={emptyDescription} />
      ) : null}
      {!loading && !error && !empty ? children : null}
    </Stack>
  )
}

export function EntityCard({
  title,
  subtitle,
  href,
  children,
}: {
  title: string
  subtitle?: string
  href?: string
  children?: ReactNode
}) {
  const body = (
    <Panel variant="elevated" tight>
      <Panel.Header>
        <Heading level={3}>{title}</Heading>
      </Panel.Header>
      <Panel.Body>
        {subtitle ? <Text muted>{subtitle}</Text> : null}
        {children}
      </Panel.Body>
    </Panel>
  )
  if (!href) return body
  return (
    <a href={href} style={{ color: "inherit", textDecoration: "none" }}>
      {body}
    </a>
  )
}

export function labelOf(row: Record<string, unknown>, fallback = "Untitled"): string {
  return String(row.name ?? row.title ?? row.label ?? row.username ?? row.slug ?? fallback)
}
