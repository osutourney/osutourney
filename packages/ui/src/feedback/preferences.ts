/** How the interface answers: motion and sounds. Kept in this browser and set on `<html>`. */
export type FeedbackPreferences = {
  motion: "system" | "minimal"
  sound: "on" | "off"
  volume: "low" | "medium" | "high"
}

export const DEFAULT_FEEDBACK: FeedbackPreferences = { motion: "system", sound: "on", volume: "medium" }

export const FEEDBACK_STORAGE_KEY = "osutourney.feedback"

const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback

export function parseFeedbackPreferences(raw: string | null): FeedbackPreferences {
  if (!raw) return DEFAULT_FEEDBACK
  let stored: Record<string, unknown>
  try {
    stored = (JSON.parse(raw) ?? {}) as Record<string, unknown>
  } catch {
    return DEFAULT_FEEDBACK
  }
  return {
    motion: oneOf(stored.motion, ["system", "minimal"], DEFAULT_FEEDBACK.motion),
    sound: oneOf(stored.sound, ["on", "off"], DEFAULT_FEEDBACK.sound),
    volume: oneOf(stored.volume, ["low", "medium", "high"], DEFAULT_FEEDBACK.volume),
  }
}

export function applyFeedbackPreferences(prefs: FeedbackPreferences) {
  const root = document.documentElement
  root.dataset.motion = prefs.motion
  root.dataset.sound = prefs.sound
  root.dataset.volume = prefs.volume
}

export function readFeedbackPreferences(): FeedbackPreferences {
  try {
    return parseFeedbackPreferences(localStorage.getItem(FEEDBACK_STORAGE_KEY))
  } catch {
    // Private mode or blocked storage: the defaults.
    return DEFAULT_FEEDBACK
  }
}

export function saveFeedbackPreferences(prefs: FeedbackPreferences) {
  applyFeedbackPreferences(prefs)
  try {
    localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // Not remembered, but it applies to this visit.
  }
}
