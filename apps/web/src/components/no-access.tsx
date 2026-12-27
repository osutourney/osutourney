"use client"

import { Button, EmptyState } from "@osutourney/ui"
import { IconLock } from "@tabler/icons-react"
import Link from "next/link"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Shown instead of a page the user's staff role does not include. */
export function NoAccess({
  variant = "section",
  backHref,
}: {
  /** `notStaff`: no staff row in the edition; `section`: staff, but not this view. */
  variant?: "section" | "notStaff"
  backHref?: string
}) {
  const { t } = useSiteI18n()
  const prefix = variant === "notStaff" ? "notStaff" : "noAccess"
  return (
    <EmptyState
      icon={<IconLock size={32} aria-hidden />}
      title={t(`dashboard:access.${prefix}Title`)}
      description={t(`dashboard:access.${prefix}Body`)}
    >
      {backHref ? (
        <Button variant="outline" render={<Link href={backHref} />}>
          {t("dashboard:access.backToEditions")}
        </Button>
      ) : null}
    </EmptyState>
  )
}
