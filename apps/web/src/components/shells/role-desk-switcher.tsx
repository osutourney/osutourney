"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@osutourney/ui"
import type { RoleDeskKey } from "@/lib/role-desks"

/** Which job the sidebar is showing, for staff with more than one. */
export function RoleDeskSwitcher({
  desks,
  desk,
  onChange,
  t,
}: {
  desks: readonly RoleDeskKey[]
  desk: RoleDeskKey
  onChange: (next: RoleDeskKey) => void
  t: (key: string) => string
}) {
  return (
    <div className="app-sidebar__desk">
      <Select value={desk} onValueChange={(value) => { if (value) onChange(value as RoleDeskKey) }}>
        <SelectTrigger aria-label={t("dashboard:roleDesk.label")}>
          <SelectValue>{() => t(`dashboard:roleDesk.${desk}`)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {desks.map((key) => (
            <SelectItem key={key} value={key}>{t(`dashboard:roleDesk.${key}`)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
