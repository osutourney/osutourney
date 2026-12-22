/**
 * ISO 3166-1 alpha-2 countries grouped by tournament regions.
 * Continents are the primary partitions; additional groups (LatAm, MENA, etc.)
 * may overlap — selection always stores unique codes (Set / normalizeCountryCodes).
 */

export type TournamentRegionId =
  | "africa"
  | "asia"
  | "europe"
  | "northAmerica"
  | "oceania"
  | "southAmerica"
  | "latinAmerica"
  | "centralAmerica"
  | "caribbean"
  | "middleEast"
  | "southeastAsia"
  | "cis"
  | "nordic"

export type CountryOption = {
  code: string
  name: string
}

export type RegionGroup = {
  id: TournamentRegionId
  countries: CountryOption[]
}

const AFRICA: CountryOption[] = [
  { code: "DZ", name: "Algeria" },
  { code: "AO", name: "Angola" },
  { code: "BJ", name: "Benin" },
  { code: "BW", name: "Botswana" },
  { code: "BF", name: "Burkina Faso" },
  { code: "BI", name: "Burundi" },
  { code: "CM", name: "Cameroon" },
  { code: "CV", name: "Cape Verde" },
  { code: "CF", name: "Central African Republic" },
  { code: "TD", name: "Chad" },
  { code: "KM", name: "Comoros" },
  { code: "CG", name: "Congo" },
  { code: "CD", name: "Congo (DRC)" },
  { code: "CI", name: "Côte d'Ivoire" },
  { code: "DJ", name: "Djibouti" },
  { code: "EG", name: "Egypt" },
  { code: "GQ", name: "Equatorial Guinea" },
  { code: "ER", name: "Eritrea" },
  { code: "SZ", name: "Eswatini" },
  { code: "ET", name: "Ethiopia" },
  { code: "GA", name: "Gabon" },
  { code: "GM", name: "Gambia" },
  { code: "GH", name: "Ghana" },
  { code: "GN", name: "Guinea" },
  { code: "GW", name: "Guinea-Bissau" },
  { code: "KE", name: "Kenya" },
  { code: "LS", name: "Lesotho" },
  { code: "LR", name: "Liberia" },
  { code: "LY", name: "Libya" },
  { code: "MG", name: "Madagascar" },
  { code: "MW", name: "Malawi" },
  { code: "ML", name: "Mali" },
  { code: "MR", name: "Mauritania" },
  { code: "MU", name: "Mauritius" },
  { code: "MA", name: "Morocco" },
  { code: "MZ", name: "Mozambique" },
  { code: "NA", name: "Namibia" },
  { code: "NE", name: "Niger" },
  { code: "NG", name: "Nigeria" },
  { code: "RW", name: "Rwanda" },
  { code: "ST", name: "São Tomé and Príncipe" },
  { code: "SN", name: "Senegal" },
  { code: "SC", name: "Seychelles" },
  { code: "SL", name: "Sierra Leone" },
  { code: "SO", name: "Somalia" },
  { code: "ZA", name: "South Africa" },
  { code: "SS", name: "South Sudan" },
  { code: "SD", name: "Sudan" },
  { code: "TZ", name: "Tanzania" },
  { code: "TG", name: "Togo" },
  { code: "TN", name: "Tunisia" },
  { code: "UG", name: "Uganda" },
  { code: "ZM", name: "Zambia" },
  { code: "ZW", name: "Zimbabwe" },
]

