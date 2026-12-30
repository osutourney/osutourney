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
import { useParams } from "next/navigation"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export function OpsPageChrome({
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
  /** Current page crumb; omit on overview. */
  crumb?: string
}) {
  const { lng, t } = useSiteI18n()
  const params = useParams<{ lng?: string }>()
  const locale = lng || String(params.lng ?? "en")
  const base = `/${locale}/ops`

  return (
    <Stack spacing="loose" data-accent="teal">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            {crumb ? (
              <BreadcrumbLink render={<Link href={base} />}>
                {t("dashboard:ops.navOverview")}
              </BreadcrumbLink>
            ) : (
              <BreadcrumbPage>{t("dashboard:ops.navOverview")}</BreadcrumbPage>
            )}
          </BreadcrumbItem>
          {crumb ? (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>{crumb}</BreadcrumbPage>
              </BreadcrumbItem>
            </>
          ) : null}
        </BreadcrumbList>
      </Breadcrumb>
      <PageHeader
        title={title}
        kicker={t("dashboard:ops.title")}
        description={description}
        actions={actions}
      />
      {children}
    </Stack>
  )
}
