"use client"

import { difficultyStatsOf, gamemodeIndex, playedBeatmapStats } from '@osutourney/rules/beatmap-stats';
import { SlotChip, sortBySlot } from "@osutourney/ui"
import { IconCheck, IconExternalLink, IconHash, IconTerminal2 } from "@tabler/icons-react"
import { useEffect, useState, type ReactNode } from "react"
import { AudioPlayer } from "@/components/audio-player/audio-player"
import { IconAction } from "@/components/icon-action"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecord } from "@/lib/format-record"
import {
  beatmapPreviewUrl,
  formatBeatmapDuration,
  mpCommandsForBeatmap,
} from "@/lib/osu-beatmap"
import "./beatmap-card.css"

export type BeatmapRecord = Record<string, unknown>

export type BeatmapCardVariant = "portal" | "dashboard"

export type BeatmapCardAction = "preview" | "osu" | "mp" | "id"

function dash(value: unknown): string {
  return value == null || value === "" ? "—" : String(value)
}

/** Star rating as a number (mod-adjusted wins over base). */
export function beatmapStarValue(row: BeatmapRecord): number | null {
  const value = row.starRatingMods ?? row.star_rating_mods ?? row.starRating ?? row.star_rating
  if (value == null || value === "") return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

export function beatmapStarLabel(row: BeatmapRecord): string {
  const value = beatmapStarValue(row)
  return value == null ? "—" : value.toFixed(2)
}

export function poolStarSpread(maps: BeatmapRecord[]) {
  const values = maps.map(beatmapStarValue).filter((v): v is number => v != null)
  if (!values.length) return null
  return {
    min: Math.min(...values),
    max: Math.max(...values),
    avg: values.reduce((sum, v) => sum + v, 0) / values.length,
  }
}

export function beatmapOsuId(row: BeatmapRecord): number | null {
  return Number(row.osuBeatmapId ?? row.osu_beatmap_id ?? 0) || null
}

/** Audio preview URL for a beatmap row (metadata song URL, else osu! set preview mp3). */
export function beatmapRowPreviewUrl(row: BeatmapRecord): string | undefined {
  const meta = asRecord(row.metadata) ?? {}
  const songUrl = meta.songUrl ?? meta.song_url
  const setId = meta.beatmapSetId ?? meta.beatmapset_id ?? meta.setId
  return beatmapPreviewUrl(
    songUrl == null ? null : String(songUrl),
    setId == null ? null : (setId as string | number),
  )
}

export function mpCommandsForBeatmapRows(maps: BeatmapRecord[]) {
  return maps
    .map((row) =>
      mpCommandsForBeatmap(beatmapOsuId(row), row.slot == null ? null : String(row.slot), {
        slotMods: row.mods,
        mode: gamemodeIndex(row.gamemode),
      }),
    )
    .filter(Boolean)
    .join("\n")
}

/** Mappack URL stored on a pool row (rules / metadata / legacy column). */
export function poolMappackUrl(row: BeatmapRecord): string {
  const rules = asRecord(row.rules) ?? {}
  const meta = asRecord(row.metadata) ?? {}
  return String(rules.mappackUrl ?? meta.mappackUrl ?? row.mappack_url ?? row.mappackUrl ?? "")
}

export function isPoolPublished(row: BeatmapRecord): boolean {
  return row.published === true || row.visibility === "published"
}

/** Pool cover: explicit `rules.coverUrl` first, else `row.coverUrl`, else TB / first beatmap cover. */
export function poolCoverUrl(row: BeatmapRecord): string {
  const rules = asRecord(row.rules) ?? {}
  const meta = asRecord(row.metadata) ?? {}
  const stored = String(
    rules.coverUrl ?? rules.cover_url ?? row.coverUrl ?? row.cover_url ?? meta.coverUrl ?? meta.cover_url ?? "",
  ).trim()
  if (stored) return stored
  const maps = Array.isArray(row.beatmaps) ? (row.beatmaps as BeatmapRecord[]) : []
  const sorted = sortBySlot(maps, (map) => String(map.slot ?? ""))
  const tb = sorted.find((map) => String(map.slot ?? "").toUpperCase().startsWith("TB"))
  const pickMeta = asRecord((tb ?? sorted[0])?.metadata) ?? {}
  return String(pickMeta.coverUrl ?? pickMeta.cover_url ?? "")
}

function writeClipboard(text: string) {
  if (typeof navigator === "undefined" || !navigator.clipboard) return
  void navigator.clipboard.writeText(text)
}

/** Stars, tempo and each difficulty setting keep their colour across cards. */
const STAT_ACCENT: Record<string, string> = {
  "★": "amber", BPM: "rose", Combo: "violet", AR: "sky", OD: "sky", CS: "sky", HP: "sky",
}

export type BeatmapCardProps = {
  beatmap: BeatmapRecord
  slotColors?: Record<string, string> | null
  variant?: BeatmapCardVariant
  /** Which built-in actions to render. Defaults to all. */
  actions?: BeatmapCardAction[]
  /** Extra controls (dashboard: slot / FM / delete). */
  extraActions?: ReactNode
  /** Shown above the actions. */
  footer?: ReactNode
  /** Locale override for routes outside a tournament. */
  lng?: string
  /** Feedback hooks (toasts). */
  onCopied?: (kind: "mp" | "id") => void
}

const ALL_ACTIONS: BeatmapCardAction[] = ["preview", "osu", "mp", "id"]

export function BeatmapCard({
  beatmap,
  slotColors,
  variant = "portal",
  actions = ALL_ACTIONS,
  extraActions,
  footer,
  lng,
  onCopied,
}: BeatmapCardProps) {
  const { t } = useSiteI18n(lng)
  const meta = asRecord(beatmap.metadata) ?? {}
  const cover = String(meta.coverUrl ?? meta.cover_url ?? "")
  const osuId = beatmapOsuId(beatmap)
  const slot = String(beatmap.slot ?? "")
  const played = playedBeatmapStats(meta, slot, beatmap.mods, beatmap.gamemode)
  const combo = meta.maxCombo ?? meta.max_combo
  const difficulty = beatmap.difficulty ?? beatmap.version
  const title = String(beatmap.title ?? osuId ?? beatmap.id ?? "")
  const mapper = beatmap.mapper ?? meta.mapper ?? meta.creator
  const subline = [beatmap.artist ?? meta.artist, mapper].filter(Boolean).join(" · ")
  const pooler = String(asRecord(beatmap.pooler)?.name ?? "")
  const comment = String(meta.comment ?? "").trim()
  const [copied, setCopied] = useState<"mp" | "id" | null>(null)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(null), 1500)
    return () => window.clearTimeout(timer)
  }, [copied])
  const has = (action: BeatmapCardAction) => actions.includes(action)

  const previewUrl = beatmapRowPreviewUrl(beatmap)

  const stats: Array<[string, string]> = [
    ["★", beatmapStarLabel(beatmap)],
    ["BPM", dash(played.bpm)],
    ["", formatBeatmapDuration(played.duration ?? 0)],
    ["Combo", dash(combo)],
    ...(played.keys == null ? [] : [["", `${played.keys}K`] as [string, string]]),
    ...difficultyStatsOf(beatmap.gamemode).map(
      (stat): [string, string] => [stat.toUpperCase(), dash(played[stat])],
    ),
  ]

  const coverMedia = cover ? (
    <img src={cover} alt="" className="beatmap-card__cover" loading="lazy" />
  ) : (
    <div className="beatmap-card__cover beatmap-card__cover--empty">
      {variant === "dashboard" ? null : t("dashboard:mappools.noCover")}
    </div>
  )

  return (
    <article className={`beatmap-card beatmap-card--${variant}`}>
      <div className="beatmap-card__media" aria-hidden={variant === "dashboard" ? true : undefined}>
        {coverMedia}
        {slot ? (
          <SlotChip slot={slot} colors={slotColors} className="beatmap-card__slot" />
        ) : null}
      </div>
      <div className="beatmap-card__body">
        <div className="beatmap-card__title">
          <span className="beatmap-card__name">{title}</span>
          {difficulty ? (
            <span className="beatmap-card__diff">[{String(difficulty)}]</span>
          ) : null}
        </div>
        {subline ? <div className="beatmap-card__sub">{subline}</div> : null}
        {pooler ? (
          <div className="beatmap-card__sub">
            {t("dashboard:mappools.pooledBy", { name: pooler })}
          </div>
        ) : null}
        {comment ? <div className="beatmap-card__sub beatmap-card__comment">{comment}</div> : null}
        <div className="beatmap-card__stats">
          {stats.map(([label, value]) => (
            <span key={label || value} className="beatmap-card__stat" data-accent={STAT_ACCENT[label] ?? "teal"}>
              {label ? `${label} ${value}` : value}
            </span>
          ))}
          {osuId != null ? <span className="beatmap-card__stat">#{osuId}</span> : null}
        </div>
        {has("preview") ? (
          <AudioPlayer url={previewUrl} lng={lng} className="beatmap-card__player" />
        ) : null}
        {footer}
        <div className="beatmap-card__actions">
          {has("osu") && osuId != null ? (
            <IconAction
              label={t("dashboard:mappools.openOsu")}
              nativeButton={false}
              render={<a href={`https://osu.ppy.sh/b/${osuId}`} target="_blank" rel="noreferrer" />}
            >
              <IconExternalLink size={16} />
            </IconAction>
          ) : null}
          {has("mp") ? (
            <IconAction
              label={t("dashboard:mappools.copyMp")}
              disabled={osuId == null}
              onClick={() => {
                writeClipboard(
                  mpCommandsForBeatmap(osuId, slot, {
                    slotMods: beatmap.mods,
                    mode: gamemodeIndex(beatmap.gamemode),
                  }),
                )
                setCopied("mp")
                onCopied?.("mp")
              }}
            >
              {copied === "mp" ? <IconCheck size={16} /> : <IconTerminal2 size={16} />}
            </IconAction>
          ) : null}
          {has("id") && osuId != null ? (
            <IconAction
              label={t("dashboard:mappools.copyId")}
              onClick={() => {
                writeClipboard(String(osuId))
                setCopied("id")
                onCopied?.("id")
              }}
            >
              {copied === "id" ? <IconCheck size={16} /> : <IconHash size={16} />}
            </IconAction>
          ) : null}
          {extraActions}
        </div>
      </div>
    </article>
  )
}
