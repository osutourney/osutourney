"use client"

import { Button, Text, Toolbar } from "@osutourney/ui"
import { StatusChip } from "@/components/status-chip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Dense schedule-request card: Approve/Deny when pending. */
export function ScheduleRequestCard({
  title,
  teamLabel,
  whenLabel,
  status,
  pending,
  busy,
  onApprove,
  onDeny,
}: {
  title: string
  teamLabel: string
  whenLabel: string
  status: string
  pending: boolean
  busy?: boolean
  onApprove: () => void
  onDeny: () => void
}) {
  const { t } = useSiteI18n()

  return (
    <article className="match-staff-card schedule-request-card">
      <header className="match-staff-card__header">
        <div className="match-staff-card__title-block">
          <Text style={{ fontWeight: 700 }}>{title}</Text>
          <Text muted>
            {t("dashboard:rows.team")}: {teamLabel}
            {" · "}
            {whenLabel}
          </Text>
        </div>
        <Toolbar>
          <StatusChip kind="generic" status={status} />
          {pending ? (
            <>
              <Button size="sm" loading={busy} onClick={onApprove}>
                {t("dashboard:ops.approve")}
              </Button>
              <Button size="sm" variant="destructive" disabled={busy} onClick={onDeny}>
                {t("dashboard:scheduling.deny")}
              </Button>
            </>
          ) : null}
        </Toolbar>
      </header>
    </article>
  )
}
