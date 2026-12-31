import { t, type Locale } from "@osutourney/i18n"
import { statusLabelKey, statusToneFor, type StatusKind } from "@osutourney/rules/status-tone"

/** A status in the app language; unknown ones as they are. */
export function statusText(locale: Locale, kind: StatusKind, status: string): string {
  const key = statusLabelKey(kind, status) ?? statusLabelKey("generic", status)
  return key ? t(locale, key) : status
}

/** Badge class that colours a status. */
export function statusClass(kind: StatusKind, status: string): string {
  return `status-chip__${statusToneFor(kind, status)}`
}
