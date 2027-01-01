"use client"

import { cn, IconButton, Slider } from "@osutourney/ui"
import {
  IconLoader2,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconVolume,
  IconVolume2,
  IconVolumeOff,
} from "@tabler/icons-react"
import { useCallback, useSyncExternalStore } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { formatBeatmapDuration } from "@/lib/osu-beatmap"
import { playbackOf, seekPlayback, serverPlayback, subscribePlayback, togglePlayback } from "./playback"
import { useAudioVolume } from "./use-audio-volume"
import "./audio-player.css"

const single = (value: number | readonly number[]) => (typeof value === "number" ? value : (value[0] ?? 0))

/**
 * Song player of the site: play or pause, move through the song, and a volume that is shared by
 * every player and remembered. Only one plays at a time, and nothing loads until it does.
 */
function PlaybackIcon({ loading, active }: { loading: boolean; active: boolean }) {
  if (loading) return <IconLoader2 className="icon audio-player__loading" />
  if (active) return <IconPlayerPauseFilled className="icon" />
  return <IconPlayerPlayFilled className="icon" />
}

function VolumeLevelIcon({ level }: { level: number }) {
  if (level === 0) return <IconVolumeOff className="icon" />
  if (level < 0.5) return <IconVolume2 className="icon" />
  return <IconVolume className="icon" />
}

export function AudioPlayer({
  url,
  lng,
  compact = false,
  className,
}: {
  url?: string | null
  /** Locale override for routes outside a tournament. */
  lng?: string
  /** Just the play button until the song starts. */
  compact?: boolean
  className?: string
}) {
  const { t } = useSiteI18n(lng)
  const source = url ?? ""
  const subscribe = useCallback((listener: () => void) => subscribePlayback(source, listener), [source])
  const { status, time, duration } = useSyncExternalStore(
    subscribe,
    () => playbackOf(source),
    serverPlayback,
  )
  const { volume, muted, setVolume, toggleMute } = useAudioVolume()
  const active = status === "playing" || status === "loading"
  const audible = muted ? 0 : volume
  const unavailable = !source || status === "failed"
  const toggleLabel = active ? t("dashboard:audioPlayer.pause") : t("dashboard:audioPlayer.play")
  const playLabel = source ? toggleLabel : t("dashboard:audioPlayer.unavailable")

  return (
    <div
      className={cn("audio-player", compact && status === "idle" && "audio-player--collapsed", className)}
      role="group"
      aria-label={t("dashboard:audioPlayer.preview")}
    >
      <IconButton
        type="button"
        variant={active ? "default" : "secondary"}
        className="audio-player__play"
        disabled={!source}
        aria-label={playLabel}
        title={playLabel}
        onClick={() => {
          togglePlayback(source)
        }}
      >
        <PlaybackIcon loading={status === "loading"} active={active} />
      </IconButton>
      {compact && status === "idle" ? null : (
        <>
          {unavailable ? (
            <span className="audio-player__message">{t("dashboard:audioPlayer.unavailable")}</span>
          ) : (
            <>
              <Slider
                className="audio-player__seek"
                value={[Math.min(time, duration)]}
                max={duration || 1}
                step={0.1}
                disabled={!duration}
                thumbLabel={t("dashboard:audioPlayer.seek")}
                thumbValueText={formatBeatmapDuration(time)}
                onValueChange={(next) => seekPlayback(source, single(next))}
              />
              <span className="audio-player__time">
                {formatBeatmapDuration(time)}
                {duration ? ` / ${formatBeatmapDuration(duration)}` : ""}
              </span>
            </>
          )}
          <span className="audio-player__volume">
            <IconButton
              type="button"
              variant="ghost"
              aria-label={audible === 0 ? t("dashboard:audioPlayer.unmute") : t("dashboard:audioPlayer.mute")}
              title={audible === 0 ? t("dashboard:audioPlayer.unmute") : t("dashboard:audioPlayer.mute")}
              onClick={toggleMute}
            >
              <VolumeLevelIcon level={audible} />
            </IconButton>
            <Slider
              className="audio-player__volume-slider"
              value={[Math.round(audible * 100)]}
              step={5}
              thumbLabel={t("dashboard:audioPlayer.volume")}
              thumbValueText={`${Math.round(audible * 100)}%`}
              onValueChange={(next) => setVolume(single(next) / 100)}
            />
          </span>
        </>
      )}
    </div>
  )
}
