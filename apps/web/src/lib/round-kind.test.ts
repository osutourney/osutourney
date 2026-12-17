import { describe, expect, it } from "vitest"
import { isBracketRound, isGroupsRound, isQualifierRound, isStartedRound } from "./round-kind"

const round = (settings: Record<string, unknown>, name = "R") => ({ name, settings })

describe("round kind", () => {
  it("detects qualifier rounds by type, code or name", () => {
    expect(isQualifierRound(round({ type: "qualifiers" }))).toBe(true)
    expect(isQualifierRound(round({ code: "qualifiers" }))).toBe(true)
    expect(isQualifierRound(round({}, "Qualifier lobbies"))).toBe(true)
    expect(isQualifierRound(round({ code: "ro16" }))).toBe(false)
  })

  it("detects bracket rounds and excludes qualifiers and groups", () => {
    expect(isBracketRound(round({ code: "ro16" }))).toBe(true)
    expect(isBracketRound(round({ type: "bracket" }))).toBe(true)
    expect(isBracketRound(round({ type: "groups" }))).toBe(false)
    expect(isBracketRound(round({ code: "qualifiers" }))).toBe(false)
  })

  it("detects groups and started rounds", () => {
    expect(isGroupsRound(round({ code: "groups" }))).toBe(true)
    expect(isStartedRound(round({ status: "ongoing" }))).toBe(true)
    expect(isStartedRound(round({ status: "pending" }))).toBe(false)
  })
})
