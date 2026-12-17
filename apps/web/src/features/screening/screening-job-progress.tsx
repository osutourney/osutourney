"use client"

import { Text } from "@osutourney/ui"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./screening-job-progress.css"

export type ScreeningJobProgressValue = {
  status: string
  total: number
  done: number
  approved: number
  skipped: number
  failed: number
  error?: string | null
}

export function ScreeningJobProgress({ value }: { value: ScreeningJobProgressValue }) {
  const { t } = useSiteI18n()
  const pct = value.total > 0 ? Math.min(100, Math.round((value.done / value.total) * 100)) : value.status === "completed" ? 100 : 0
  const running = value.status === "queued" || value.status === "running"

  return (
    <div className="screening-job-progress" role="status" aria-live="polite">
      <div className="screening-job-progress__head">
        <p className="screening-job-progress__title">
          {running
            ? t("dashboard:screenings.bulkRunning")
            : value.status === "failed"
              ? t("dashboard:screenings.bulkFailed")
              : t("dashboard:screenings.bulkComplete")}
        </p>
        <span className="screening-job-progress__meta">
          {value.done}/{value.total || "—"} ({pct}%)
        </span>
      </div>
      <div className="screening-job-progress__track" aria-hidden>
        <div className="screening-job-progress__fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="screening-job-progress__stats">
        <span>
          {t("dashboard:screenings.bulkApproved")}: {value.approved}
        </span>
        <span>
          {t("dashboard:screenings.bulkSkipped")}: {value.skipped}
        </span>
        <span>
          {t("dashboard:screenings.bulkFailedCount")}: {value.failed}
        </span>
      </div>
      {value.error ? <Text muted>{value.error}</Text> : null}
    </div>
  )
}
