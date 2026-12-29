"use client"

import type { SuggestionView } from "@osutourney/contracts"
import { playedBeatmapStats } from "@osutourney/contracts"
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
  IconBolt,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconDeviceGamepad2,
  IconDownload,
  IconExternalLink,
  IconHash,
  IconMessageCircle,
  IconMusic,
  IconStar,
  IconTerminal2,
  IconUser,
} from "@tabler/icons-react"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { AudioPlayer } from "@/components/audio-player/audio-player"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { IconAction } from "@/components/icon-action"
import { useNotify } from "@/components/notify/toast"
import { RatingSummary } from "@/features/community/stars"
import { Thread, threadKey } from "@/features/community/thread"
import { getThread } from "@/features/community/api"
import { getEdition } from "@/features/dashboard/api"
import { useEditionCan } from "@/features/dashboard/use-edition-access"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { getMappool, listSuggestions, lookupOsuBeatmap } from "@/features/mappool/api"
import { Replays } from "@/features/mappool/replays"
import { listReplays } from "@/features/mappool/replays-api"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { asRecord } from "@/lib/format-record"
import { beatmapPreviewUrl, formatBeatmapDuration, mpCommandsForBeatmap } from "@/lib/osu-beatmap"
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
  const tab: Tab = useSearchParams().get("tab") === "comments" ? "comments" : "replays"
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
  const selected = position >= 0 ? maps[position] : undefined
  const suggested: SuggestionView | undefined = (suggestions.data ?? []).find((row) => row.osuBeatmapId === osuBeatmapId)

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
  const command = mpCommandsForBeatmap(osuBeatmapId, slot)
  const colors = resolveSlotColors(readEditionSettings(edition.data?.settings))
  const facts: Array<[string, string]> = [
    ["BPM", text(played.bpm)],
    ["Combo", text(meta.maxCombo, osu?.maxCombo)],
    ...(["cs", "ar", "od", "hp"] as const).map((key): [string, string] => [key.toUpperCase(), text(played[key])]),
  ]

  const copy = (value: string, done: string) => {
    void navigator.clipboard.writeText(value)
    notify.success(done)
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
          <Stack row wrap spacing="tight">
            <IconAction
              variant="secondary"
              label={t("dashboard:mappools.openOsu")}
              nativeButton={false}
              render={<a href={`https://osu.ppy.sh/b/${osuBeatmapId}`} target="_blank" rel="noreferrer" />}
            >
              <IconExternalLink size={18} />
            </IconAction>
            {setId ? (
              <IconAction
                variant="secondary"
                label={t("dashboard:mappools.downloadSet")}
                nativeButton={false}
                render={<a href={`https://osu.ppy.sh/beatmapsets/${setId}/download`} target="_blank" rel="noreferrer" />}
              >
                <IconDownload size={18} />
              </IconAction>
            ) : null}
            <IconAction
              variant="secondary"
              label="osu!direct"
              nativeButton={false}
              render={<a href={setId ? `osu://dl/${setId}` : `osu://b/${osuBeatmapId}`} />}
            >
              <IconBolt size={18} />
            </IconAction>
            {command ? (
              <IconAction
                variant="secondary"
                label={t("dashboard:mappools.copyMp")}
                onClick={() => copy(command, t("dashboard:mappools.mpCopied"))}
              >
                <IconTerminal2 size={18} />
              </IconAction>
            ) : null}
            <IconAction
              variant="secondary"
              label={t("dashboard:mappools.copyId")}
              onClick={() => copy(String(osuBeatmapId), t("dashboard:mappools.idCopied"))}
            >
              <IconHash size={18} />
            </IconAction>
          </Stack>
        </div>
      </article>

      {canSeeSuggestions ? (
        <Tabs value={tab} onValueChange={(value) => router.replace(`?tab=${String(value)}`, { scroll: false })}>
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
