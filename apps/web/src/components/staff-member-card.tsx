"use client"

import { Badge, Button, EntityCard } from "@osutourney/ui"
import { IconShieldCheck } from "@tabler/icons-react"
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
    <EntityCard
      accent={pending ? "amber" : "teal"}
      className="staff-member-card"
      media={<EntityThumb kind="avatar" src={avatarUrl} name={name} />}
      kicker={country || null}
      title={name}
      status={
        <StatusChip
          kind="staff"
          status={pending ? "pending" : "active"}
          label={pending ? t("dashboard:staff.statusPending") : t("dashboard:ops.statusActive")}
        />
      }
      chips={
        rolesLabel
          ? rolesLabel.split(",").map((role) => (
              <Badge key={role} variant="secondary">
                <IconShieldCheck size={14} aria-hidden />
                {role.trim()}
              </Badge>
            ))
          : "—"
      }
      actions={
        <>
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
        </>
      }
    />
  )
}
