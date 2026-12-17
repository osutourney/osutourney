"use client"

import { EmptyState, LoadingState, PageHeader, Stack } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import {
  getSiteBracketsByDivision,
  getSiteBracketNodes,
  getSiteCompetition,
  getSiteEdition,
  listSiteEditionTeams,
} from "@/features/site/api"
import { asRows } from "@/features/site/portal-data"
import { PortalGroupsBoard } from "@/features/site/portal-groups-board"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { toEntityId, toEntityIdOrUndefined } from "@/lib/public-id"
import "@/components/shells/portal-modules.css"

export function PortalGroupsClient({
  lng,
  editionId,
  initialEdition,
  initialTeams,
}: {
  lng: string
  tournamentId: string
  editionId: string
  initialEdition?: Record<string, unknown> | null
  initialTeams?: unknown[] | null
}) {
  const { t } = useSiteI18n(lng)
  const edition = useQuery({
    queryKey: ["site-edition", editionId],
    queryFn: () => getSiteEdition(editionId),
    initialData: initialEdition ?? undefined,
  })
  const teams = useQuery({
    queryKey: ["site-teams", editionId],
    queryFn: () => listSiteEditionTeams(editionId),
    initialData: initialTeams ?? undefined,
  })

  const rounds = useQuery({
    queryKey: ["site-groups-rounds", editionId],
    queryFn: () => getSiteCompetition(editionId, "rounds"),
  })
  const divisionIds = Array.from(
    new Set(
      ((rounds.data ?? []) as Record<string, unknown>[])
        .map((row) => row.division_id ?? row.divisionId)
        .filter((value) => value != null)
        .map((value) => String(value)),
    ),
  )

  const bracketsQuery = useQuery({
    queryKey: ["site-groups-brackets", editionId, divisionIds.join(",")],
    enabled: divisionIds.length > 0,
    queryFn: async () => {
      const all: Record<string, unknown>[] = []
      for (const divisionId of divisionIds) {
        const parsed = toEntityIdOrUndefined(divisionId)
        if (!parsed) continue
        const list = (await getSiteBracketsByDivision(parsed)) as Record<string, unknown>[]
        all.push(...list)
      }
      return all
    },
  })

  const groupsBracket =
    (bracketsQuery.data ?? []).find((b) =>
      String(b.name ?? "").toLowerCase().includes("group"),
    ) ?? (bracketsQuery.data ?? [])[0]

  const nodesQuery = useQuery({
    queryKey: ["site-groups-nodes", groupsBracket?.id],
    enabled: Boolean(groupsBracket?.id),
    queryFn: () => getSiteBracketNodes(toEntityId(groupsBracket!.id as string | number)),
  })

  const nodes = (nodesQuery.data ?? []) as Record<string, unknown>[]

  if (edition.isLoading && !edition.data) {
    return <LoadingState>{t("common.loading")}</LoadingState>
  }

  return (
    <Stack spacing="loose">
      <PageHeader
        title={t("edition.groups")}
        description={String(edition.data?.name ?? "")}
      />
      {!groupsBracket && !bracketsQuery.isLoading ? (
        <EmptyState title={t("edition.groups")} description={t("edition.groupsEmpty")} />
      ) : nodesQuery.isLoading && !nodesQuery.data ? (
        <LoadingState>{t("common.loading")}</LoadingState>
      ) : groupsBracket ? (
        <PortalGroupsBoard
          lng={lng}
          bracket={groupsBracket}
          nodes={nodes}
          teams={asRows(teams.data)}
        />
      ) : (
        <EmptyState title={t("edition.groups")} description={t("edition.groupsEmpty")} />
      )}
    </Stack>
  )
}
