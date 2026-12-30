"use client"

import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { Button, Stack, Toolbar } from "@osutourney/ui"
import { IconDownload, IconPackage } from "@tabler/icons-react"
import { IconAction } from "@/components/icon-action"
import { StatusChip } from "@/components/status-chip"
import { RowMenu } from "@/components/list-row"
import {
  deleteMappool,
  generatePack,
  getPackLink,
  setMappoolVisibility,
} from "@/features/mappool/api"
import { PremiumBadge, useRequireDonor } from "@/features/billing/donor-feature-gate"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"

export function MappoolDetailActions({
  mappoolId,
  editionId,
  listHref,
  published,
  canModify,
  onEdit,
  pack,
}: {
  /** The mappack of the pool: where it is and how its last build went. */
  pack: { status: string }
  mappoolId: string
  editionId: string
  listHref: string
  published: boolean
  canModify: boolean
  onEdit: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const router = useRouter()
  const qc = useQueryClient()
  const requireDonor = useRequireDonor()

  return (
    <Toolbar className="dash-page__toolbar">
      <StatusChip
        status={published ? "published" : "draft"}
        label={published ? t("dashboard:common.published") : t("dashboard:mappools.draft")}
      />
      {pack.status === "ready" ? (
        <IconAction
          variant="outline"
          label={t("dashboard:mappools.downloadPack")}
          onClick={() => {
            void getPackLink(mappoolId)
              .then(({ url }) => window.location.assign(url))
              .catch((e) => notify.error(e))
          }}
        >
          <IconDownload size={16} />
        </IconAction>
      ) : null}
      {canModify ? (
        <>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const next = !published
              return setMappoolVisibility(mappoolId, next)
                .then(() => {
                  notify.success(
                    next
                      ? t("dashboard:competition.published")
                      : t("dashboard:mappools.unpublished"),
                  )
                  void qc.invalidateQueries({ queryKey: ["mappool", mappoolId] })
                  void qc.invalidateQueries({ queryKey: ["mappools", editionId] })
                })
                .catch((e) => notify.error(e))
            }}
          >
            {published ? t("dashboard:mappools.unpublish") : t("dashboard:mappools.publish")}
          </Button>
          <Button size="sm" variant="outline" onClick={onEdit}>
            {t("dashboard:common.edit")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            loading={pack.status === "building"}
            onClick={() =>
              requireDonor(() => {
                void generatePack(mappoolId)
                  .then(() => {
                    notify.success(t("dashboard:mappools.packJobQueued"))
                    void qc.invalidateQueries({ queryKey: ["mappool", mappoolId] })
                  })
                  .catch((e) => notify.error(e))
              })
            }
          >
            <IconPackage size={14} aria-hidden />
            <Stack as="span" row spacing="tight" style={{ alignItems: "center" }}>
              <span>{t("dashboard:mappools.generatePack")}</span>
              <PremiumBadge />
            </Stack>
          </Button>
          <RowMenu
            label={t("dashboard:common.actions")}
            actions={[
              {
                key: "delete",
                label: t("dashboard:common.delete"),
                destructive: true,
                onSelect: () => {
                  void (async () => {
                    const ok = await feedback.confirm({
                      title: t("dashboard:mappools.deleteMappool"),
                      destructive: true,
                    })
                    if (!ok) return
                    try {
                      await deleteMappool(mappoolId)
                      notify.success(t("dashboard:common.deleted"))
                      router.push(listHref)
                    } catch (e) {
                      notify.error(e)
                    }
                  })()
                },
              },
            ]}
          />
        </>
      ) : null}
    </Toolbar>
  )
}
