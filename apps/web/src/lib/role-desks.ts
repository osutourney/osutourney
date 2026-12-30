import type { StaffAccess } from "@osutourney/contracts/staff-access"
import type { EditionSurface, EditionSurfaceKey } from "@/lib/dashboard-surfaces"

export type RoleDeskKey = "host" | "referee" | "mappool" | "playtest" | "screening" | "broadcast" | "design"

type RoleDesk = {
  key: RoleDeskKey
  roles: readonly string[]
  /** `null` shows everything the user may see. */
  surfaces: readonly EditionSurfaceKey[] | null
}

const COMPETITION: readonly EditionSurfaceKey[] = ["matches", "bracket", "groups", "rounds", "stats"]

/** One desk per job, in the order they are offered. Regional hosts have no desk of their own yet. */
const DESKS: readonly RoleDesk[] = [
  { key: "host", roles: ["host", "co_host"], surfaces: null },
  { key: "referee", roles: ["referee"], surfaces: COMPETITION },
  { key: "mappool", roles: ["mappooler", "mapper"], surfaces: ["mappools", "stats"] },
  { key: "playtest", roles: ["playtester", "replayer"], surfaces: ["mappools"] },
  { key: "screening", roles: ["screener"], surfaces: ["screenings", "eligibility", "players", "teams"] },
  { key: "broadcast", roles: ["streamer", "caster"], surfaces: COMPETITION },
  { key: "design", roles: ["designer"], surfaces: ["portal", "settings"] },
]

/** Every desk a host can open, whatever their own roles. */
export const STAFF_DESKS: readonly RoleDeskKey[] = DESKS.filter((desk) => desk.key !== "host").map((desk) => desk.key)

/** Desks of the user's roles. A server admin has the host's, with or without a staff row. */
export function roleDesks(access: StaffAccess | null | undefined): RoleDeskKey[] {
  if (!access) return []
  const roles = new Set(access.roles)
  return DESKS
    .filter((desk) => desk.roles.some((role) => roles.has(role)) || (desk.key === "host" && access.isGuildAdmin))
    .map((desk) => desk.key)
}

/**
 * The surfaces of one desk, out of those the user may see. A desk only narrows: it never shows
 * something the capabilities hide, and without surfaces of its own it leaves them all. They come
 * in the desk's order: the first one is where the desk opens.
 */
export function deskSurfaces(desk: RoleDeskKey | null, visible: EditionSurface[]): EditionSurface[] {
  const keys = DESKS.find((entry) => entry.key === desk)?.surfaces
  if (!keys) return visible
  const narrowed = keys.flatMap((key) => visible.filter((surface) => surface.key === key))
  return narrowed.length ? narrowed : visible
}
