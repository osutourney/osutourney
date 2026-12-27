"use client"

import { useCallback, useSyncExternalStore } from "react"

const STORAGE_KEY = "osutourney:preview-volume"
const DEFAULT_VOLUME = 0.5

type VolumeState = { volume: number; muted: boolean }

let state: VolumeState = { volume: DEFAULT_VOLUME, muted: false }
let hydrated = false
const listeners = new Set<() => void>()

function hydrate() {
  if (hydrated || typeof window === "undefined") return
  hydrated = true
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Partial<VolumeState>
    const volume = Number(parsed.volume)
    state = {
      volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : DEFAULT_VOLUME,
      muted: parsed.muted === true,
    }
  } catch {
    state = { volume: DEFAULT_VOLUME, muted: false }
  }
}

function emit(next: VolumeState) {
  state = next
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      /* storage unavailable (private mode / quota): keep in-memory value */
    }
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  hydrate()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const getSnapshot = () => {
  hydrate()
  return state
}

const getServerSnapshot = (): VolumeState => ({ volume: DEFAULT_VOLUME, muted: false })

/** Keeps an audio element at the shared volume, now and every time it changes. */
export function followAudioVolume(audio: HTMLAudioElement) {
  const apply = () => {
    audio.volume = state.muted ? 0 : state.volume
  }
  hydrate()
  apply()
  listeners.add(apply)
}

/** Volume of every player of the site, remembered in this browser. */
export function useAudioVolume() {
  const current = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const setVolume = useCallback((volume: number) => {
    const clamped = Math.min(1, Math.max(0, volume))
    emit({ volume: clamped, muted: clamped === 0 })
  }, [])
  const toggleMute = useCallback(() => {
    // Nothing would be heard at 0: turning the sound on goes back to the default volume.
    if (state.volume === 0) emit({ volume: DEFAULT_VOLUME, muted: false })
    else emit({ ...state, muted: !state.muted })
  }, [])
  return { volume: current.volume, muted: current.muted, setVolume, toggleMute }
}
