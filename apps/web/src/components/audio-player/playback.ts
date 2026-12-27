import { followAudioVolume } from "./use-audio-volume"

export type Playback = {
  status: "idle" | "loading" | "playing" | "paused" | "failed"
  /** Seconds. */
  time: number
  duration: number
}

const IDLE: Playback = { status: "idle", time: 0, duration: 0 }

/** One audio element for the whole site: starting a song stops the one that was playing. */
let audio: HTMLAudioElement | null = null
let currentUrl = ""
let state: Playback = IDLE
const listeners = new Set<() => void>()
/** Players on screen by url, to stop a song when its last one goes away. */
const mounted = new Map<string, number>()

function update(next: Partial<Playback>) {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

function element(): HTMLAudioElement {
  if (audio) return audio
  const created = new Audio()
  created.preload = "none"
  followAudioVolume(created)
  const sync = () =>
    update({
      time: created.currentTime,
      duration: Number.isFinite(created.duration) ? created.duration : 0,
    })
  created.addEventListener("loadedmetadata", sync)
  created.addEventListener("durationchange", sync)
  created.addEventListener("timeupdate", sync)
  created.addEventListener("seeked", sync)
  created.addEventListener("waiting", () => update({ status: "loading" }))
  created.addEventListener("playing", () => update({ status: "playing" }))
  created.addEventListener("pause", () => {
    // A late event of the song before: this one is already starting.
    if (created.paused && state.status !== "failed") update({ status: "paused" })
  })
  created.addEventListener("ended", () => {
    created.currentTime = 0
    update({ status: "paused", time: 0 })
  })
  created.addEventListener("error", () => {
    if (currentUrl) update({ status: "failed" })
  })
  audio = created
  return created
}

export function togglePlayback(url: string) {
  const player = element()
  if (url === currentUrl && (state.status === "playing" || state.status === "loading")) {
    player.pause()
    return
  }
  if (url !== currentUrl || state.status === "failed") {
    currentUrl = url
    player.src = url
    state = IDLE
  }
  update({ status: "loading" })
  player.play().catch((error: unknown) => {
    // Paused or replaced by another song before it started.
    if (error instanceof DOMException && error.name === "AbortError") return
    if (url === currentUrl) update({ status: "failed" })
  })
}

export function seekPlayback(url: string, time: number) {
  if (!audio || url !== currentUrl) return
  audio.currentTime = time
  update({ time })
}

function stop() {
  currentUrl = ""
  if (audio) {
    audio.pause()
    audio.removeAttribute("src")
    audio.load()
  }
  state = IDLE
  listeners.forEach((listener) => listener())
}

export function subscribePlayback(url: string, listener: () => void) {
  listeners.add(listener)
  mounted.set(url, (mounted.get(url) ?? 0) + 1)
  return () => {
    listeners.delete(listener)
    const left = (mounted.get(url) ?? 1) - 1
    if (left > 0) {
      mounted.set(url, left)
      return
    }
    mounted.delete(url)
    // A list that renders again mounts its players anew: wait before stopping the song.
    window.setTimeout(() => {
      if (url && url === currentUrl && !mounted.has(url)) stop()
    }, 0)
  }
}

/** State of this url's player; the others stay idle, so they do not render on every tick. */
export function playbackOf(url: string): Playback {
  return url && url === currentUrl ? state : IDLE
}

export const serverPlayback = () => IDLE
