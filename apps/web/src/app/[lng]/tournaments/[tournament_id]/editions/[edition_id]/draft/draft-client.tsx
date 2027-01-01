"use client"

import { Button, EmptyState, LoadingState, PageHeader, Segmented, Stack } from "@osutourney/ui"
import { useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { defaultDraft } from "@/features/team-draft/draft-format"
import { DraftRoom } from "@/features/team-draft/draft-room"
import { useTeamDraft, useTeamDrafts } from "@/features/team-draft/use-team-draft"

/** Public draft room: captains pick here, and anyone (or a stream) can watch. */
export function EditionDraftClient({ editionId, initialDraft }: { editionId: string; initialDraft: string | null }) {
  const { t } = useSiteI18n()
  const [wanted, setWanted] = useState(initialDraft)
  const drafts = useTeamDrafts("site", editionId)
  const current = defaultDraft(drafts.data ?? [], wanted)
  const draft = useTeamDraft("site", editionId, current?.id ?? null)

  const renderDraft = () => {
    if (drafts.isError || draft.isError) {
      return (
        <EmptyState title={t("teamDraft.loadFailed")}>
          <Button variant="outline" onClick={() => void (drafts.isError ? drafts.refetch() : draft.refetch())}>
            {t("teamDraft.retry")}
          </Button>
        </EmptyState>
      )
    }
    if (drafts.isLoading || draft.isLoading) return <LoadingState>{t("common.loading")}</LoadingState>
    if (draft.data) return <DraftRoom key={draft.data.id} draft={draft.data} scope="site" editionId={editionId} />
    return <EmptyState title={t("teamDraft.none")} description={t("teamDraft.noneHint")} />
  }

  return (
    <Stack spacing="loose">
      <PageHeader title={t("edition.captainDraft")} description={t("teamDraft.description")} />
      {drafts.data && drafts.data.length > 1 && current ? (
        <Segmented
          aria-label={t("edition.captainDraft")}
          value={String(current.id)}
          onValueChange={setWanted}
          options={drafts.data.map((row) => ({ value: String(row.id), label: row.name }))}
        />
      ) : null}
      {renderDraft()}
    </Stack>
  )
}