const ASIA: CountryOption[] = [
  { code: "AF", name: "Afghanistan" },
  { code: "AM", name: "Armenia" },
  { code: "AZ", name: "Azerbaijan" },
  { code: "BH", name: "Bahrain" },
  { code: "BD", name: "Bangladesh" },
  { code: "BT", name: "Bhutan" },
  { code: "BN", name: "Brunei" },
  { code: "KH", name: "Cambodia" },
  { code: "CN", name: "China" },
  { code: "GE", name: "Georgia" },
  { code: "HK", name: "Hong Kong" },
  { code: "IN", name: "India" },
  { code: "ID", name: "Indonesia" },
  { code: "IR", name: "Iran" },
  { code: "IQ", name: "Iraq" },
  { code: "IL", name: "Israel" },
  { code: "JP", name: "Japan" },
  { code: "JO", name: "Jordan" },
  { code: "KZ", name: "Kazakhstan" },
  { code: "KW", name: "Kuwait" },
  { code: "KG", name: "Kyrgyzstan" },
  { code: "LA", name: "Laos" },
  { code: "LB", name: "Lebanon" },
  { code: "MO", name: "Macau" },
  { code: "MY", name: "Malaysia" },
  { code: "MV", name: "Maldives" },
  { code: "MN", name: "Mongolia" },
  { code: "MM", name: "Myanmar" },
  { code: "NP", name: "Nepal" },
  { code: "KP", name: "North Korea" },
  { code: "OM", name: "Oman" },
  { code: "PK", name: "Pakistan" },
  { code: "PS", name: "Palestine" },
  { code: "PH", name: "Philippines" },
  { code: "QA", name: "Qatar" },
  { code: "SA", name: "Saudi Arabia" },
  { code: "SG", name: "Singapore" },
  { code: "KR", name: "South Korea" },
  { code: "LK", name: "Sri Lanka" },
  { code: "SY", name: "Syria" },
  { code: "TW", name: "Taiwan" },
  { code: "TJ", name: "Tajikistan" },
  { code: "TH", name: "Thailand" },
  { code: "TL", name: "Timor-Leste" },
  { code: "TR", name: "Turkey" },
  { code: "TM", name: "Turkmenistan" },
  { code: "AE", name: "United Arab Emirates" },
  { code: "UZ", name: "Uzbekistan" },
  { code: "VN", name: "Vietnam" },
  { code: "YE", name: "Yemen" },
]

const EUROPE: CountryOption[] = [
  { code: "AL", name: "Albania" },
  { code: "AD", name: "Andorra" },
  { code: "AT", name: "Austria" },
  { code: "BY", name: "Belarus" },
  { code: "BE", name: "Belgium" },
  { code: "BA", name: "Bosnia and Herzegovina" },
  { code: "BG", name: "Bulgaria" },
  { code: "HR", name: "Croatia" },
  { code: "CY", name: "Cyprus" },
  { code: "CZ", name: "Czechia" },
  { code: "DK", name: "Denmark" },
  { code: "EE", name: "Estonia" },
  { code: "FI", name: "Finland" },
  { code: "FR", name: "France" },
  { code: "DE", name: "Germany" },
  { code: "GR", name: "Greece" },
  { code: "HU", name: "Hungary" },
  { code: "IS", name: "Iceland" },
  { code: "IE", name: "Ireland" },
  { code: "IT", name: "Italy" },
  { code: "XK", name: "Kosovo" },
  { code: "LV", name: "Latvia" },
  { code: "LI", name: "Liechtenstein" },
  { code: "LT", name: "Lithuania" },
  { code: "LU", name: "Luxembourg" },
  { code: "MT", name: "Malta" },
  { code: "MD", name: "Moldova" },
  { code: "MC", name: "Monaco" },
  { code: "ME", name: "Montenegro" },
  { code: "NL", name: "Netherlands" },
  { code: "MK", name: "North Macedonia" },
  { code: "NO", name: "Norway" },
  { code: "PL", name: "Poland" },
  { code: "PT", name: "Portugal" },
  { code: "RO", name: "Romania" },
  { code: "RU", name: "Russia" },
  { code: "SM", name: "San Marino" },
  { code: "RS", name: "Serbia" },
  { code: "SK", name: "Slovakia" },
  { code: "SI", name: "Slovenia" },
  { code: "ES", name: "Spain" },
  { code: "SE", name: "Sweden" },
  { code: "CH", name: "Switzerland" },
  { code: "UA", name: "Ukraine" },
  { code: "GB", name: "United Kingdom" },
  { code: "VA", name: "Vatican City" },
]

