import { describe, expect, it } from "vitest"
import { draftFromEdition, editionPayload, EMPTY_DRAFT, withPreset } from "./edition-draft"

const instant = (wall: string) => `${wall}:00Z`

describe("new edition draft", () => {
  it("fills team size and roster from a format preset", () => {
    expect(withPreset("2v2")).toEqual({ preset: "2v2", teamSize: "2", teamRoster: "3" })
    expect(withPreset("custom")).toEqual({ preset: "custom" })
  })

  it("sends only the limits of the chosen access rule", () => {
    const draft = { ...EMPTY_DRAFT, name: " Cup ", minRank: "1000", maxRank: "9000", countries: ["MX"] }
    expect(editionPayload(draft, instant)).toMatchObject({ name: "Cup", minRank: null, maxRank: null, countries: [] })
    expect(editionPayload({ ...draft, access: "rank" }, instant)).toMatchObject({ minRank: 1000, maxRank: 9000, countries: [] })
    expect(editionPayload({ ...draft, access: "country" }, instant)).toMatchObject({ minRank: null, countries: ["MX"] })
  })

  it("copies the setup of an earlier edition without its name or dates", () => {
    const copy = draftFromEdition({
      name: "Old", gamemode: "taiko", teamSize: 3, teamRoster: 5, countries: ["CL"],
      registrationOpensAt: "2025-01-01T00:00:00Z",
    })
    expect(copy).toMatchObject({ gamemode: "taiko", preset: "3v3", access: "country", countries: ["CL"] })
    expect(copy).not.toHaveProperty("name")
    expect(copy).not.toHaveProperty("registration")
  })
})
