"use client"

import {
  editionTeamFormation,
  editionTeamRoster,
  editionTeamSize,
} from '@osutourney/contracts/edition-registration';
import { rosterCap } from '@osutourney/contracts/roster-draft';
import { type TeamDraftAction, type TeamDraftView } from '@osutourney/contracts/team-draft';
import { Button, EmptyState, LoadingState, Stack, Toolbar } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useState } from "react"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { EntitySelect } from "@/components/entity-select"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { getEdition } from "@/features/dashboard/api"
import { listEditionDivisions } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { deleteTeamDraft, runTeamDraftAction } from "@/features/team-draft/api"
import { defaultDraft } from "@/features/team-draft/draft-format"
import { DraftRoom } from "@/features/team-draft/draft-room"
import { DraftSetup } from "@/features/team-draft/draft-setup"
import { useDraftError, useStoreDraft, useTeamDraft, useTeamDrafts } from "@/features/team-draft/use-team-draft"

const NEW_DRAFT = "new"

export default function TeamDraftPage() {
  const { t } = useSiteI18n()
  const { lng, guild_id, tournament_id, edition_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
  }>()
  const qc = useQueryClient()
  const notify = useNotify()
  const feedback = useFeedback()
  const errorText = useDraftError()
  const store = useStoreDraft("staff", edition_id)
  const [wanted, setWanted] = useState<string | null>(null)

  const edition = useQuery({ queryKey: ["dash-edition", edition_id], queryFn: () => getEdition(edition_id) })
  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
  })
  const drafts = useTeamDrafts("staff", edition_id)
  const list = drafts.data ?? []
  const current = wanted === NEW_DRAFT ? null : defaultDraft(list, wanted)
  const draft = useTeamDraft("staff", edition_id, current?.id ?? null)

  const divisionRows = (divisions.data ?? [])
    .map((row) => ({ id: Number(row.id), name: String(row.name ?? row.id) }))
  // The next draft is usually for a division that has none yet.
  const suggested = divisionRows.find((row) => !list.some((other) => other.division?.id === row.id)) ?? null
  const size = editionTeamSize(edition.data) ?? 1
  const cap = rosterCap({ teamSize: size, teamRoster: editionTeamRoster(edition.data) ?? size })

  function saved(next: TeamDraftView) {
    store(next)
    setWanted(String(next.id))
  }

  async function remove(id: number) {
    const ok = await feedback.confirm({
      title: t("dashboard:teamDraft.deleteTitle"),
      description: t("dashboard:teamDraft.deleteBody"),
      confirmLabel: t("dashboard:teamDraft.delete"),
      destructive: true,
    })
    if (!ok) return
    try {
      await deleteTeamDraft(edition_id, id)
      setWanted(null)
      await qc.invalidateQueries({ queryKey: ["team-drafts", "staff", edition_id] })
    } catch (error) {
      notify.error(errorText(error))
    }
  }

  const loading = edition.isLoading || divisions.isLoading || drafts.isLoading || (current != null && draft.isLoading)
  const failed = edition.isError || divisions.isError || drafts.isError || draft.isError
  const staffTeams = editionTeamFormation(edition.data) === "staff"
  const editionBase = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}`

  return (
    <EditionPageChrome
      title={t("dashboard:teamDraft.title")}
      description={t("dashboard:teamDraft.description")}
      actions={current && current.status !== "setup" ? (
        <Button variant="outline" render={<Link href={`/${lng}/tournaments/${tournament_id}/editions/${edition_id}/draft?draft=${current.id}`} target="_blank" />}>
          {t("dashboard:teamDraft.openPublic")}
        </Button>
      ) : undefined}
    >
      <Stack spacing="loose">
        {list.length > 1 || (list.length > 0 && wanted === NEW_DRAFT) ? (
          <EntitySelect
            aria-label={t("dashboard:teamDraft.title")}
            value={current ? String(current.id) : NEW_DRAFT}
            onValueChange={setWanted}
            options={[
              ...list.map((row) => ({
                value: String(row.id),
                label: `${row.name} · ${t(`teamDraft.status.${row.status}`)}`,
              })),
              { value: NEW_DRAFT, label: t("dashboard:teamDraft.newDraft") },
            ]}
          />
        ) : null}
        {loading ? <LoadingState /> : failed ? (
          <EmptyState title={t("dashboard:list.loadFailed")}>
            <Button
              variant="outline"
              onClick={() => {
                for (const query of [edition, divisions, drafts]) if (query.isError) void query.refetch()
                if (draft.isError) void draft.refetch()
              }}
            >
              {t("dashboard:list.retry")}
            </Button>
          </EmptyState>
        ) : !staffTeams && !current ? (
          <EmptyState title={t("dashboard:teamDraft.playersForm")} description={t("dashboard:teamDraft.playersFormHint")}>
            <Button variant="outline" render={<Link href={`${editionBase}/settings`} />}>{t("dashboard:nav.settings")}</Button>
          </EmptyState>
        ) : !current || draft.data?.status === "setup" ? (
          <DraftSetup
            key={current?.id ?? NEW_DRAFT}
            editionId={edition_id}
            draft={current ? draft.data ?? null : null}
            rosterCap={cap}
            divisions={divisionRows}
            suggestedDivision={suggested?.id ?? null}
            onSaved={saved}
            onDelete={current ? () => void remove(current.id) : undefined}
          />
        ) : draft.data ? (
          <DraftRoom
            draft={draft.data}
            scope="staff"
            editionId={edition_id}
            actions={(
              <DraftControls
                draft={draft.data}
                editionId={edition_id}
                onChanged={store}
                onNext={() => setWanted(NEW_DRAFT)}
                onDelete={() => void remove(draft.data!.id)}
              />
            )}
          />
        ) : null}
      </Stack>
    </EditionPageChrome>
  )
}

/** What staff can do with a draft that has started. */
function DraftControls({
  draft,
  editionId,
  onChanged,
  onNext,
  onDelete,
}: {
  draft: TeamDraftView
  editionId: string
  onChanged: (draft: TeamDraftView) => void
  onNext: () => void
  onDelete: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const errorText = useDraftError()
  const qc = useQueryClient()
  const run = useMutation({
    mutationFn: (action: TeamDraftAction) => runTeamDraftAction(editionId, draft.id, action),
    onSuccess: ({ draft: next, leftOut }, action) => {
      onChanged(next)
      if (action !== "finish") return
      notify.success(t("dashboard:teamDraft.finished", { count: next.seats.length }))
      if (leftOut.length > 0) notify.info(t("dashboard:teamDraft.leftOut", { players: leftOut.join(", ") }))
      void qc.invalidateQueries({ queryKey: ["teams"] })
      void qc.invalidateQueries({ queryKey: ["players"] })
      void qc.invalidateQueries({ queryKey: ["division-assignment"] })
    },
    onError: (error) => notify.error(errorText(error)),
  })

  async function finish() {
    const ok = await feedback.confirm({
      title: t("dashboard:teamDraft.finishTitle"),
      description: t("dashboard:teamDraft.finishBody", { count: draft.seats.length }),
      confirmLabel: t("dashboard:teamDraft.finish"),
    })
    if (ok) run.mutate("finish")
  }

  const button = (action: TeamDraftAction, variant: "default" | "outline" = "outline") => (
    <Button variant={variant} disabled={run.isPending} onClick={() => run.mutate(action)}>
      {t(`dashboard:teamDraft.${action}`)}
    </Button>
  )
  if (draft.status === "completed") {
    return draft.pool.length > 0 ? (
      <Toolbar>
        <Button variant="outline" onClick={onNext}>{t("dashboard:teamDraft.nextDraft", { count: draft.pool.length })}</Button>
      </Toolbar>
    ) : null
  }
  return (
    <Toolbar>
      {draft.status === "live" ? button("pause") : null}
      {draft.status === "paused" ? button("resume", "default") : null}
      {draft.status === "review" ? (
        <Button loading={run.isPending} onClick={() => void finish()}>{t("dashboard:teamDraft.finish")}</Button>
      ) : null}
      {draft.picks.length > 0 ? button("undo") : null}
      <Button variant="ghost" disabled={run.isPending} onClick={onDelete}>{t("dashboard:teamDraft.delete")}</Button>
    </Toolbar>
  )
}
