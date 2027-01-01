"use client"

import { useTournamentGuildId } from "@/hooks/use-tournament-guild"
import type { ScreeningQueueItemView } from "@osutourney/contracts/read-views"
import { appealsOpenForEdition } from "@osutourney/contracts/screening-appeal"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { rowUserCountry, rowUserRank } from "@/components/entity"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { parseEntityId } from "@osutourney/contracts/ids"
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
} from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { checkPlayerAgainstEdition } from "@/features/screening/eligibility-check"
import { type ScreeningJobProgressValue } from "@/features/screening/screening-job-progress"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"
import { type Row } from "@/features/screening/screening-rows"
import { FILTER_KEYS, type QueueTab } from "@/features/screening/screenings-model"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

export function useScreeningsPage() {
  const { t, lng } = useSiteI18n()
  const { edition_id, tournament_id } = useParams<{
    edition_id: string
    tournament_id: string
  }>()
  const guild_id = useTournamentGuildId(tournament_id)
  const notify = useNotify()
  const feedback = useFeedback()
  const [announceOpen, setAnnounceOpen] = useState(false)
  const qc = useQueryClient()
  useEditionRealtime(edition_id, ["screenings", "players"], ["screening", "player"])
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const editionBase = `/${lng}/dashboard/${tournament_id}/${edition_id}`

  const tab = (filters.values.tab || "pending") as QueueTab
  const setTab = (next: QueueTab) => filters.set({ tab: next === "pending" ? "" : next })

  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null)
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
    const eligibility = readStoredEditionSettings(edition.data?.settings).eligibility ?? {}
    const maxPpRaw = eligibility.maxPerformance ?? eligibility.maxPp
    const maxPp = typeof maxPpRaw === "number" ? maxPpRaw : Number(maxPpRaw)
    return {
      minRank: edition.data?.minRank,
      maxRank: edition.data?.maxRank,
      countries: edition.data?.countries,
      settings: edition.data?.settings,
      maxPerformance: Number.isFinite(maxPp) && maxPp > 0 ? maxPp : null,
    }
  }, [edition.data])

  const page = useMemo(() => asPagedList<ScreeningQueueItemView>(queue.data, paging.limit), [queue.data, paging.limit])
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
      const decisionKey =
        body.decision === "accepted"
          ? "dashboard:screenings.appealAccepted"
          : "dashboard:screenings.appealDenied"
      notify.success(t(body.decision ? decisionKey : "dashboard:screenings.replySent"))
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

  return {
    t,
    edition_id,
    guild_id,
    announceOpen,
    setAnnounceOpen,
    filters,
    paging,
    editionBase,
    tab,
    setTab,
    setSelectedPlayerId,
    notes,
    setNotes,
    reply,
    setReply,
    bulkBusy,
    bulkProgress,
    edition,
    appealsOpen,
    queue,
    page,
    counts,
    setSelectedItem,
    selected,
    openItem,
    decide,
    revert,
    review,
    confirmThen,
    bulkApprovePassing,
    visible,
  }
}

export type ScreeningsPageModel = ReturnType<typeof useScreeningsPage>
