"use client"

import { ChipToggles } from "@osutourney/ui"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { humanizeOptionLabel } from "@/features/ops/ops-rows"

export const STAFF_ROLE_VALUES = [
  "host",
  "co_host",
  "sponsor",
  "streamer",
  "caster",
  "referee",
  "screener",
  "playtester",
  "replayer",
  "mappooler",
  "mapper",
  "designer",
] as const

/** Staff roles as toggle chips: pick every role at a glance, no long checkbox list. */
export function StaffRoleChecklist({
  value,
  onChange,
  disabled,
}: {
  value: string[]
  onChange: (next: string[]) => void
  disabled?: boolean
}) {
  const { t } = useSiteI18n()
  return (
    <ChipToggles
      aria-label={t("dashboard:staff.rolesTitle")}
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      options={STAFF_ROLE_VALUES.map((role) => ({ value: role, label: humanizeOptionLabel(role) }))}
    />
  )
}
