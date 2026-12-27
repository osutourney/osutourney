import { describe, expect, it } from "vitest"
import {
  editionFilterOptions,
  editionTimezone,
  filterEditions,
  type EditionFilterValues,
  type EditionRow,
} from "./edition-filters"

const NONE: EditionFilterValues = {
  q: "",
  teamSize: "",
  country: "",
  timezone: "",
  gamemode: "",
  rank: "",
}

const open: EditionRow = {
  name: "Open 2025",
  teamSize: 4,
  gamemode: "osu",
  countries: ["es", "MX"],
  minRank: 1000,
  maxRank: 50000,
}
const elite: EditionRow = {
  name: "Elite 2026",
  teamSize: 2,
  gamemode: "taiko",
  countries: [],
  settings: { timezone: "Asia/Tokyo" },
}
const rows = [open, elite]

describe("editionTimezone", () => {
  it("prefers the edition override, then the tournament, then UTC", () => {
    expect(editionTimezone(elite, { timezone: "Europe/Madrid" })).toBe("Asia/Tokyo")
    expect(editionTimezone(open, { timezone: "Europe/Madrid" })).toBe("Europe/Madrid")
    expect(editionTimezone(open, null)).toBe("UTC")
  })
})

describe("filterEditions", () => {
  it("returns everything without filters", () => {
    expect(filterEditions(rows, NONE, null)).toHaveLength(2)
  })

  it("filters by text, team size, game mode and country", () => {
    expect(filterEditions(rows, { ...NONE, q: "elite" }, null)).toEqual([elite])
    expect(filterEditions(rows, { ...NONE, teamSize: "4" }, null)).toEqual([open])
    expect(filterEditions(rows, { ...NONE, gamemode: "taiko" }, null)).toEqual([elite])
    expect(filterEditions(rows, { ...NONE, country: "ES" }, null)).toEqual([open])
  })

  it("filters by resolved time zone", () => {
    const filtered = filterEditions(rows, { ...NONE, timezone: "Asia/Tokyo" }, { timezone: "UTC" })
    expect(filtered).toEqual([elite])
  })

  it("keeps open-ended rank ranges and drops out-of-range ones", () => {
    expect(filterEditions(rows, { ...NONE, rank: "500" }, null)).toEqual([elite])
    expect(filterEditions(rows, { ...NONE, rank: "20000" }, null)).toHaveLength(2)
  })
})

describe("editionFilterOptions", () => {
  it("lists the distinct values in the rows", () => {
    expect(editionFilterOptions(rows, { timezone: "UTC" })).toEqual({
      teamSizes: ["2", "4"],
      countries: ["ES", "MX"],
      timezones: ["Asia/Tokyo", "UTC"],
      gamemodes: ["osu", "taiko"],
    })
  })
})
