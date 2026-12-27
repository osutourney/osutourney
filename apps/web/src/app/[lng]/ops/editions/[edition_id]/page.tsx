"use client"

import { Button, EmptyState, LoadingState, Stack } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { RecordDetail } from "@/components/record-detail"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import { getEdition } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export default function OpsEditionDetailPage() {
  const { lng, edition_id } = useParams<{ lng: string; edition_id: string }>()
  const { t } = useSiteI18n(lng)

  const query = useQuery({
    queryKey: ["ops-edition", edition_id],
    queryFn: () => getEdition(edition_id),
  })

  if (query.isLoading) return <LoadingState />

  if (query.isError || !query.data) {
    return (
      <OpsPageChrome
        title={t("dashboard:ops.editionDetailTitle")}
        crumb={t("dashboard:ops.editionDetailTitle")}
      >
        <div className="dash-page">
          <EmptyState title={t("dashboard:ops.editionNotFound")} />
        </div>
      </OpsPageChrome>
    )
  }

  const row = query.data as Record<string, unknown>
  const tournamentId = String(row.tournament_id ?? row.tournamentId ?? "")
  const guildId = String(row.guild_id ?? row.guildId ?? "")

  return (
    <OpsPageChrome
      title={labelOf(row)}
      crumb={t("dashboard:ops.editionDetailTitle")}
      description={t("dashboard:ops.editionDetailDescription")}
    >
      <div className="dash-page">
        <Stack row>
          <StatusChip kind="edition" status={String(row.status ?? "draft")} />
        </Stack>
        <RecordDetail
          data={row}
          fields={[
            "id",
            "tournament_id",
            "name",
            "status",
            "periodicity",
            "guild_id",
            "created_at",
          ]}
        />
        {guildId && tournamentId ? (
          <Button
            variant="secondary"
            render={
              <Link
                href={`/${lng}/dashboard/${guildId}/tournaments/${tournamentId}/editions/${edition_id}`}
              />
            }
          >
            {t("dashboard:common.open")}
          </Button>
        ) : null}
      </div>
    </OpsPageChrome>
  )
}