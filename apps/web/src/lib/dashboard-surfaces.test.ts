import { existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import type { StaffAccess, StaffCapabilityName } from '@osutourney/contracts/staff-access';
import { describe, expect, it } from "vitest"
import { EDITION_SURFACES, surfaceForSegment, visibleEditionSurfaces } from "@/lib/dashboard-surfaces"
import { canAny, isScopedStaff } from "@/lib/staff-access"

function access(capabilities: StaffCapabilityName[], scopeType: StaffAccess["scope"]["scopeType"] = null): StaffAccess {
  return {
    roles: [],
    capabilities,
    isGuildAdmin: false,
    scope: { scopeType, regionCodes: [], divisionId: null },
  }
}

const keys = (value: StaffAccess | null, modules = {}) =>
  visibleEditionSurfaces(value, modules).map((surface) => surface.key)

describe("canAny", () => {
  it("denies when there is no access", () => {
    expect(canAny(null, ["readDashboard"])).toBe(false)
  })

  it("lets manageAll through every check", () => {
    expect(canAny(access(["manageAll"]), ["modifyMappools"])).toBe(true)
  })

  it("matches any listed capability", () => {
    expect(canAny(access(["modifyScores"]), ["modifyLobbies", "modifyScores"])).toBe(true)
    expect(canAny(access(["modifyScores"]), ["modifyMappools"])).toBe(false)
  })
})

describe("visibleEditionSurfaces", () => {
  it("shows hosts every enabled surface", () => {
    expect(keys(access(["manageAll"]))).toEqual([
      "matches", "bracket", "groups", "stats", "rounds", "divisions", "teams", "players",
      "mappools", "events", "screenings", "eligibility", "scheduling", "staff", "discord", "audit",
      "portal", "settings",
    ])
  })

  it("shows a referee only competition surfaces", () => {
    expect(keys(access(["readDashboard", "modifyScores", "modifyLobbies", "modifyBracketNodes"])))
      .toEqual(["matches", "bracket", "groups", "stats", "rounds", "events", "scheduling"])
  })

  it("shows a screener screenings, roster pages and eligibility", () => {
    expect(keys(access(["readDashboard", "manageScreenings"])))
      .toEqual(["divisions", "teams", "players", "screenings", "eligibility"])
  })

  it("shows a mapper only mappools and statistics", () => {
    expect(keys(access(["readDashboard", "viewHiddenMappools", "modifyOwnMappedBeatmaps"])))
      .toEqual(["stats", "mappools"])
  })

  it("gives a designer portal and settings", () => {
    expect(keys(access(["readDashboard", "customizePortal"]))).toEqual(["portal", "settings"])
  })

  it("shows a sponsor nothing", () => {
    expect(keys(access(["readDashboard"]))).toEqual([])
  })

  it("hides surfaces whose module is switched off", () => {
    const shown = keys(access(["manageAll"]), { stats: false, multiDivision: false, schedule: false })
    expect(shown).not.toContain("stats")
    expect(shown).toContain("divisions")
    expect(shown).not.toContain("scheduling")
    expect(shown).toContain("teams")
  })
})

describe("surfaceForSegment", () => {
  it("finds a surface by its URL segment", () => {
    expect(surfaceForSegment("rounds")?.key).toBe("rounds")
  })

  it("does not know removed or hidden surfaces", () => {
    expect(surfaceForSegment("ladder")).toBeUndefined()
    expect(surfaceForSegment(undefined)).toBeUndefined()
  })
})

describe("isScopedStaff", () => {
  it("is true only for scoped staff without manageAll", () => {
    expect(isScopedStaff(access(["manageScopedRoster"], "country"))).toBe(true)
    expect(isScopedStaff(access(["manageAll"], "country"))).toBe(false)
    expect(isScopedStaff(access(["manageScopedRoster"]))).toBe(false)
  })
})

describe("surface segments", () => {
  it("name a page that exists, so no sidebar entry or landing is a 404", () => {
    const root = fileURLToPath(new URL("../app/[lng]/dashboard/[tournament_id]/[edition_id]", import.meta.url))
    expect(EDITION_SURFACES.filter((surface) => !existsSync(`${root}/${surface.segment}/page.tsx`))).toEqual([])
  })
})
