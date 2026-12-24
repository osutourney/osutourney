"use client"

import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  LoadingState,
  Stack,
  Text,
  Textarea,
  Toolbar,
} from "@osutourney/ui"
import { appealsOpenForEdition } from "@osutourney/contracts"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import {
  EntityThumb,
  rowUserAvatar,
  rowUserCountry,
  rowUserDisplayName,
  rowUserRank,
} from "@/components/entity"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { useNotify } from "@/components/notify/toast"
import {
  RosterCard,
  RosterCardActions,
  RosterCardActionButton,
  RosterCardGrid,
} from "@/components/roster-card"
import { StatusChip } from "@/components/status-chip"
import { parseEntityId } from "@osutourney/contracts"
import {
  createScreening,
  enqueueAutoApproveScreenings,
  getJobRun,
  finalizeScreening,
  getEdition,
  listScreeningQueue,
  refreshPlayerOsu,
  reviewScreeningAppeal,
  revertScreening,
} from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { EditionOpsNextBanner } from "@/features/ops-guide/edition-ops-guide"
import { AnnounceResultsDialog } from "@/features/screening/announce-results-dialog"
import { AppealThread } from "@/features/screening/appeal-thread"
import {
  checkPlayerAgainstEdition,
  reasonLabelKey,
} from "@/features/screening/eligibility-check"
import {
  ScreeningJobProgress,
  type ScreeningJobProgressValue,
} from "@/features/screening/screening-job-progress"
import { asRecord } from "@/lib/format-record"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"
import { formatDateTime } from "@/lib/format-date"

type Row = Record<string, unknown>
type QueueTab = "pending" | "reviewed" | "appeals"

const FILTER_KEYS = ["q", "tab"] as const

function appealMessagesOf(row: Row | null): Row[] {
  if (!row) return []
  const raw = row.appealMessages ?? row.appeal_messages
  if (!Array.isArray(raw)) return []
  return raw.map((item) => asRecord(item) ?? { message: String(item) })
}

