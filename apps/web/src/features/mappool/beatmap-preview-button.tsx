"use client"

import { Button } from "@osutourney/ui"
import {
  IconPlayerPlay,
  IconPlayerStop,
  IconVolume,
  IconVolumeOff,
} from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { applyAudioVolume, useAudioVolume } from "./use-audio-volume"
import "./beatmap-preview-button.css"

/** Only one preview plays at a time across the whole page. */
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

export type BeatmapPreviewButtonProps = {
  /** Resolved preview mp3 URL (see `beatmapPreviewUrl`). */
  url?: string | null
  size?: "icon-sm" | "sm" | "default"
  variant?: "outline" | "secondary" | "ghost"
  label?: string
  showVolume?: boolean
  lng?: string
  className?: string
}

/**
 * Inline audio preview: play/stop toggle + shared volume slider.
 * Ported from the archived manager `BeatmapPreviewButton` (Audio API, no window.open).
 */
export function BeatmapPreviewButton({
  url,
  size = "sm",
  variant = "ghost",
  label,
  showVolume = false,
  lng,
  className,
}: BeatmapPreviewButtonProps) {
  const { t } = useSiteI18n(lng)
  const { volume, muted, setVolume, toggleMute } = useAudioVolume()
  const [playing, setPlaying] = useState(false)
  const selfStopRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => {
      selfStopRef.current?.()
      selfStopRef.current = null
    }
  }, [])

  useEffect(() => {
    if (sharedAudio) applyAudioVolume(sharedAudio)
  }, [volume, muted])

  const cls = ["beatmap-preview", className].filter(Boolean).join(" ")

  if (!url) {
    return (
      <span className={cls}>
        <Button
          type="button"
          variant={variant}
          size={size}
          disabled
          aria-label={t("dashboard:mappools.previewUnavailable")}
          title={t("dashboard:mappools.previewUnavailable")}
        >
          <IconPlayerPlay className="icon" />
          {label ? <span>{label}</span> : null}
        </Button>
      </span>
    )
  }

  const toggle = () => {
    if (playing) {
      stopSharedPreview()
      setPlaying(false)
      selfStopRef.current = null
      return
    }
    stopSharedPreview()
    const audio = new Audio(url)
    applyAudioVolume(audio)
    sharedAudio = audio
    const stop = () => {
      setPlaying(false)
      if (sharedAudio === audio) {
        audio.pause()
        sharedAudio = null
        sharedStop = null
      }
      selfStopRef.current = null
    }
    selfStopRef.current = stop
    sharedStop = stop
    setPlaying(true)
    void audio.play().catch(stop)
    audio.onended = stop
    audio.onerror = stop
  }

  const toggleLabel = playing
    ? t("dashboard:mappools.stopPreview")
    : t("dashboard:mappools.playPreview")

  return (
    <span className={cls}>
      <Button
        type="button"
        variant={variant}
        size={size}
        onClick={toggle}
        aria-label={toggleLabel}
        title={toggleLabel}
      >
        {playing ? <IconPlayerStop className="icon" /> : <IconPlayerPlay className="icon" />}
        {label ? <span>{label}</span> : null}
      </Button>
      {showVolume ? (
        <span className="beatmap-preview__volume">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={toggleMute}
            aria-label={muted ? t("dashboard:mappools.unmute") : t("dashboard:mappools.mute")}
          >
            {muted || volume === 0 ? (
              <IconVolumeOff className="icon" />
            ) : (
              <IconVolume className="icon" />
            )}
          </Button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            className="beatmap-preview__range"
            aria-label={t("dashboard:mappools.volume")}
          />
        </span>
      ) : null}
    </span>
  )
}
