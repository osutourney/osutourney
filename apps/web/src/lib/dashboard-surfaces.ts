import type { StaffAccess, StaffCapabilityName } from '@osutourney/contracts/staff-access';
import type { EditionModuleKey } from "@/lib/edition-config"
import { canAny } from "@/lib/staff-access"

export type EditionSurfaceKey =
  | "matches"
  | "bracket"
  | "groups"
  | "stats"
  | "rounds"
  | "divisions"
  | "teams"
  | "players"
  | "mappools"
  | "events"
  | "screenings"
  | "eligibility"
  | "scheduling"
  | "staff"
  | "discord"
  | "audit"
  | "portal"
  | "settings"

export type EditionSurface = {
  /** Key in the `dashboard` namespace when it is not `nav.<key>`. */
  labelKey?: string
  key: EditionSurfaceKey
  /** URL segment below the edition (`.../editions/:id/<segment>`). */
  segment: string
  /** Visible when the user has any of these (manageAll always passes). */
  anyOf: readonly StaffCapabilityName[]
  /** Hidden while the edition module is switched off. */
  module?: EditionModuleKey
}

const COMPETITION: readonly StaffCapabilityName[] = [
  "modifyScores",
  "modifyLobbies",
  "modifyBracketNodes",
  "joinLobbyAsReferee",
  "joinLobbyAsStreamer",
  "joinLobbyAsCaster",
]
const ROSTER: readonly StaffCapabilityName[] = ["manageScopedRoster", "manageScreenings"]
const MAPPOOLS: readonly StaffCapabilityName[] = [
  "viewHiddenMappools",
  "uploadReplays",
  "modifyMappools",
  "modifyOwnMappedBeatmaps",
]
const HOST_ONLY: readonly StaffCapabilityName[] = ["manageAll"]

/**
 * Edition sidebar, in display order. Each role only sees the surfaces it uses.
 */
export const EDITION_SURFACES: readonly EditionSurface[] = [
  { key: "matches", segment: "matches", anyOf: COMPETITION },
  { key: "bracket", segment: "bracket", anyOf: COMPETITION },
  { key: "groups", segment: "groups", anyOf: COMPETITION },
  { key: "stats", segment: "stats", anyOf: [...COMPETITION, ...MAPPOOLS], module: "stats" },
  { key: "rounds", segment: "rounds", anyOf: COMPETITION },
  { key: "divisions", segment: "divisions", anyOf: ROSTER },
  { key: "teams", segment: "teams", anyOf: ROSTER },
  { key: "players", segment: "players", anyOf: ROSTER },
  { key: "mappools", segment: "mappools", anyOf: MAPPOOLS },
  { key: "events", segment: "events", anyOf: ["modifyLobbies"] },
  { key: "screenings", segment: "screenings", anyOf: ["manageScreenings"], module: "screenings" },
  { key: "eligibility", segment: "eligibility", anyOf: ROSTER, module: "screenings" },
  { key: "scheduling", segment: "scheduling", anyOf: ["modifyLobbies"], module: "schedule" },
  { key: "staff", segment: "staff", anyOf: HOST_ONLY },
  { key: "discord", segment: "discord", anyOf: HOST_ONLY },
  { key: "audit", segment: "audit", anyOf: HOST_ONLY },
  { key: "portal", segment: "pages", anyOf: ["customizePortal"] },
  { key: "settings", segment: "settings", anyOf: ["customizePortal"] },
]

type Modules = Partial<Record<EditionModuleKey, boolean>>

export function isSurfaceAllowed(
  surface: EditionSurface,
  access: StaffAccess | null | undefined,
  modules: Modules,
): boolean {
  if (surface.module && modules[surface.module] === false) return false
  return canAny(access, surface.anyOf)
}

export function visibleEditionSurfaces(
  access: StaffAccess | null | undefined,
  modules: Modules,
): EditionSurface[] {
  return EDITION_SURFACES
    .filter((surface) => isSurfaceAllowed(surface, access, modules))
    // With one division its page is the competition itself: format, state and winner.
    .map((surface) => surface.key === "divisions" && modules.multiDivision === false
      ? { ...surface, labelKey: "nav.competition" }
      : surface)
}

/** Surface that owns a pathname below the edition, or undefined for hub and unknown paths. */
export function surfaceForSegment(segment: string | undefined): EditionSurface | undefined {
  if (!segment) return undefined
  return EDITION_SURFACES.find((surface) => surface.segment === segment)
}
