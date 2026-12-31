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
import { LevelTag } from "@/components/level-tag"
import { SURFACE_LEVEL } from "@/lib/feature-level"
import { surfaceForSegment } from "@/lib/dashboard-surfaces"
import { sectionOfSurface } from "@/components/shells/dashboard-nav"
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
  noCrumb,
}: {
  title: string
  description?: string
  actions?: ReactNode
  children?: ReactNode
  /** Label of the current detail page; defaults to `title`. */
  crumb?: string
  /** A detail route that reads as the section itself. */
  noCrumb?: boolean
}) {
  const { t } = useSiteI18n()
  const pathname = usePathname()
  const { lng, tournament_id, edition_id } = useParams<{
    lng: string
    tournament_id: string
    edition_id: string
  }>()
  const editionHref = `/${lng}/dashboard/${tournament_id}/${edition_id}`
  const [segment, ...detail] = pathname.slice(editionHref.length).split("/").filter(Boolean)
  const surface = segment ? surfaceForSegment(segment) : undefined
  const showCrumb = !noCrumb && Boolean(surface) && detail.length > 0

  const level = surface ? SURFACE_LEVEL[surface.key] : undefined
  const section = surface ? sectionOfSurface(surface.key) : undefined

  return (
    <Stack spacing="loose" data-accent={section?.accent}>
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
      <PageHeader
        title={title}
        kicker={
          section || level ? (
            <>
              {section ? t(`dashboard:${section.titleKey}`) : null} {level ? <LevelTag level={level} /> : null}
            </>
          ) : undefined
        }
        description={description}
        actions={actions}
      />
      <div className="dash-page">{children}</div>
    </Stack>
  )
}
