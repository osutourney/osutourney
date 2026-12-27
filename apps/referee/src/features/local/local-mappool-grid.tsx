import { Button, SlotChip, sortBySlot } from "@osutourney/ui"
import { IconPencil, IconPlayerPlay, IconPlayerStop, IconTrash } from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import type { LocalBeatmap } from "../../lib/local/schema"
import { beatmapCoverUrl, beatmapOsuId } from "../../lib/remote-api"
import { toRemoteBeatmap } from "../../lib/local/mappers"

type LocalMappoolGridProps = {
  t: (key: RefereeMessageKey) => string
  beatmaps: LocalBeatmap[]
  onEdit: (beatmapId: string) => void
  onRemove: (beatmapId: string) => void
}

function dash(value: unknown): string {
  return value == null || value === "" ? "—" : String(value)
}

function formatDuration(seconds?: number) {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—"
  const total = Math.round(seconds)
  const minutes = Math.floor(total / 60)
  const rest = total % 60
  return `${minutes}:${rest.toString().padStart(2, "0")}`
}

function previewUrlFor(bm: LocalBeatmap): string | undefined {
  const song = bm.songUrl?.trim()
  if (song && /^https?:\/\//i.test(song)) return song
  if (bm.beatmapSetId != null && String(bm.beatmapSetId).trim()) {
    return `https://b.ppy.sh/preview/${String(bm.beatmapSetId).trim()}.mp3`
  }
  return undefined
}

let sharedAudio: HTMLAudioElement | null = null
let sharedStop: (() => void) | null = null

function stopSharedPreview() {
  sharedStop?.()
  sharedStop = null
  if (sharedAudio) {
    sharedAudio.pause()
    sharedAudio.src = ""
    sharedAudio = null
  }
}

function PreviewButton({
  url,
  label,
}: {
  url?: string
  label: string
}) {
  const [playing, setPlaying] = useState(false)
  const stopRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => {
      stopRef.current?.()
    }
  }, [])

  if (!url) {
    return (
      <Button size="sm" variant="ghost" disabled>
        <IconPlayerPlay size={14} />
        <span>{label}</span>
      </Button>
    )
  }

  return (
    <Button
      size="sm"
      variant="ghost"
      onClick={() => {
        if (playing) {
          stopSharedPreview()
          setPlaying(false)
          stopRef.current = null
          return
        }
        stopSharedPreview()
        const audio = new Audio(url)
        sharedAudio = audio
        const stop = () => {
          setPlaying(false)
          stopRef.current = null
        }
        sharedStop = stop
        stopRef.current = stop
        audio.addEventListener("ended", () => {
          stopSharedPreview()
          setPlaying(false)
        })
        void audio.play().then(() => setPlaying(true)).catch(() => {
          stopSharedPreview()
          setPlaying(false)
        })
      }}
    >
      {playing ? <IconPlayerStop size={14} /> : <IconPlayerPlay size={14} />}
      <span>{label}</span>
    </Button>
  )
}

/** Web-style `beatmap-card` grid (portal layout). No custom pool cover upload. */
export function LocalMappoolGrid({ t, beatmaps, onEdit, onRemove }: LocalMappoolGridProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const sorted = sortBySlot([...beatmaps], (bm) => bm.slot)

  useEffect(() => {
    if (!copiedId) return
    const timer = window.setTimeout(() => setCopiedId(null), 1500)
    return () => window.clearTimeout(timer)
  }, [copiedId])

  if (sorted.length === 0) {
    return <p className="beatmap-card__sub">{t("mappoolEmpty")}</p>
  }

  return (
    <div className="beatmap-card-grid">
      {sorted.map((bm) => {
        const remote = toRemoteBeatmap(bm)
        const osuId = beatmapOsuId(remote)
        const cover = beatmapCoverUrl(remote)
        const title = bm.title ?? (osuId ? String(osuId) : String(bm.id))
        const subline = [bm.artist, bm.mapper].filter(Boolean).join(" · ")
        const previewUrl = previewUrlFor(bm)
        const sr = bm.sr != null && Number.isFinite(bm.sr) ? bm.sr.toFixed(2) : "—"
        const stats: Array<[string, string]> = [
          ["★", sr],
          ["BPM", dash(bm.bpm != null ? Math.round(bm.bpm) : null)],
          ["", formatDuration(bm.length)],
          ["Combo", dash(bm.maxCombo)],
          ["CS", dash(bm.cs)],
          ["AR", dash(bm.ar)],
          ["OD", dash(bm.od)],
          ["HP", dash(bm.hp)],
        ]

        return (
          <article key={bm.id} className="beatmap-card beatmap-card--portal">
            <div className="beatmap-card__media">
              {cover ? (
                <img src={cover} alt="" className="beatmap-card__cover" loading="lazy" />
              ) : (
                <div className="beatmap-card__cover beatmap-card__cover--empty">
                  {t("localNoCover")}
                </div>
              )}
              {bm.slot ? <SlotChip slot={bm.slot} className="beatmap-card__slot" /> : null}
            </div>
            <div className="beatmap-card__body">
              <div className="beatmap-card__title">
                <span className="beatmap-card__name">{title}</span>
                {bm.version ? (
                  <span className="beatmap-card__diff">[{bm.version}]</span>
                ) : null}
                {bm.tiebreaker ? (
                  <span className="beatmap-card__diff">· {t("localTiebreaker")}</span>
                ) : null}
              </div>
              {subline ? <div className="beatmap-card__sub">{subline}</div> : null}
              <div className="beatmap-card__stats">
                {stats.map(([label, value]) => (
                  <span key={label || "len"} className="beatmap-card__stat">
                    {label ? `${label} ${value}` : value}
                  </span>
                ))}
                {osuId ? <span className="beatmap-card__stat">#{osuId}</span> : null}
              </div>
              <div className="beatmap-card__actions">
                <PreviewButton url={previewUrl} label={t("localPreview")} />
                {osuId ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    render={
                      <a
                        href={`https://osu.ppy.sh/b/${osuId}`}
                        target="_blank"
                        rel="noreferrer"
                      />
                    }
                  >
                    osu!
                  </Button>
                ) : null}
                {osuId ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      void navigator.clipboard?.writeText(String(osuId))
                      setCopiedId(bm.id)
                    }}
                  >
                    {copiedId === bm.id ? t("localCopied") : t("localCopyId")}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    onEdit(bm.id)
                  }}
                >
                  <IconPencil size={14} />
                  <span>{t("localEdit")}</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    onRemove(bm.id)
                  }}
                >
                  <IconTrash size={14} />
                  <span>{t("localRemove")}</span>
                </Button>
              </div>
            </div>
          </article>
        )
      })}
    </div>
  )
}
