"use client"

import { useMemo, useState } from "react"
import { IconChevronDown, IconSearch, IconX } from "@tabler/icons-react"
import {
  Button,
  Checkbox,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Input,
  Text,
} from "@osutourney/ui"
import { CountryFlag } from "@/components/country-flag"
import {
  COUNTRY_BY_CODE,
  OVERLAY_REGION_IDS,
  TOURNAMENT_REGIONS,
  normalizeCountryCodes,
  regionSelectionState,
  type TournamentRegionId,
} from "@/lib/countries-by-region"
import "./country-region-picker.css"

const REGION_LABELS: Record<TournamentRegionId, string> = {
  africa: "Africa",
  asia: "Asia",
  europe: "Europe",
  northAmerica: "North America",
  oceania: "Oceania",
  southAmerica: "South America",
  latinAmerica: "Latin America",
  centralAmerica: "Central America",
  caribbean: "Caribbean",
  middleEast: "Middle East",
  southeastAsia: "Southeast Asia",
  cis: "CIS",
  nordic: "Nordic",
}

type CountryRegionPickerProps = {
  id?: string
  value?: string[] | null
  onChange: (codes: string[]) => void
  disabled?: boolean
  className?: string
}

export function CountryRegionPicker({
  id,
  value,
  onChange,
  disabled,
  className,
}: CountryRegionPickerProps) {
  const [query, setQuery] = useState("")
  const [openRegions, setOpenRegions] = useState<Partial<Record<TournamentRegionId, boolean>>>({})

  const selected = useMemo(
    () => new Set(normalizeCountryCodes(value ?? [])),
    [value],
  )

  const filteredRegions = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return TOURNAMENT_REGIONS
    return TOURNAMENT_REGIONS.map((region) => ({
      ...region,
      countries: region.countries.filter(
        (c) =>
          c.code.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          REGION_LABELS[region.id].toLowerCase().includes(q),
      ),
    })).filter((region) => region.countries.length > 0)
  }, [query])

  function setSelected(next: Set<string>) {
    onChange(normalizeCountryCodes([...next]))
  }

  function toggleCountry(code: string, checked: boolean) {
    const next = new Set(selected)
    const normalized = code.trim().toUpperCase()
    if (!normalized) return
    if (checked) next.add(normalized)
    else next.delete(normalized)
    setSelected(next)
  }

  function toggleRegion(regionId: TournamentRegionId, checked: boolean) {
    const region = TOURNAMENT_REGIONS.find((r) => r.id === regionId)
    if (!region) return
    const next = new Set(selected)
    for (const country of region.countries) {
      if (checked) next.add(country.code)
      else next.delete(country.code)
    }
    setSelected(next)
  }

  const selectedList = useMemo(
    () =>
      [...selected]
        .map((code) => COUNTRY_BY_CODE.get(code) ?? { code, name: code })
        .sort((a, b) => a.name.localeCompare(b.name)),
    [selected],
  )

  return (
    <div className={["country-region-picker__box", className].filter(Boolean).join(" ")}>
      <section className="country-region-picker__section">
        <div className="country-region-picker__box-2 country-region-picker__row">
          <div>
            <Text style={{ fontWeight: 600 }} className="country-region-picker__heading">
              Selected
            </Text>
            <Text muted>{selectedList.length} countries</Text>
          </div>
          {selectedList.length ? (
            <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => onChange([])}>
              Clear
            </Button>
          ) : null}
        </div>

        {selectedList.length ? (
          <ul className="country-region-picker__list country-region-picker__chips">
            {selectedList.map((country) => (
              <li key={country.code}>
                <button
                  type="button"
                  disabled={disabled}
                  className="country-region-picker__button country-region-picker__row"
                  aria-label={`Remove ${country.name}`}
                  onClick={() => toggleCountry(country.code, false)}
                >
                  <CountryFlag code={country.code} name={country.name} size={20} />
                  <span>{country.name}</span>
                  <span className="country-region-picker__text">{country.code}</span>
                  <IconX className="icon icon--sm" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <Text muted>No countries selected — all countries allowed unless you restrict.</Text>
        )}
      </section>

      <section className="country-region-picker__section-2">
        <Text style={{ fontWeight: 600 }} className="country-region-picker__heading-2">
          Available
        </Text>
        <div className="country-region-picker__box-4">
          <IconSearch className="icon icon--sm country-region-picker__icon-2" />
          <Input
            id={id}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={disabled}
            placeholder="Search countries or regions"
            className="country-region-picker__input"
          />
        </div>

        <div className="country-region-picker__box-5">
          {filteredRegions.map((region, index) => {
            const state = regionSelectionState(region, selected)
            const isOpen = openRegions[region.id] ?? Boolean(query.trim())
            const showOverlayHeading =
              OVERLAY_REGION_IDS.has(region.id) &&
              (index === 0 || !OVERLAY_REGION_IDS.has(filteredRegions[index - 1]!.id))
            return (
              <div key={region.id}>
                {showOverlayHeading ? (
                  <Text muted className="country-region-picker__text-3">
                    Other groupings
                  </Text>
                ) : null}
                <Collapsible
                  open={isOpen}
                  onOpenChange={(next) =>
                    setOpenRegions((prev) => ({ ...prev, [region.id]: next }))
                  }
                >
                  <div className="country-region-picker__box-6 country-region-picker__row">
                    <Checkbox
                      checked={state === "all"}
                      indeterminate={state === "partial"}
                      disabled={disabled}
                      onCheckedChange={(checked) => toggleRegion(region.id, checked === true)}
                      aria-label={`Select ${REGION_LABELS[region.id]}`}
                    />
                    <CollapsibleTrigger className="country-region-picker__collapsible-trigger country-region-picker__row">
                      <span className="u-truncate">{REGION_LABELS[region.id]}</span>
                      <span className="country-region-picker__text-4 country-region-picker__row">
                        {state === "all" ? "All" : state === "partial" ? "Partial" : null}
                        <IconChevronDown
                          className={[
                            "icon icon--sm country-region-picker__icon-3",
                            isOpen ? "country-region-picker__icon-4" : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        />
                      </span>
                    </CollapsibleTrigger>
                  </div>
                  <CollapsibleContent className="country-region-picker__collapsible-content">
                    {region.countries.map((country) => (
                      <label
                        key={country.code}
                        className="country-region-picker__label country-region-picker__row"
                      >
                        <Checkbox
                          checked={selected.has(country.code)}
                          disabled={disabled}
                          onCheckedChange={(checked) =>
                            toggleCountry(country.code, checked === true)
                          }
                        />
                        <CountryFlag code={country.code} name={country.name} size={16} />
                        <span className="u-truncate country-region-picker__text-5">{country.name}</span>
                        <span className="country-region-picker__text">{country.code}</span>
                      </label>
                    ))}
                  </CollapsibleContent>
                </Collapsible>
              </div>
            )
          })}
          {!filteredRegions.length ? <Text muted>No results</Text> : null}
        </div>
      </section>
    </div>
  )
}