const NORTH_AMERICA: CountryOption[] = [
  { code: "AG", name: "Antigua and Barbuda" },
  { code: "BS", name: "Bahamas" },
  { code: "BB", name: "Barbados" },
  { code: "BZ", name: "Belize" },
  { code: "CA", name: "Canada" },
  { code: "CR", name: "Costa Rica" },
  { code: "CU", name: "Cuba" },
  { code: "DM", name: "Dominica" },
  { code: "DO", name: "Dominican Republic" },
  { code: "SV", name: "El Salvador" },
  { code: "GD", name: "Grenada" },
  { code: "GT", name: "Guatemala" },
  { code: "HT", name: "Haiti" },
  { code: "HN", name: "Honduras" },
  { code: "JM", name: "Jamaica" },
  { code: "MX", name: "Mexico" },
  { code: "NI", name: "Nicaragua" },
  { code: "PA", name: "Panama" },
  { code: "KN", name: "Saint Kitts and Nevis" },
  { code: "LC", name: "Saint Lucia" },
  { code: "VC", name: "Saint Vincent and the Grenadines" },
  { code: "TT", name: "Trinidad and Tobago" },
  { code: "US", name: "United States" },
]

const OCEANIA: CountryOption[] = [
  { code: "AU", name: "Australia" },
  { code: "FJ", name: "Fiji" },
  { code: "KI", name: "Kiribati" },
  { code: "MH", name: "Marshall Islands" },
  { code: "FM", name: "Micronesia" },
  { code: "NR", name: "Nauru" },
  { code: "NZ", name: "New Zealand" },
  { code: "PW", name: "Palau" },
  { code: "PG", name: "Papua New Guinea" },
  { code: "WS", name: "Samoa" },
  { code: "SB", name: "Solomon Islands" },
  { code: "TO", name: "Tonga" },
  { code: "TV", name: "Tuvalu" },
  { code: "VU", name: "Vanuatu" },
]

const SOUTH_AMERICA: CountryOption[] = [
  { code: "AR", name: "Argentina" },
  { code: "BO", name: "Bolivia" },
  { code: "BR", name: "Brazil" },
  { code: "CL", name: "Chile" },
  { code: "CO", name: "Colombia" },
  { code: "EC", name: "Ecuador" },
  { code: "GY", name: "Guyana" },
  { code: "PY", name: "Paraguay" },
  { code: "PE", name: "Peru" },
  { code: "SR", name: "Suriname" },
  { code: "UY", name: "Uruguay" },
  { code: "VE", name: "Venezuela" },
]

/** Unique catalog from continental partitions (no duplicates). */
export const COUNTRY_BY_CODE = new Map(
  [
    ...AFRICA,
    ...ASIA,
    ...EUROPE,
    ...NORTH_AMERICA,
    ...OCEANIA,
    ...SOUTH_AMERICA,
  ].map((c) => [c.code, c] as const),
)

/** Resolve codes to country options; dedupe within the group. */
function byCodes(...codes: string[]): CountryOption[] {
  const seen = new Set<string>()
  const out: CountryOption[] = []
  for (const raw of codes) {
    const code = raw.toUpperCase()
    if (seen.has(code)) continue
    const country = COUNTRY_BY_CODE.get(code)
    if (!country) continue
    seen.add(code)
    out.push(country)
  }
  return out
}

const CONTINENT_REGIONS: RegionGroup[] = [
  { id: "africa", countries: AFRICA },
  { id: "asia", countries: ASIA },
  { id: "europe", countries: EUROPE },
  { id: "northAmerica", countries: NORTH_AMERICA },
  { id: "oceania", countries: OCEANIA },
  { id: "southAmerica", countries: SOUTH_AMERICA },
]

