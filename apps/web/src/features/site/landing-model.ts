import { LICENSE_PACKS } from "@osutourney/contracts/licensing"

export const TOURNAMENTS_HREF = "/tournaments"

/** Screenshots of the app in `public/marketing/shots`, one per language and theme. */
export type ShotName = "portal" | "teams" | "bracket" | "pool" | "matches"

export const shotSrc = (lng: string, theme: "dark" | "light", name: ShotName) =>
  `/marketing/shots/${lng === "en" ? "en" : "es"}-${theme}-${name}.webp`

export const TOUR: readonly ShotName[] = ["teams", "pool", "bracket", "matches"]

export const PROBLEMS = ["seeds", "screening", "bracket", "pool"] as const

export const ROLES = ["hosts", "referees", "poolers", "players", "streamers"] as const

/** The moving band: what a tournament is made of. `cool` and `warm` take the two accents. */
export const MARQUEE: ReadonlyArray<ReadonlyArray<{ text: string; tone: "plain" | "cool" | "warm" }>> = [
  [
    { text: "Qualifiers", tone: "plain" },
    { text: "NM1", tone: "cool" },
    { text: "Round of 16", tone: "plain" },
    { text: "HD2", tone: "warm" },
    { text: "Screening", tone: "plain" },
    { text: "TB", tone: "cool" },
  ],
  [
    { text: "!mp invite", tone: "warm" },
    { text: "Protect", tone: "plain" },
    { text: "Ban", tone: "cool" },
    { text: "Pick", tone: "plain" },
    { text: "DT1", tone: "warm" },
    { text: "Grand Finals", tone: "plain" },
  ],
]

export const SUPPORT_TEASERS = [
  { key: "free", price: 0, href: "/dashboard", featured: false },
  {
    key: "license",
    price: LICENSE_PACKS[0]!.cents,
    href: "/pricing",
    featured: true,
  },
] as const

export function localeHref(lng: string, path: string) {
  const normalized = path.startsWith("/") ? path : `/${path}`
  return `/${lng}${normalized}`
}
