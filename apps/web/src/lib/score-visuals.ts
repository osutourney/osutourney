/** Shared score/comfort visuals for team sheets and score cards. */

export type WinCondition = "score" | "score_v2" | "accuracy" | "combo"

export type ScoreColorStop = { value: number; color: string }
export type ScoreColorStopsByMetric = Partial<Record<WinCondition, ScoreColorStop[]>>

export const WIN_CONDITIONS: WinCondition[] = ["score_v2", "accuracy", "combo"]

export const DEFAULT_SCORE_COLOR_STOPS: Record<WinCondition, ScoreColorStop[]> = {
  score: [
    { value: 0, color: "#ef4444" },
    { value: 200000, color: "#f97316" },
    { value: 400000, color: "#eab308" },
    { value: 620000, color: "#22c55e" },
    { value: 840000, color: "#3b82f6" },
  ],
  score_v2: [
    { value: 0, color: "#ef4444" },
    { value: 200000, color: "#f97316" },
    { value: 400000, color: "#eab308" },
    { value: 620000, color: "#22c55e" },
    { value: 840000, color: "#3b82f6" },
  ],
  accuracy: [
    { value: 0.85, color: "#ef4444" },
    { value: 0.89, color: "#f97316" },
    { value: 0.92, color: "#eab308" },
    { value: 0.95, color: "#22c55e" },
    { value: 0.98, color: "#3b82f6" },
  ],
  combo: [
    { value: 0, color: "#ef4444" },
    { value: 500, color: "#f97316" },
    { value: 1000, color: "#eab308" },
    { value: 1500, color: "#22c55e" },
    { value: 2000, color: "#3b82f6" },
  ],
}

export function resolveScoreColorStops(
  winCondition: WinCondition | null | undefined,
  custom?: ScoreColorStopsByMetric | null,
): ScoreColorStop[] {
  const key = winCondition ?? "score_v2"
  const stops = custom?.[key]
  if (stops && stops.length >= 2) return [...stops].sort((a, b) => a.value - b.value)
  return DEFAULT_SCORE_COLOR_STOPS[key] ?? DEFAULT_SCORE_COLOR_STOPS.score_v2
}

export function resolveScoreStopColor(
  value: number | null | undefined,
  stops: ScoreColorStop[],
): string | null {
  if (value == null || !Number.isFinite(value) || stops.length === 0) return null
  let color = stops[0]!.color
  for (const stop of [...stops].sort((a, b) => a.value - b.value)) {
    if (value >= stop.value) color = stop.color
    else break
  }
  return color
}

export function comfortColor(value: number): string {
  const t = Math.max(0, Math.min(1, (value - 1) / 9))
  return `hsl(${Math.round(t * 120)} 72% 42%)`
}

export function comfortChipStyle(value: number) {
  const color = comfortColor(value)
  return {
    color,
    borderColor: `${color}88`,
    backgroundColor: `${color}33`,
  }
}

/** Accuracy is stored as a 0..1 fraction, but entered as a percentage. */
export function normalizeAccuracyInput(raw: string): number | null {
  const trimmed = raw.trim().replace("%", "")
  if (!trimmed) return null
  const parsed = Number(trimmed) / 100
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : null
}

export function isScoreBasedWinCondition(winCondition: WinCondition | null | undefined): boolean {
  return winCondition === "score" || winCondition === "score_v2" || winCondition == null
}

/** Normalized 0..1 metric used when ranking plays across win conditions. */
export function scoreMetricValue(
  winCondition: WinCondition | null | undefined,
  score: { score?: number | null; accuracy?: number | null; combo?: number | null },
): number {
  if (winCondition === "accuracy") return score.accuracy ?? 0
  if (winCondition === "combo") return score.combo ?? 0
  return score.score ?? 0
}

export function comparePlaysByWinCondition(
  winCondition: WinCondition | null | undefined,
  a: { score?: number | null; accuracy?: number | null; combo?: number | null },
  b: { score?: number | null; accuracy?: number | null; combo?: number | null },
): number {
  return scoreMetricValue(winCondition, b) - scoreMetricValue(winCondition, a)
}

export function normalizeScoreStops(value: unknown): ScoreColorStopsByMetric {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const raw = value as Record<string, unknown>
  const out: ScoreColorStopsByMetric = {}
  for (const key of WIN_CONDITIONS) {
    const list = raw[key]
    if (!Array.isArray(list)) continue
    const stops = list
      .map((row) => {
        if (!row || typeof row !== "object") return null
        const entry = row as Record<string, unknown>
        const stopValue = Number(entry.value)
        const color = String(entry.color ?? "")
        if (!Number.isFinite(stopValue) || !/^#[0-9a-f]{6}$/i.test(color)) return null
        return { value: stopValue, color }
      })
      .filter((row): row is ScoreColorStop => row != null)
    if (stops.length >= 2) out[key] = stops.sort((a, b) => a.value - b.value)
  }
  return out
}

export function gradientCss(stops: ScoreColorStop[]): string {
  if (!stops.length) return "transparent"
  const sorted = [...stops].sort((a, b) => a.value - b.value)
  const min = sorted[0]!.value
  const max = sorted[sorted.length - 1]!.value
  const span = max - min || 1
  return `linear-gradient(90deg, ${sorted
    .map((stop) => `${stop.color} ${Math.round(((stop.value - min) / span) * 100)}%`)
    .join(", ")})`
}
