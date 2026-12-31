"use client"

import { CountryFlag } from "@osutourney/ui"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { countryName } from "@/lib/countries"
import "./country-flag-list.css"

const SHOWN = 8

/** Countries as flags (name on hover); the ones that do not fit become "+N". */
export function CountryFlagList({ codes }: { codes: string[] }) {
  const { lng } = useSiteI18n()
  const rest = codes.slice(SHOWN)
  return (
    <span className="country-flag-list">
      {codes.slice(0, SHOWN).map((code) => (
        <CountryFlag key={code} code={code} name={countryName(code, lng)} size={16} />
      ))}
      {rest.length > 0 ? (
        <span title={rest.map((code) => countryName(code, lng)).join(", ")}>+{rest.length}</span>
      ) : null}
    </span>
  )
}
