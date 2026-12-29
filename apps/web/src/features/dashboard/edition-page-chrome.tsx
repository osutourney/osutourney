"use client"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  PageHeader,
  Stack,
} from "@osutourney/ui"
import Link from "next/link"
import type { ReactNode } from "react"
import { useParams, usePathname } from "next/navigation"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { surfaceForSegment } from "@/features/dashboard/edition-surfaces"
import "@/components/shells/dashboard-blocks.css"

/**
 * Page frame for edition views. The topbar already shows the global context
 * (Tournaments > Tournament > Edition), so the breadcrumb here is in-section
 * only: it appears on detail pages as `Section > Detail`.
 */
export function EditionPageChrome({
  title,
  description,
  actions,
  children,
  crumb,
}: {
  title: string
  description?: string
  actions?: ReactNode
  children?: ReactNode
  /** Label of the current detail page; defaults to `title`. */
  crumb?: string
}) {
  const { t } = useSiteI18n()
  const pathname = usePathname()
  const { lng, guild_id, tournament_id, edition_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
  }>()
  const editionHref = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}`
  const [segment, ...detail] = pathname.slice(editionHref.length).split("/").filter(Boolean)
  const surface = segment ? surfaceForSegment(segment) : undefined
  const showCrumb = Boolean(surface) && detail.length > 0

  return (
    <Stack spacing="loose">
      {showCrumb && surface ? (
        <Breadcrumb className="edition-chrome__crumb">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link href={`${editionHref}/${surface.segment}`} />}>
                {t(`dashboard:nav.${surface.key}`)}
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{crumb ?? title}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      ) : null}
      <PageHeader title={title} description={description} actions={actions} />
      <div className="dash-page">{children}</div>
    </Stack>
  )
}
