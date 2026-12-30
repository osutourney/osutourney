import type { StaffAccess } from "@osutourney/contracts/staff-access"
import { describe, expect, it } from "vitest"
import { EDITION_SURFACES } from "./dashboard-surfaces"
import { deskSurfaces, roleDesks } from "./role-desks"

const access = (roles: string[], isGuildAdmin = false) => ({ roles, isGuildAdmin }) as StaffAccess
const all = [...EDITION_SURFACES]
const keys = (surfaces: typeof all) => surfaces.map((surface) => surface.key)

describe("role desks", () => {
  it("offers one desk per job of the user, the host first", () => {
    expect(roleDesks(access(["referee", "co_host", "mapper", "mappooler"]))).toEqual(["host", "referee", "mappool"])
    expect(roleDesks(access([], true))).toEqual(["host"])
    expect(roleDesks(access(["regional_host"]))).toEqual([])
  })

  it("narrows the sidebar to the job and never adds to it", () => {
    expect(keys(deskSurfaces("design", all))).toEqual(["portal", "settings"])
    expect(deskSurfaces("host", all)).toEqual(all)
    const onlyMappools = all.filter((surface) => surface.key === "mappools")
    expect(keys(deskSurfaces("mappool", onlyMappools))).toEqual(["mappools"])
    // Nothing of this desk is visible: better everything they have than an empty sidebar.
    expect(keys(deskSurfaces("screening", onlyMappools))).toEqual(["mappools"])
  })
})
