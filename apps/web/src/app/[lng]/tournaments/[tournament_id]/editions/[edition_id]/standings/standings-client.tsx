"use client"

import {
  EmptyState,
  LoadingState,
  PageHeader,
  Panel,
  Stack,
  Text,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useMemo } from "react"
import { LadderBoard } from "@/components/ladder-board"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { getSiteLadderBoard } from "@/features/site/api"
import { useEditionPortalData } from "@/features/site/use-edition-portal-data"
import { editionModules } from "@/lib/edition-portal-theme"
import { asRecord, asRecordArray } from "@/lib/format-record"
import "@/components/shells/portal-modules.css"

export function EditionStandingsClient({
  initialEdition,
}: {
  initialEdition?: Record<string, unknown> | null
} = {}) {
  const { t } = useSiteI18n()
  const { edition_id } = useParams<{ edition_id: string }>()
  const edition = useEditionPortalData(edition_id, initialEdition)

  const board = useQuery({
    queryKey: ["site-ladder-board", edition_id],
    queryFn: () => getSiteLadderBoard(edition_id),
  })

  const boardData = useMemo(() => {
    const root = asRecord(board.data)
    if (editionModules(edition.data ?? {}).multiDivision) return root
    return { ...root, divisions: asRecordArray(root?.divisions).slice(0, 1) }
  }, [board.data, edition.data])

  return (
    <Stack spacing="loose">
      <PageHeader
        title={t("edition.standings")}
        description={t("edition.standingsDescription")}
      />
      {board.isLoading ? <LoadingState>{t("edition.loadingPortal")}</LoadingState> : null}
      {board.isError ? (
        <EmptyState title={t("edition.failedEdition")} description={t("edition.tryLater")} />
      ) : null}
      {board.data ? (
        <Panel variant="glass">
          <Panel.Header>
            <Text style={{ fontWeight: 600 }}>{t("ladderBoard.title")}</Text>
          </Panel.Header>
          <Panel.Body>
            <LadderBoard board={boardData} t={t} prefix="ladderBoard" />
          </Panel.Body>
        </Panel>
      ) : null}
    </Stack>
  )
}
