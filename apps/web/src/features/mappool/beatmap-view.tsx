"use client"

import type { SuggestionView } from '@osutourney/contracts/features';
import { playedBeatmapStats } from '@osutourney/rules/beatmap-stats';
import {
  Button,
  EmptyState,
  LoadingState,
  SlotChip,
  sortBySlot,
  Stack,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
} from "@osutourney/ui"
import {
  IconArrowLeft,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconDeviceGamepad2,
  IconMessageCircle,
  IconMusic,
  IconStar,
  IconUser,
} from "@tabler/icons-react"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"
import { AudioPlayer } from "@/components/audio-player/audio-player"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { IconAction } from "@/components/icon-action"
import { useNotify } from "@/components/notify/toast"
import { RatingSummary } from "@/features/community/stars"
import { VoteButtons } from "@/features/community/vote-buttons"
import { Thread, threadKey } from "@/features/community/thread"
import { getThread, voteSubject } from "@/features/community/api"
import { getEdition } from "@/lib/dashboard-api"
import { useEditionCan } from "@/hooks/use-edition-access"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { getMappool, listSuggestions, lookupOsuBeatmap } from "@/features/mappool/api"
import { MapActions } from "@/features/mappool/map-actions"
import { Replays } from "@/features/mappool/replays"
import { listReplays } from "@/features/mappool/replays-api"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { readEditionSettings, resolveSlotColors } from "@/lib/edition-config"
import { asRecord } from "@/lib/format-record"
import { beatmapPreviewUrl, formatBeatmapDuration } from "@/lib/osu-beatmap"
import "./beatmap-view.css"

type Tab = "replays" | "comments"

const text = (...values: unknown[]) => values.map((value) => (value == null ? "" : String(value))).find(Boolean) ?? ""