export default function ScreeningsPage() {
  const { t, lng } = useSiteI18n()
  const { edition_id, guild_id, tournament_id } = useParams<{
    edition_id: string
    guild_id: string
    tournament_id: string
  }>()
  const notify = useNotify()
  const feedback = useFeedback()
  const [announceOpen, setAnnounceOpen] = useState(false)
  const qc = useQueryClient()
  useEditionRealtime(edition_id, ["screenings", "players"], ["screening", "player"])
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const editionBase = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}`

  const tab = (filters.values.tab || "pending") as QueueTab
  const setTab = (next: QueueTab) => filters.set({ tab: next === "pending" ? "" : next })

  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null)
  const [allowAppeal, setAllowAppeal] = useState(true)
  const [notes, setNotes] = useState("")
  const [reply, setReply] = useState("")
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkProgress, setBulkProgress] = useState<ScreeningJobProgressValue | null>(null)
  const [bulkJobId, setBulkJobId] = useState<string | null>(null)
  const bulkDoneRef = useRef(false)

  const edition = useQuery({ queryKey: ["dash-edition", edition_id], queryFn: () => getEdition(edition_id) })
  const appealsOpen = appealsOpenForEdition(edition.data?.status)
  const queue = useQuery({
    queryKey: ["screenings-queue", edition_id, tab, paging.page, paging.limit, filters.values.q],
    queryFn: () =>
      listScreeningQueue(
        edition_id,
        withPageParams({ q: filters.values.q, tab }, paging.page, paging.limit),
      ),
  })

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["screenings-queue", edition_id] })
    void qc.invalidateQueries({ queryKey: ["screenings", edition_id] })
    void qc.invalidateQueries({ queryKey: ["players", edition_id] })
  }

  const editionNumericId = parseEntityId(edition_id)
  useRealtimeRoom(
    editionNumericId ? { edition_id: editionNumericId } : null,
    (event, data) => {
      if (
        event !== "screening.auto_approve.progress"
        && event !== "screening.auto_approve.complete"
      ) {
        return
      }
      const row = data && typeof data === "object" ? (data as Record<string, unknown>) : {}
      const jobRunId = row.job_run_id == null ? null : String(row.job_run_id)
      if (bulkJobId && jobRunId && jobRunId !== bulkJobId) return

      const next: ScreeningJobProgressValue = {
        status: String(row.status ?? (event.endsWith("complete") ? "completed" : "running")),
        total: Number(row.total ?? 0),
        done: Number(row.done ?? 0),
        approved: Number(row.approved ?? 0),
        skipped: Number(row.skipped ?? 0),
        failed: Number(row.failed ?? 0),
      }
      setBulkProgress(next)

      if (event === "screening.auto_approve.complete" || next.status === "completed") {
        if (bulkDoneRef.current) return
        bulkDoneRef.current = true
        setBulkBusy(false)
        setBulkJobId(null)
        notify.success(t("dashboard:screenings.bulkDone", { count: next.approved }))
        refresh()
      }
    },
  )

  // The live channel says how it goes; the job itself says how it ended if that message never came.
  const bulkRun = useQuery({
    queryKey: ["job-run", bulkJobId],
    queryFn: () => getJobRun(bulkJobId!, edition_id),
    enabled: bulkJobId !== null,
    refetchInterval: 5_000,
  })
  const bulkRunStatus = bulkJobId === null ? null : bulkRun.data?.status
  const bulkRunApproved = bulkRun.data?.output?.approved ?? 0
  useEffect(() => {
    if (bulkRunStatus !== "completed" && bulkRunStatus !== "failed") return
    if (bulkDoneRef.current) return
    bulkDoneRef.current = true
    setBulkBusy(false)
    setBulkJobId(null)
    setBulkProgress(null)
    if (bulkRunStatus === "failed") notify.error(new Error(t("dashboard:screenings.bulkFailed")))
    else notify.success(t("dashboard:screenings.bulkDone", { count: bulkRunApproved }))
    void qc.invalidateQueries({ queryKey: ["screenings-queue", edition_id] })
    void qc.invalidateQueries({ queryKey: ["players", edition_id] })
  }, [bulkRunStatus, bulkRunApproved, notify, t, qc, edition_id])

  const editionRules = useMemo(() => {
    const settings = asRecord(edition.data?.settings)
    const eligibility = asRecord(settings?.eligibility) ?? {}
    const maxPpRaw = eligibility.maxPerformance ?? eligibility.maxPp
    const maxPp = typeof maxPpRaw === "number" ? maxPpRaw : Number(maxPpRaw)
    return {
      minRank:
        typeof edition.data?.minRank === "number"
          ? edition.data.minRank
          : (edition.data?.min_rank as number | null | undefined),
      maxRank:
        typeof edition.data?.maxRank === "number"
          ? edition.data.maxRank
          : (edition.data?.max_rank as number | null | undefined),
      countries: edition.data?.countries,
      settings: edition.data?.settings,
      maxPerformance: Number.isFinite(maxPp) && maxPp > 0 ? maxPp : null,
    }
  }, [edition.data])

  const page = useMemo(() => asPagedList<Row>(queue.data, paging.limit), [queue.data, paging.limit])
  const counts = {
    pending: Number((page.meta.counts as { pending?: number } | undefined)?.pending ?? 0),
    reviewed: Number((page.meta.counts as { reviewed?: number } | undefined)?.reviewed ?? 0),
    appeals: Number((page.meta.counts as { appeals?: number } | undefined)?.appeals ?? 0),
  }

  const queueItems = useMemo(() => {
    return page.items.map((item) => {
      const player = (item.player && typeof item.player === "object" ? item.player : item) as Row
      const playerId = String(item.playerId ?? player.id ?? "")
      const screening = item.screening && typeof item.screening === "object" ? (item.screening as Row) : null
      const status = String(item.status ?? screening?.status ?? "pending")
      const check = checkPlayerAgainstEdition(editionRules, {
        rank: (() => {
          const raw = player.rank ?? rowUserRank(player)
          const n = typeof raw === "number" ? raw : Number(String(raw).replace(/[#,\s]/g, ""))
          return Number.isFinite(n) ? n : null
        })(),
        bws: typeof player.bws === "number" ? player.bws : null,
        tier: typeof player.tier === "string" ? player.tier : null,
        country: rowUserCountry(player),
        status: String(player.status ?? ""),
        pp: typeof player.pp === "number" ? player.pp : null,
        profile: player.profile,
      })
      return { player, playerId, screening, status, check }
    })
  }, [page.items, editionRules])

  const [selectedItem, setSelectedItem] = useState<(typeof queueItems)[number] | null>(null)
  const selected = selectedItem && selectedItem.playerId === selectedPlayerId ? selectedItem : null

  async function openItem(playerId: string) {
    const item = queueItems.find((row) => row.playerId === playerId) ?? null
    setSelectedItem(item)
    setSelectedPlayerId(playerId)
    setAllowAppeal(item?.screening?.appealable !== false)
    setNotes(String(item?.screening?.notes ?? ""))
    setReply("")
    const rankMissing =
      item != null
      && (item.player.rank == null || item.player.rank === "")
      && item.check.reasons.includes("rank_missing")
    if (!rankMissing) return
    try {
      await refreshPlayerOsu(playerId)
      refresh()
    } catch {
      // Soft: screening still works with missing rank; staff can force-approve.
    }
  }

  async function ensureScreening(playerId: string, existing: Row | null) {
    if (existing?.id != null) return existing
    return (await createScreening({ edition_id, player_id: playerId })) as Row
  }

  const decide = useMutation({
    mutationFn: async (input: {
      playerId: string
      existing: Row | null
      status: "approved" | "rejected"
      appealable?: boolean
      result?: Record<string, unknown>
    }) => {
      const screening = await ensureScreening(input.playerId, input.existing)
      return finalizeScreening(String(screening.id), {
        status: input.status,
        notes: notes.trim() || undefined,
        appealable: input.status === "rejected" ? input.appealable : undefined,
        result: input.result,
      })
    },
    onSuccess: (_, vars) => {
      notify.success(
        t(vars.status === "approved" ? "dashboard:screenings.approved" : "dashboard:screenings.rejected"),
      )
      setSelectedPlayerId(null)
      setSelectedItem(null)
      refresh()
    },
    onError: (error) => notify.error(error),
  })

  const revert = useMutation({
    mutationFn: (id: string) => revertScreening(id),
    onSuccess: () => {
      notify.success(t("dashboard:screenings.reverted"))
      setSelectedPlayerId(null)
      setSelectedItem(null)
      refresh()
    },
    onError: (error) => notify.error(error),
  })

  const review = useMutation({
    mutationFn: (body: { decision?: "accepted" | "denied"; message?: string }) =>
      reviewScreeningAppeal(String(selected?.screening?.id), body),
    onSuccess: (_, body) => {
      const key = !body.decision
        ? "dashboard:screenings.replySent"
        : body.decision === "accepted"
          ? "dashboard:screenings.appealAccepted"
          : "dashboard:screenings.appealDenied"
      notify.success(t(key))
      setReply("")
      setSelectedPlayerId(null)
      setSelectedItem(null)
      refresh()
    },
    onError: (error) => notify.error(error),
  })

  async function confirmThen(options: Parameters<typeof feedback.confirm>[0], action: () => void) {
    if (await feedback.confirm(options)) action()
  }

  async function bulkApprovePassing() {
    if (counts.pending === 0) {
      notify.info(t("dashboard:screenings.bulkNonePass"))
      return
    }
    const ok = await feedback.confirm({
      title: t("dashboard:screenings.bulkConfirmTitle", { count: counts.pending }),
      description: t("dashboard:screenings.bulkConfirmBody"),
      confirmLabel: t("dashboard:screenings.bulkApprove"),
    })
    if (!ok) return
    bulkDoneRef.current = false
    setBulkBusy(true)
    setBulkProgress({
      status: "queued",
      total: counts.pending,
      done: 0,
      approved: 0,
      skipped: 0,
      failed: 0,
    })
    try {
      // One HTTP enqueue; progress arrives on the edition WS room.
      const job = await enqueueAutoApproveScreenings(edition_id)
      setBulkJobId(String(job.id))
    } catch (error) {
      notify.error(error)
      setBulkProgress(null)
      setBulkJobId(null)
      setBulkBusy(false)
    }
  }

  const visible = queueItems

  return (
    <EditionPageChrome
      title={t("dashboard:screenings.title")}
      description={t("dashboard:screenings.queueDescription")}
      actions={
        <Toolbar>
          <Button
            disabled={bulkBusy || counts.pending === 0}
            loading={bulkBusy}
            onClick={() => void bulkApprovePassing()}
          >
            {t("dashboard:screenings.bulkApprove")}
          </Button>
          <Button variant="outline" onClick={() => setAnnounceOpen(true)}>
            {t("dashboard:screenings.announceResults")}
          </Button>
        </Toolbar>
      }
    >
      <AnnounceResultsDialog
        editionId={edition_id}
        guildId={guild_id}
        open={announceOpen}
        onOpenChange={setAnnounceOpen}
      />
      <Stack spacing="loose">
        <EditionOpsNextBanner
          editionId={edition_id}
          edition={(edition.data ?? null) as Row | null}
          editionBase={editionBase}
          stepIds={["screen", "announce", "startTournament", "toAssignment"]}
        />
        {bulkProgress ? <ScreeningJobProgress value={bulkProgress} /> : null}

        <Toolbar>
          <Button size="sm" variant={tab === "pending" ? "default" : "outline"} onClick={() => setTab("pending")}>
            {t("dashboard:screenings.tabPending")} ({counts.pending})
          </Button>
          <Button size="sm" variant={tab === "reviewed" ? "default" : "outline"} onClick={() => setTab("reviewed")}>
            {t("dashboard:screenings.tabReviewed")} ({counts.reviewed})
          </Button>
          <Button size="sm" variant={tab === "appeals" ? "default" : "outline"} onClick={() => setTab("appeals")}>
            {t("dashboard:screenings.tabAppeals")} ({counts.appeals})
          </Button>
        </Toolbar>

        <ListFilters
          search={filters.values.q}
          onSearchChange={(q) => filters.set({ q })}
          searchPlaceholder={t("dashboard:screenings.searchPlaceholder")}
          activeCount={filters.values.q ? 1 : 0}
          onClear={filters.clear}
        >
          <FilterSelect
            label={t("dashboard:common.colStatus")}
            value={tab === "pending" ? "" : tab}
            onChange={(value) => setTab((value || "pending") as QueueTab)}
            options={[
              { value: "reviewed", label: t("dashboard:screenings.tabReviewed") },
              { value: "appeals", label: t("dashboard:screenings.tabAppeals") },
            ]}
          />
        </ListFilters>

        {queue.isLoading ? <LoadingState /> : null}
        {!queue.isLoading && visible.length === 0 ? (
          <EmptyState
            title={
              tab === "pending"
                ? t("dashboard:screenings.emptyPending")
                : tab === "appeals"
                  ? t("dashboard:screenings.noAppeals")
                  : t("dashboard:screenings.empty")
            }
          />
        ) : null}

        {page.meta.total > 0 ? (
          <ListCount shown={visible.length} total={page.meta.total} />
        ) : null}

        <RosterCardGrid compact>
          {visible.map((item) => {
            const country = rowUserCountry(item.player)
            const cover =
              (typeof item.player.coverUrl === "string" && item.player.coverUrl)
              || (typeof item.player.banner === "string" && item.player.banner)
              || null
            return (
              <RosterCard
                key={item.playerId}
                compact
                coverUrl={cover}
                avatarUrl={rowUserAvatar(item.player)}
                title={rowUserDisplayName(item.player)}
                subtitle={rowUserRank(item.player) ?? "—"}
                country={country}
                status={item.screening ? item.status : "pending"}
                statusKind="screening"
                meta={
                  item.check.ok ? (
                    <Badge variant="secondary">{t("dashboard:screenings.verifyPass")}</Badge>
                  ) : (
                    <Badge variant="destructive">{t("dashboard:screenings.verifyFail")}</Badge>
                  )
                }
                onClick={() => void openItem(item.playerId)}
                actions={
                  <RosterCardActions>
                    <RosterCardActionButton
                      variant="default"
                      onClick={() => void openItem(item.playerId)}
                    >
                      {t("dashboard:screenings.verify")}
                    </RosterCardActionButton>
                  </RosterCardActions>
                }
              />
            )
          })}
        </RosterCardGrid>
        <ListPagination
          page={page.meta.page}
          limit={page.meta.limit}
          total={page.meta.total}
          pages={page.meta.pages}
          shown={visible.length}
          disabled={queue.isFetching}
          onPageChange={paging.setPage}
          onLimitChange={paging.setLimit}
        />

        <Dialog
          open={selected != null}
          onOpenChange={(open) => {
            if (!open) {
              setSelectedPlayerId(null)
              setSelectedItem(null)
            }
          }}
        >
          <DialogContent size="lg">
            {selected ? (
              <>
                <DialogHeader>
                  <DialogTitle>
                    {t("dashboard:screenings.playerTitle", {
                      name: rowUserDisplayName(selected.player),
                    })}
                  </DialogTitle>
                  <DialogDescription>{t("dashboard:screenings.inspectDescription")}</DialogDescription>
                </DialogHeader>
                <Stack spacing="loose">
                  <div className="screening-detail__hero">
                    {(typeof selected.player.coverUrl === "string" && selected.player.coverUrl)
                    || (typeof selected.player.banner === "string" && selected.player.banner) ? (
                      <img
                        src={String(selected.player.coverUrl ?? selected.player.banner)}
                        alt=""
                        className="screening-detail__cover"
                      />
                    ) : (
                      <div className="screening-detail__cover screening-detail__cover--empty" />
                    )}
                    <Toolbar>
                      <EntityThumb
                        kind="avatar"
                        src={rowUserAvatar(selected.player)}
                        name={rowUserDisplayName(selected.player)}
                      />
                      <StatusChip kind="screening" status={selected.status} />
                      <Text muted>
                        {t("dashboard:rows.rank")}: {rowUserRank(selected.player) ?? "—"}
                        {typeof selected.player.bws === "number" ? ` · BWS #${selected.player.bws.toLocaleString("en-US")}` : null}
                        {typeof selected.player.tier === "string" ? ` · ${selected.player.tier}` : null}
                      </Text>
                    </Toolbar>
                  </div>

                  <div>
                    <Text style={{ fontWeight: 600 }}>{t("dashboard:screenings.verifyResult")}</Text>
                    {selected.check.ok ? (
                      <Text muted>{t("dashboard:screenings.verifyPass")}</Text>
                    ) : (
                      <Stack spacing="tight">
                        <Text muted>{t("dashboard:screenings.verifyFail")}</Text>
                        {selected.check.reasons.map((reason) => (
                          <Badge key={reason} variant="destructive">
                            {t(reasonLabelKey(reason))}
                          </Badge>
                        ))}
                      </Stack>
                    )}
                  </div>

                  <Textarea
                    rows={3}
                    value={notes}
                    placeholder={t("dashboard:screenings.notes")}
                    onChange={(event) => setNotes(event.target.value)}
                  />

                  <Toolbar>
                    <Checkbox
                      checked={allowAppeal}
                      onCheckedChange={(checked) => setAllowAppeal(checked === true)}
                    />
                    <Text>{t("dashboard:screenings.allowAppeal")}</Text>
                  </Toolbar>
                  <Text muted>{t("dashboard:screenings.allowAppealHint")}</Text>

                  {selected.screening
                  && String(selected.screening.appealStatus ?? selected.screening.appeal_status ?? "") ? (
                    <Stack spacing="tight">
                      <Text style={{ fontWeight: 600 }}>{t("dashboard:screenings.appealReview")}</Text>
                      <AppealThread messages={appealMessagesOf(selected.screening)} />
                      <Textarea
                        rows={2}
                        value={reply}
                        placeholder={t("dashboard:screenings.replyPlaceholder")}
                        onChange={(event) => setReply(event.target.value)}
                      />
                      <Toolbar>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!appealsOpen || review.isPending}
                          onClick={() => review.mutate({ message: reply.trim() || undefined })}
                        >
                          {t("dashboard:screenings.sendReply")}
                        </Button>
                        <Button
                          size="sm"
                          disabled={!appealsOpen || review.isPending}
                          onClick={() =>
                            void confirmThen(
                              {
                                title: t("dashboard:screenings.acceptConfirmTitle"),
                                description: t("dashboard:screenings.acceptConfirmBody"),
                                confirmLabel: t("dashboard:screenings.acceptAppeal"),
                              },
                              () =>
                                review.mutate({
                                  decision: "accepted",
                                  message: reply.trim() || undefined,
                                }),
                            )
                          }
                        >
                          {t("dashboard:screenings.acceptAppeal")}
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={!appealsOpen || review.isPending}
                          onClick={() =>
                            void confirmThen(
                              {
                                title: t("dashboard:screenings.denyConfirmTitle"),
                                description: t("dashboard:screenings.denyConfirmBody"),
                                confirmLabel: t("dashboard:screenings.denyAppeal"),
                                destructive: true,
                              },
                              () =>
                                review.mutate({
                                  decision: "denied",
                                  message: reply.trim() || undefined,
                                }),
                            )
                          }
                        >
                          {t("dashboard:screenings.denyAppeal")}
                        </Button>
                      </Toolbar>
                    </Stack>
                  ) : null}

                  <Toolbar>
                    <Button
                      disabled={decide.isPending}
                      loading={decide.isPending && decide.variables?.status === "approved"}
                      onClick={() =>
                        void confirmThen(
                          {
                            title: t("dashboard:screenings.approveConfirmTitle"),
                            description: selected.check.ok
                              ? t("dashboard:screenings.approveConfirmBody")
                              : t("dashboard:screenings.forceApproveConfirmBody"),
                            confirmLabel: selected.check.ok
                              ? t("dashboard:ops.approve")
                              : t("dashboard:screenings.forceApprove"),
                          },
                          () =>
                            decide.mutate({
                              playerId: selected.playerId,
                              existing: selected.screening,
                              status: "approved",
                              result: {
                                reasons: selected.check.reasons,
                                forced: !selected.check.ok,
                              },
                            }),
                        )
                      }
                    >
                      {selected.check.ok
                        ? t("dashboard:ops.approve")
                        : t("dashboard:screenings.forceApprove")}
                    </Button>
                    <Button
                      variant="destructive"
                      disabled={decide.isPending}
                      onClick={() =>
                        void confirmThen(
                          {
                            title: t("dashboard:screenings.rejectConfirmTitle"),
                            description: t("dashboard:screenings.rejectConfirmBody"),
                            confirmLabel: t("dashboard:ops.reject"),
                            destructive: true,
                          },
                          () =>
                            decide.mutate({
                              playerId: selected.playerId,
                              existing: selected.screening,
                              status: "rejected",
                              appealable: true,
                              result: { reasons: selected.check.reasons },
                            }),
                        )
                      }
                    >
                      {t("dashboard:screenings.rejectAppealable")}
                    </Button>
                    <Button
                      variant="destructive"
                      disabled={decide.isPending}
                      onClick={() =>
                        void confirmThen(
                          {
                            title: t("dashboard:screenings.rejectFinalConfirmTitle"),
                            description: t("dashboard:screenings.rejectFinalConfirmBody"),
                            confirmLabel: t("dashboard:screenings.rejectFinal"),
                            destructive: true,
                          },
                          () =>
                            decide.mutate({
                              playerId: selected.playerId,
                              existing: selected.screening,
                              status: "rejected",
                              appealable: false,
                              result: { reasons: selected.check.reasons, final: true },
                            }),
                        )
                      }
                    >
                      {t("dashboard:screenings.rejectFinal")}
                    </Button>
                    {selected.screening
                    && (selected.status === "approved" || selected.status === "rejected") ? (
                      <Button
                        variant="ghost"
                        loading={revert.isPending}
                        onClick={() =>
                          void confirmThen(
                            {
                              title: t("dashboard:screenings.revertConfirmTitle"),
                              description: t("dashboard:screenings.revertConfirmBody"),
                              confirmLabel: t("dashboard:screenings.revert"),
                              destructive: true,
                            },
                            () => revert.mutate(String(selected.screening?.id)),
                          )
                        }
                      >
                        {t("dashboard:screenings.revert")}
                      </Button>
                    ) : null}
                  </Toolbar>
                  {selected.screening?.reviewedAt || selected.screening?.reviewed_at ? (
                    <Text muted>
                      {t("dashboard:screenings.reviewedAt")}:{" "}
                      {formatDateTime(
                        String(selected.screening.reviewedAt ?? selected.screening.reviewed_at),
                      )}
                    </Text>
                  ) : null}
                </Stack>
              </>
            ) : null}
          </DialogContent>
        </Dialog>
      </Stack>
    </EditionPageChrome>
  )
}
