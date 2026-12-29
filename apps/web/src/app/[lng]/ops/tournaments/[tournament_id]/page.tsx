"use client"

import { VerifyToggle } from "@/features/ops/verify-toggle"
import { Button, EmptyState, LoadingState, Panel, Stack, Text } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { RecordDetail } from "@/components/record-detail"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import { listOpsTournaments } from "@/features/ops/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { normalizeOpsRows } from "@/features/ops/ops-rows"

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
        <Button variant="outline" render={<Link href={`/${lng}/ops/tournaments`} />}>
          {t("dashboard:ops.backToTournaments")}
        </Button>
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
        <Panel variant="glass" tight>
          <Panel.Body>
            <Text muted style={{ fontSize: "var(--text-xs)" }}>
              {String(row.guild_id ?? row.guildId ?? "—")}
            </Text>
          </Panel.Body>
        </Panel>
        <RecordDetail
          data={row}
          fields={[
            "id",
            "name",
            "short_name",
            "guild_id",
            "format",
            "is_verified",
            "created_at",
          ]}
        />
        {row.guild_id ? (
          <Button
            variant="secondary"
            render={
              <Link href={`/${lng}/dashboard/${String(row.guild_id)}/tournaments/${tournament_id}`} />
            }
          >
            {t("dashboard:common.open")}
          </Button>
        ) : null}
      </div>
    </OpsPageChrome>
  )
}