/** Overlapping convenience groups used in tournaments (may share countries). */
const OVERLAY_REGIONS: RegionGroup[] = [
  {
    id: "latinAmerica",
    countries: byCodes(
      "MX",
      "GT",
      "BZ",
      "SV",
      "HN",
      "NI",
      "CR",
      "PA",
      "CU",
      "DO",
      "HT",
      "AR",
      "BO",
      "BR",
      "CL",
      "CO",
      "EC",
      "GY",
      "PY",
      "PE",
      "SR",
      "UY",
      "VE",
    ),
  },
  {
    id: "centralAmerica",
    countries: byCodes("BZ", "CR", "SV", "GT", "HN", "NI", "PA"),
  },
  {
    id: "caribbean",
    countries: byCodes(
      "AG",
      "BS",
      "BB",
      "CU",
      "DM",
      "DO",
      "GD",
      "HT",
      "JM",
      "KN",
      "LC",
      "VC",
      "TT",
    ),
  },
  {
    id: "middleEast",
    countries: byCodes(
      "BH",
      "CY",
      "EG",
      "IR",
      "IQ",
      "IL",
      "JO",
      "KW",
      "LB",
      "OM",
      "PS",
      "QA",
      "SA",
      "SY",
      "TR",
      "AE",
      "YE",
    ),
  },
  {
    id: "southeastAsia",
    countries: byCodes(
      "BN",
      "KH",
      "ID",
      "LA",
      "MY",
      "MM",
      "PH",
      "SG",
      "TH",
      "TL",
      "VN",
    ),
  },
  {
    id: "cis",
    countries: byCodes(
      "AM",
      "AZ",
      "BY",
      "GE",
      "KZ",
      "KG",
      "MD",
      "RU",
      "TJ",
      "TM",
      "UA",
      "UZ",
    ),
  },
  {
    id: "nordic",
    countries: byCodes("DK", "FI", "IS", "NO", "SE"),
  },
]

export const TOURNAMENT_REGIONS: RegionGroup[] = [
  ...CONTINENT_REGIONS,
  ...OVERLAY_REGIONS,
]

/** Unique ISO countries (continents only — overlays would duplicate). */
export const ALL_COUNTRIES: CountryOption[] = (() => {
  const map = new Map<string, CountryOption>()
  for (const region of CONTINENT_REGIONS) {
    for (const country of region.countries) {
      if (!map.has(country.code)) map.set(country.code, country)
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
})()

export function countryByCode(code?: string | null): CountryOption | undefined {
  if (!code) return undefined
  const key = code.trim().toUpperCase()
  return ALL_COUNTRIES.find((country) => country.code === key)
}

export function flagImageUrl(code: string, width = 160): string {
  return `https://flagcdn.com/w${width}/${code.trim().toLowerCase()}.png`
}

export const OVERLAY_REGION_IDS = new Set<TournamentRegionId>(
  OVERLAY_REGIONS.map((r) => r.id),
)

export function normalizeCountryCodes(codes: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of codes) {
    const code = raw.trim().toUpperCase()
    if (!code || seen.has(code)) continue
    seen.add(code)
    out.push(code)
  }
  return out
}

export function regionSelectionState(
  region: RegionGroup,
  selected: ReadonlySet<string>,
): "none" | "partial" | "all" {
  if (region.countries.length === 0) return "none"
  let count = 0
  for (const country of region.countries) {
    if (selected.has(country.code)) count += 1
  }
  if (count === 0) return "none"
  if (count === region.countries.length) return "all"
  return "partial"
}

/** Country names in the site language; the English catalog name when the runtime has none. */
export function countryNamer(lng: string): (code: string, fallback: string) => string {
  const names = new Intl.DisplayNames([lng], { type: "region", fallback: "none" })
  return (code, fallback) => {
    try {
      return names.of(code) ?? fallback
    } catch {
      // Codes that are not ISO regions (osu! has some, such as XX).
      return fallback
    }
  }
}
