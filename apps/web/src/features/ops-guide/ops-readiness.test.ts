import { describe, expect, it } from "vitest"
import {
  evaluateEditionOps,
  isOrphanPoolEntry,
  shouldAutoOpenOpsGuide,
  shouldShowOpsGuide,
  type EvaluateEditionOpsInput,
} from "./ops-readiness"

function screeningInput(overrides: Partial<EvaluateEditionOpsInput> = {}): EvaluateEditionOpsInput {
  return {
    edition: {
      id: 1006,
      status: "screening",
      settings: {
        modulesSnapshot: { screenings: true },
      },
    },
    screenings: Array.from({ length: 3 }, (_, i) => ({ id: i + 1, status: "approved" })),
    divisions: [{ id: 1, name: "Main", status: "pending", settings: { isDefault: true } }],
    rounds: [
      { id: 10, name: "Qualifiers", settings: { code: "qualifiers", type: "qualifiers", enabled: true } },
      { id: 11, name: "Round of 32", settings: { code: "ro32", type: "bracket", enabled: true } },
    ],
    lobbies: [],
    unassignedCount: 0,
    orphanUnassignedCount: 0,
    ...overrides,
  }
}

describe("shouldShowOpsGuide / shouldAutoOpenOpsGuide", () => {
  it("shows for screening hosts and auto-opens", () => {
    const edition = { status: "screening" }
    expect(shouldShowOpsGuide({ edition, canManage: true })).toBe(true)
    expect(shouldAutoOpenOpsGuide({ edition, canManage: true })).toBe(true)
  })

  it("hides for draft and non-managers", () => {
    expect(shouldShowOpsGuide({ edition: { status: "draft" }, canManage: true })).toBe(false)
    expect(shouldShowOpsGuide({ edition: { status: "screening" }, canManage: false })).toBe(false)
    expect(shouldAutoOpenOpsGuide({ edition: { status: "assignment" }, canManage: true })).toBe(false)
  })
})

describe("isOrphanPoolEntry", () => {
  it("flags generated Auto teams", () => {
    expect(isOrphanPoolEntry({ name: "Auto A01", source: "auto" })).toBe(true)
    expect(isOrphanPoolEntry({ name: "Team Alpha", source: "manual" })).toBe(false)
  })
})

describe("evaluateEditionOps", () => {
  it("collapses assignment jargon into startTournament for a single division", () => {
    const result = evaluateEditionOps(
      screeningInput({
        edition: {
          id: 1006,
          status: "screening",
          settings: {
            modulesSnapshot: { screenings: true },
            screening_results_sent_at: "2026-12-12T03:27:14.896Z",
          },
        },
      }),
    )
    expect(result.singleDivision).toBe(true)
    expect(result.currentStep?.id).toBe("startTournament")
    expect(result.currentStep?.primaryAction).toBe("beginCompetition")
    expect(result.applicableSteps.map((step) => step.id)).toEqual([
      "screen",
      "announce",
      "startTournament",
    ])
  })

  it("keeps multi-division assignment steps", () => {
    const result = evaluateEditionOps(
      screeningInput({
        edition: {
          id: 1,
          status: "assignment",
          settings: { screening_results_sent_at: "x" },
        },
        divisions: [
          { id: 1, name: "Open", status: "pending", settings: { isDefault: true } },
          { id: 2, name: "Closed", status: "pending" },
        ],
        unassignedCount: 4,
      }),
    )
    expect(result.singleDivision).toBe(false)
    expect(result.currentStep?.id).toBe("assign")
    expect(result.applicableSteps.some((step) => step.id === "startTournament")).toBe(false)
  })

  it("guides qualifier lobbies with a generate action once active", () => {
    const result = evaluateEditionOps(
      screeningInput({
        edition: { id: 1006, status: "active", settings: { screening_results_sent_at: "x" } },
        divisions: [{ id: 1, name: "Main", status: "running", settings: { isDefault: true } }],
        lobbies: [],
        unassignedCount: 0,
      }),
    )
    expect(result.currentStep?.id).toBe("qualLobbies")
    expect(result.currentStep?.primaryAction).toBe("open")
  })

  it("completes when quals advanced and divisions running", () => {
    const result = evaluateEditionOps(
      screeningInput({
        edition: { id: 1006, status: "active", settings: { screening_results_sent_at: "x" } },
        divisions: [{ id: 1, name: "Main", status: "running", settings: { isDefault: true } }],
        rounds: [
          { id: 10, name: "Qualifiers", settings: { code: "qualifiers", qualifier: { final: true } } },
        ],
        lobbies: [{ id: 1, round_id: 10, status: "finished", settings: { kind: "qualifier" } }],
        unassignedCount: 0,
      }),
    )
    expect(result.allComplete).toBe(true)
    expect(result.currentStep).toBeNull()
  })
})
