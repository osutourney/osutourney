/** Accuracy may be stored as a 0–1 fraction or a 0–100 percentage; always render `98.12%`. */
export function formatAccuracy(value: number | null | undefined, fallback = "—"): string {
  if (value == null || !Number.isFinite(value)) return fallback
  const percent = value <= 1 ? value * 100 : value
  return `${percent.toFixed(2)}%`
}
