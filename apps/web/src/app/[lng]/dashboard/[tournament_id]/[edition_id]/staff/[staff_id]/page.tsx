"use client"

import { rowUserAvatar } from "@/components/entity-row-fields"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  EmptyState,
  LoadingState,
  Panel,
  Stack,
  Text,
  Switch,
  Toolbar,
} from "@osutourney/ui"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { StatusChip } from "@/components/status-chip"
import { StaffRoleChecklist } from "@/features/dashboard/staff-role-checklist"
import { labelOf } from "@/components/resource-list"
import { useAuth } from "@/features/auth/auth-provider"
import { listStaff, patchStaffStatus, updateStaffMember } from "@/lib/dashboard-api"
import { useNotify } from "@/components/notify/toast"
import { humanizeOptionLabel } from "@/lib/ops-rows"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"

function rolesOf(row: Record<string, unknown>): string[] {
  if (Array.isArray(row.roles)) return row.roles.map(String)
  if (row.roles) return [String(row.roles)]
  return []
}

export default function StaffDetailPage() {
  const { t } = useSiteI18n()
  const { user } = useAuth()
  const meId = user?.id != null ? String(user.id) : ""
  const { lng, tournament_id, edition_id, staff_id } = useParams<{
    lng: string
    tournament_id: string
    edition_id: string
    staff_id: string
  }>()
  const base = `/${lng}/dashboard/${tournament_id}/${edition_id}`
  const notify = useNotify()
  const qc = useQueryClient()
  const [roles, setRoles] = useState<string[]>([])
  const [active, setActive] = useState(true)

  const query = useQuery({
    queryKey: ["staff", edition_id],
    queryFn: () => listStaff({ edition_id }),
  })

  useEffect(() => {
    if (query.isError) notify.error(query.error)
  }, [query.isError, query.error, notify])

  const rows = useMemo(
    () => (Array.isArray(query.data) ? query.data : []) as Record<string, unknown>[],
    [query.data],
  )
  const row = useMemo(
    () => rows.find((r) => String(r.id) === staff_id),
    [rows, staff_id],
  )
  const myRoles = useMemo(() => {
    const mine = rows.find((r) => String(r.user_id) === meId)
    return mine ? rolesOf(mine) : []
  }, [rows, meId])
  const canEdit = Boolean(
    row &&
      meId &&
      String(row.user_id) !== meId &&
      (myRoles.includes("host") ||
        !(rolesOf(row).includes("host") || rolesOf(row).includes("co_host"))),
  )

  useEffect(() => {
    if (!row) return
    setRoles(rolesOf(row))
    setActive(row.active !== false)
  }, [row])

  const refreshStaff = () => {
    void qc.invalidateQueries({ queryKey: ["staff", edition_id] })
    void qc.invalidateQueries({ queryKey: ["staff-page", edition_id] })
  }

  const save = useMutation({
    mutationFn: () => updateStaffMember(staff_id, { roles, active }),
    onSuccess: () => {
      notify.success(t("dashboard:common.saved"))
      refreshStaff()
    },
    onError: (e) => notify.error(e),
  })

  if (query.isLoading) return <LoadingState />

  if (!row) {
    return (
      <EditionPageChrome
        title={t("dashboard:staff.detailTitle")}
        crumb={t("dashboard:staff.detailTitle")}
        description={t("dashboard:staff.detailDescription")}
      >
        <div className="dash-page">
          <EmptyState title={t("dashboard:staff.notFound")} />
          <Button variant="outline" render={<Link href={`${base}/staff`} />}>
            {t("dashboard:staff.backToList")}
          </Button>
        </div>
      </EditionPageChrome>
    )
  }

  const current = rolesOf(row)

  return (
    <EditionPageChrome
      title={labelOf(row)}
      crumb={t("dashboard:staff.detailTitle")}
      description={t("dashboard:staff.detailDescription")}
      actions={
        <Toolbar className="dash-page__toolbar">
          <StatusChip kind="staff" status={row.active === false ? "inactive" : "active"} />
          {canEdit ? (
            <Switch
              checked={row.active !== false}
              aria-label={t("dashboard:staff.activeLabel")}
              onCheckedChange={(next) =>
                void patchStaffStatus(staff_id, next)
                  .then(() => {
                    notify.success(t("dashboard:common.statusUpdated"))
                    refreshStaff()
                  })
                  .catch((e) => notify.error(e))
              }
            />
          ) : null}
        </Toolbar>
      }
    >
      <div className="dash-page">
        <Stack spacing="loose">
          <Panel>
            <Panel.Body>
              <Stack row wrap spacing="tight">
                <Avatar>
                  {rowUserAvatar(row) ? <AvatarImage src={rowUserAvatar(row)!} alt="" /> : null}
                  <AvatarFallback>{labelOf(row).slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
                {current.map((role) => (
                  <Badge key={role} variant="outline">
                    {humanizeOptionLabel(role)}
                  </Badge>
                ))}
              </Stack>
            </Panel.Body>
          </Panel>

          {canEdit ? (
            <Panel>
              <Panel.Header>
                <Text style={{ fontWeight: 600 }}>{t("dashboard:staff.rolesTitle")}</Text>
              </Panel.Header>
              <Panel.Body>
                <Stack spacing="loose">
                  <Text muted>{t("dashboard:staff.rolesHint")}</Text>
                  <StaffRoleChecklist value={roles} onChange={setRoles} />
                  {roles.length === 0 ? (
                    <Text muted>{t("dashboard:staff.rolesRequired")}</Text>
                  ) : null}
                  <Toolbar>
                    <Button
                      disabled={roles.length === 0}
                      loading={save.isPending}
                      onClick={() => save.mutate()}
                    >
                      {t("dashboard:common.save")}
                    </Button>
                  </Toolbar>
                </Stack>
              </Panel.Body>
            </Panel>
          ) : null}
        </Stack>
      </div>
    </EditionPageChrome>
  )
}
