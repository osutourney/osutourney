"use client"

import { IconArrowLeft, IconArrowUpRight } from "@tabler/icons-react"
import { VerifyToggle } from "@/features/ops/verify-toggle"
import { Button, EmptyState, LoadingState, Stack, IconButton } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { RecordDetail } from "@/components/record-detail"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import { listOpsTournaments } from "@/features/ops/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { normalizeOpsRows } from "@/lib/ops-rows"

export default function OpsTournamentDetailPage() {
  const { lng, tournament_id } = useParams<{ lng: string; tournament_id: string }>()
  const { t } = useSiteI18n(lng)

  const query = useQuery({
    queryKey: ["ops-tournament", tournament_id],
    queryFn: async () => {
      const rows = normalizeOpsRows(await listOpsTournaments({ id: tournament_id }))
      const hit = rows.find((row) => String(row.id) === tournament_id)
      if (!hit) throw new Error("not_found")
      return hit as Record<string, unknown>
    },
  })

  if (query.isLoading) return <LoadingState />

  if (query.isError || !query.data) {
    return (
      <OpsPageChrome
        title={t("dashboard:ops.tournamentDetailTitle")}
        crumb={t("dashboard:ops.tournamentDetailTitle")}
      >
        <div className="dash-page">
          <EmptyState title={t("dashboard:ops.tournamentNotFound")} />
          <Button variant="outline" render={<Link href={`/${lng}/ops/tournaments`} />}>
            {t("dashboard:ops.backToTournaments")}
          </Button>
        </div>
      </OpsPageChrome>
    )
  }

  const row = query.data

  return (
    <OpsPageChrome
      title={labelOf(row)}
      crumb={t("dashboard:ops.tournamentDetailTitle")}
      description={t("dashboard:ops.tournamentDetailDescription")}
      actions={
        <Stack row spacing="tight">
          <IconButton
            variant="ghost"
            render={<Link href={`/${lng}/ops/tournaments`} />}
            aria-label={t("dashboard:ops.backToTournaments")}
          >
            <IconArrowLeft aria-hidden />
          </IconButton>
          <Button variant="outline" render={<Link href={`/${lng}/dashboard/${tournament_id}`} />}>
            <IconArrowUpRight aria-hidden />
            {t("dashboard:common.open")}
          </Button>
        </Stack>
      }
    >
      <div className="dash-page">
        <Stack row>
          <StatusChip
            status={row.is_verified === true ? "verified" : "unverified"}
            label={
              row.is_verified === true
                ? t("dashboard:ops.verifiedOnly")
                : t("dashboard:ops.unverifiedOnly")
            }
          />
          <VerifyToggle id={String(row.id)} verified={row.is_verified === true} onDone={() => void query.refetch()} />
        </Stack>
        <RecordDetail
          data={row}
          fields={[
            "id",
            "name",
            "short_name",
            "main_guild_id",
            "format",
            "created_at",
          ]}
        />
      </div>
    </OpsPageChrome>
  )
}