/** Everything about one map of a pool: its card, the replays and what the staff says about it. */
export function BeatmapView({
  base,
  editionId,
  mappoolId,
  osuBeatmapId,
}: {
  /** Dashboard URL of the pool. */
  base: string
  editionId: string
  mappoolId: string
  osuBeatmapId: number
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const router = useRouter()
  const params = useSearchParams()
  const tab: Tab = params.get("tab") === "comments" ? "comments" : "replays"
  const asked = params.get("suggestion")
  const [busy, setBusy] = useState(false)
  const canSeeSuggestions = useEditionCan(editionId, ["viewHiddenMappools"])
  const canUpload = useEditionCan(editionId, ["uploadReplays"])
  const canManage = useEditionCan(editionId, ["manageAll"])
  useEditionRealtime(editionId, ["mappool", mappoolId], ["mappool", "beatmap"])

  const pool = useQuery({ queryKey: ["mappool", mappoolId], queryFn: () => getMappool(mappoolId) })
  const suggestions = useQuery({
    queryKey: ["mappool-suggestions", mappoolId],
    queryFn: () => listSuggestions(mappoolId),
    enabled: canSeeSuggestions,
  })
  const edition = useQuery({ queryKey: ["dash-edition", editionId], queryFn: () => getEdition(editionId) })
  const lookup = useQuery({
    queryKey: ["osu-beatmap", osuBeatmapId],
    queryFn: () => lookupOsuBeatmap(String(osuBeatmapId)),
    staleTime: 60 * 60_000,
    retry: false,
  })
  const subject = { type: "pool_map", key: `${mappoolId}:${osuBeatmapId}` }
  const thread = useQuery({ queryKey: threadKey(subject), queryFn: () => getThread(subject), enabled: canSeeSuggestions })
  const replays = useQuery({
    queryKey: ["replays", mappoolId, osuBeatmapId],
    queryFn: () => listReplays(mappoolId, osuBeatmapId),
    enabled: canSeeSuggestions,
  })

  const maps = sortBySlot(pool.data?.beatmaps ?? [], (row) => String(row.slot ?? ""))
  const position = maps.findIndex((row) => Number(row.osuBeatmapId) === osuBeatmapId)
  const proposals = (suggestions.data ?? []).filter((row) => row.osuBeatmapId === osuBeatmapId)
  // The card of a proposal links here with its id: the same map may be proposed for several slots.
  const suggested: SuggestionView | undefined =
    proposals.find((row) => String(row.id) === asked) ?? proposals[0]
  // Opened from a proposal for another slot, the sheet is the proposal's.
  const inPool = position >= 0 ? maps[position] : undefined
  const other = proposals.find((row) => String(row.id) === asked && row.slot !== String(inPool?.slot ?? ""))
  const selected = other ? undefined : inPool

  if (pool.isLoading || (!selected && suggestions.isLoading)) return <LoadingState />

  const row = (selected ?? suggested) as Record<string, unknown> | undefined
  if (!row) {
    return (
      <Stack>
        <EmptyState icon={<IconMusic size={28} />} title={t("dashboard:mappools.mapGone")} />
        <Button variant="outline" render={<Link href={base} />}>
          <IconArrowLeft size={14} aria-hidden />
          {t("dashboard:mappools.backToPool")}
        </Button>
      </Stack>
    )
  }

  const meta = asRecord(row.metadata) ?? {}
  const osu = lookup.data
  const slot = String(row.slot ?? "")
  const played = playedBeatmapStats(
    { ...asRecord(osu), ...meta }, slot, row.mods, row.gamemode ?? pool.data?.gamemode,
  )
  const setId = text(meta.beatmapSetId, meta.beatmapset_id, osu?.beatmapSetId)
  const cover = text(meta.coverUrl, meta.cover_url, osu?.coverUrl)
  const title = text(row.title, osu?.title, osuBeatmapId)
  const artist = text(row.artist, osu?.artist)
  const difficulty = text(row.difficulty, row.version, osu?.difficulty)
  const mapper = text(row.mapper, meta.mapper, osu?.mapper)
  const stars = Number(text(row.starRatingMods, row.starRating, osu?.starRating) || Number.NaN)
  const colors = resolveSlotColors(readEditionSettings(edition.data?.settings))
  const facts: Array<[string, string]> = [
    ["BPM", text(played.bpm)],
    ["Combo", text(meta.maxCombo, osu?.maxCombo)],
    ...(["cs", "ar", "od", "hp"] as const).map((key): [string, string] => [key.toUpperCase(), text(played[key])]),
  ]

  // A proposed map is voted on its proposal; any other, on the map in this pool.
  const proposal = (suggestions.data ?? []).find((item) => item.osuBeatmapId === osuBeatmapId && item.slot === slot)
  const resolveVoting = () => {
    if (!canSeeSuggestions) return null
    if (proposal) return { subject: { type: "suggestion", key: String(proposal.id) }, votes: proposal.votes }
    return thread.data ? { subject, votes: thread.data.votes } : null
  }
  const voting = resolveVoting()

  async function vote(value: -1 | 0 | 1) {
    if (!voting) return
    setBusy(true)
    try {
      await voteSubject(voting.subject, value)
      await Promise.all([suggestions.refetch(), thread.refetch()])
    } catch (error) {
      notify.error(error)
    } finally {
      setBusy(false)
    }
  }
  const mapHref = (id: unknown) => `${base}/maps/${String(id)}?tab=${tab}`
  const previous = position > 0 ? maps[position - 1] : undefined
  const next = position >= 0 ? maps[position + 1] : undefined

  return (
    <EditionPageChrome
      title={`${slot} · ${title}`}
      crumb={slot}
      actions={
        <Stack row spacing="tight">
          <IconAction label={t("dashboard:mappools.backToPool")} nativeButton={false} render={<Link href={base} />}>
            <IconArrowLeft size={18} />
          </IconAction>
          {previous ? (
            <IconAction
              label={`${String(previous.slot)} · ${text(previous.title, previous.osuBeatmapId)}`}
              nativeButton={false}
              render={<Link href={mapHref(previous.osuBeatmapId)} />}
            >
              <IconChevronLeft size={18} />
            </IconAction>
          ) : null}
          {next ? (
            <IconAction
              label={`${String(next.slot)} · ${text(next.title, next.osuBeatmapId)}`}
              nativeButton={false}
              render={<Link href={mapHref(next.osuBeatmapId)} />}
            >
              <IconChevronRight size={18} />
            </IconAction>
          ) : null}
        </Stack>
      }
    >
      <article className="map-sheet">
        {cover ? <img src={cover} alt="" className="map-sheet__cover" /> : <span className="map-sheet__cover"><IconMusic size={40} aria-hidden /></span>}
        <div className="map-sheet__body">
          <Stack row wrap spacing="tight" style={{ alignItems: "center" }}>
            <SlotChip slot={slot} colors={colors} />
            {selected ? null : <Text as="span" muted>{t("dashboard:mappools.proposedOnly")}</Text>}
          </Stack>
          <div>
            <h2 className="map-sheet__title">{title}{difficulty ? <span> [{difficulty}]</span> : null}</h2>
            {artist ? <Text muted>{artist}</Text> : null}
          </div>
          {meta.comment ? <Text>{String(meta.comment)}</Text> : null}
          {suggested?.note ? <Text muted>{suggested.note}</Text> : null}
          <RatingSummary
            rating={thread.data?.rating ?? { average: null, count: 0 }}
            empty={t("common:community.noReviews")}
          />
          <ul className="map-sheet__facts">
            {Number.isFinite(stars) ? <li><IconStar size={14} aria-hidden />{stars.toFixed(2)}</li> : null}
            {played.duration ? <li><IconClock size={14} aria-hidden />{formatBeatmapDuration(played.duration)}</li> : null}
            {mapper ? <li><IconUser size={14} aria-hidden />{mapper}</li> : null}
            {facts.filter(([, value]) => value).map(([label, value]) => <li key={label}><small>{label}</small>{value}</li>)}
          </ul>
          <AudioPlayer url={beatmapPreviewUrl(text(meta.songUrl, osu?.songUrl) || null, setId || null)} />
          {voting ? (
            <VoteButtons votes={voting.votes} disabled={busy} onVote={(value) => void vote(value)} />
          ) : null}
          <MapActions osuBeatmapId={osuBeatmapId} slot={slot} setId={setId} />
        </div>
      </article>

      {canSeeSuggestions ? (
        <Tabs value={tab} onValueChange={(value) => {
          const next = new URLSearchParams(params)
          next.set("tab", String(value))
          router.replace(`?${next.toString()}`, { scroll: false })
        }}>
          <TabsList>
            <TabsTrigger value="replays">
              <IconDeviceGamepad2 size={16} aria-hidden />
              {t("dashboard:mappools.replays")} {replays.data?.length || ""}
            </TabsTrigger>
            <TabsTrigger value="comments">
              <IconMessageCircle size={16} aria-hidden />
              {t("dashboard:mappools.feedback")} {thread.data?.comments.filter((item) => !item.deleted).length || ""}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="replays">
            <Replays mappoolId={mappoolId} osuBeatmapId={osuBeatmapId} canUpload={canUpload} canManage={canManage} />
          </TabsContent>
          <TabsContent value="comments">
            <Thread subject={subject} summary={false} />
          </TabsContent>
        </Tabs>
      ) : null}
    </EditionPageChrome>
  )
}
