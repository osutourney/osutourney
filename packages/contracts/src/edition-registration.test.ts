import { describe, expect, it } from "vitest"
import {
  editionTeamFormation,
  editionTeamRoster,
  editionTeamSize,
  isIndividualEdition,
  isRegistrationOpen,
} from "./edition-registration.js"

const NOW = Date.parse("2027-04-10T12:00:00Z")

describe("isRegistrationOpen", () => {
  it("is open during the registration status inside the window", () => {
    expect(
      isRegistrationOpen(
        {
          status: "registration",
          registrationOpensAt: "2027-04-01T00:00:00Z",
          registrationClosesAt: "2027-04-20T00:00:00Z",
        },
        NOW,
      ),
    ).toBe(true)
  })

  it("is closed outside the window or other statuses", () => {
    expect(
      isRegistrationOpen({ status: "registration", registrationClosesAt: "2027-04-05T00:00:00Z" }, NOW),
    ).toBe(false)
    expect(
      isRegistrationOpen({ status: "registration", registrationOpensAt: "2027-04-11T00:00:00Z" }, NOW),
    ).toBe(false)
    expect(isRegistrationOpen({ status: "draft" }, NOW)).toBe(false)
    expect(isRegistrationOpen(null, NOW)).toBe(false)
  })

  it("treats missing dates as unbounded", () => {
    expect(isRegistrationOpen({ status: "registration" }, NOW)).toBe(true)
  })
})

describe("edition facts", () => {
  it("normalizes team formation and size", () => {
    expect(editionTeamFormation({ teamFormationMode: "assigned" })).toBe("staff")
    expect(editionTeamFormation({})).toBe("players")
    expect(editionTeamSize({ teamSize: 4 })).toBe(4)
    expect(editionTeamSize({ teamSize: "x" })).toBeNull()
    expect(editionTeamRoster({ teamRoster: 6 })).toBe(6)
    expect(isIndividualEdition({ teamSize: 1 })).toBe(true)
    expect(isIndividualEdition({ teamSize: 2 })).toBe(false)
  })
})
