import { describe, expect, it } from "vitest"
import { editionPhase, editionStatusNeedsConfirm, selectableEditionStatuses } from "./edition-status"

describe("selectableEditionStatuses", () => {
  it("lists the current status first, then its valid next statuses", () => {
    expect(selectableEditionStatuses("screening")).toEqual([
      "screening", "registration", "assignment", "archived",
    ])
  })

  it("only keeps the status itself once archived", () => {
    expect(selectableEditionStatuses("archived")).toEqual(["archived"])
  })

  it("falls back to every status for an unknown value", () => {
    expect(selectableEditionStatuses("legacy")).toHaveLength(7)
  })
})

describe("editionStatusNeedsConfirm", () => {
  it("does not ask when moving forward", () => {
    expect(editionStatusNeedsConfirm("draft", "registration")).toBe(false)
    expect(editionStatusNeedsConfirm("assignment", "active")).toBe(false)
  })

  it("asks when moving backward", () => {
    expect(editionStatusNeedsConfirm("screening", "registration")).toBe(true)
  })

  it("asks when completing or archiving", () => {
    expect(editionStatusNeedsConfirm("active", "completed")).toBe(true)
    expect(editionStatusNeedsConfirm("draft", "archived")).toBe(true)
  })
})

describe("visible edition stages", () => {
  it("groups the internal steps into the stages people see", () => {
    expect(["draft", "registration", "screening", "assignment", "active", "completed"].map(editionPhase))
      .toEqual(["preparation", "registration", "closing", "closing", "active", "completed"])
  })
})
