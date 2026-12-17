"use client"

import { Button, Text, Toolbar } from "@osutourney/ui"
import Link from "next/link"
import { EntityThumb } from "@/components/entity"
import { RowMenu, type RowAction } from "@/components/list-row"
import { StatusChip } from "@/components/status-chip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Dense staff ops card: pending Approve/Reject, active Open + light menu. */
export function StaffMemberCard({
  name,
  avatarUrl,
  country,
  rolesLabel,
  pending,
  openHref,
  busy,
  canMutate,
  onApprove,
  onReject,
  onEdit,
  menuActions,
}: {
  name: string
  avatarUrl?: string | null
  country?: string | null
  rolesLabel: string
  pending: boolean
  openHref: string
  busy?: boolean
  canMutate: boolean
  onApprove: () => void
  onReject: () => void
  onEdit: () => void
  menuActions: RowAction[]
}) {
  const { t } = useSiteI18n()

  return (
    <article className="match-staff-card staff-member-card">
      <header className="match-staff-card__header">
        <div className="match-staff-card__title-block">
          <Toolbar>
            <EntityThumb kind="avatar" src={avatarUrl} name={name} />
            <div>
              <Text style={{ fontWeight: 700 }}>{name}</Text>
              {country ? <Text muted>{country}</Text> : null}
            </div>
          </Toolbar>
          <Text muted>{rolesLabel || "—"}</Text>
        </div>
        <Toolbar>
          <StatusChip
            kind="staff"
            status={pending ? "pending" : "active"}
            label={
              pending ? t("dashboard:staff.statusPending") : t("dashboard:ops.statusActive")
            }
          />
          {pending && canMutate ? (
            <>
              <Button size="sm" loading={busy} onClick={onApprove}>
                {t("dashboard:staff.approve")}
              </Button>
              <Button size="sm" variant="destructive" loading={busy} onClick={onReject}>
                {t("dashboard:staff.reject")}
              </Button>
            </>
          ) : (
            <Button size="sm" render={<Link href={openHref} />}>
              {t("dashboard:common.open")}
            </Button>
          )}
          {!pending && canMutate ? (
            <Button size="sm" variant="outline" onClick={onEdit}>
              {t("dashboard:rowMenu.edit")}
            </Button>
          ) : null}
          <RowMenu actions={menuActions} />
        </Toolbar>
      </header>
    </article>
  )
}
