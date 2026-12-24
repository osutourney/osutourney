import { describe, expect, it } from "vitest"
import {
  evaluateEditionSetup,
  shouldAutoOpenSetupWizard,
  type EvaluateEditionSetupInput,
} from "./setup-readiness"

function readyInput(): EvaluateEditionSetupInput {
  return {
    edition: {
      id: 1,
      name: "Summer Cup 2026",
      status: "draft",
      gamemode: "osu",
      winCondition: "score_v2",
      teamSize: 4,
      teamRoster: 8,
      registrationOpensAt: "2026-06-01T00:00:00.000Z",
      registrationClosesAt: "2026-06-15T00:00:00.000Z",
      startsAt: "2026-06-20T00:00:00.000Z",
      settings: {
        timezone: "UTC",
        match_rules: {
          format: "team_match",
          draft: { bestOf: 9, firstTo: 5, bansPerTeam: 2, protectsPerTeam: 1 },
          timers: { joinSec: 600 },
        },
      },
    },
    tournament: { id: 1, settings: { timezone: "UTC" } },
    divisions: [{ id: 10, name: "Main" }],
    rounds: [
      { id: 100, name: "Qualifiers", settings: { code: "qualifiers", mappool_id: 500 } },
      { id: 101, name: "Round of 16", settings: { code: "ro16", mappool_id: 500 } },
    ],
    mappools: [{ id: 500, name: "Pool 1", beatmapCount: 1 }],
  }
}

describe("evaluateEditionSetup", () => {
  it("marks all steps complete when a single pool with beatmaps is shared across every round", () => {
    const result = evaluateEditionSetup(readyInput())
    expect(result.allComplete).toBe(true)
    expect(result.completedCount).toBe(8)
    expect(result.unboundRoundIds).toEqual([])
  })

  it("asks for the kind of tournament only while there is nothing set up", () => {
    const preset = (settings: Record<string, unknown>) =>
      evaluateEditionSetup({ ...readyInput(), edition: { settings }, divisions: [], rounds: [] }).steps[0]
    expect(preset({})).toMatchObject({ id: "preset", complete: false, missing: ["formatPreset"] })
    expect(preset({ structure: { formatPreset: { id: "custom" } } })?.complete).toBe(true)
    expect(preset({ structure: { formatPreset: { id: "nope" } } })?.complete).toBe(false)
  })

  it("blocks completion when a mappool has 0 beatmaps", () => {
    const input = readyInput()
    input.mappools = [{ id: 500, name: "Pool 1", beatmapCount: 0 }]
    const result = evaluateEditionSetup(input)
    expect(result.allComplete).toBe(false)
    expect(result.steps.find((s) => s.id === "mappools")?.missing).toContain("noBeatmaps")
    expect(result.steps.find((s) => s.id === "bindings")?.missing).toContain("boundPoolEmpty")
  })

  it("blocks completion when any round has no bound pool", () => {
    const input = readyInput()
    input.rounds = [
      { id: 100, name: "Qualifiers", settings: { code: "qualifiers", mappool_id: 500 } },
      { id: 101, name: "Round of 16", settings: { code: "ro16" } },
    ]
    const result = evaluateEditionSetup(input)
    expect(result.allComplete).toBe(false)
    expect(result.unboundRoundIds).toEqual(["101"])
    expect(result.steps.find((s) => s.id === "bindings")?.missing).toContain("unboundRounds")
  })

  it("catches invalid registration date order and missing rules", () => {
    const input = readyInput()
    input.edition = {
      ...input.edition,
      registrationOpensAt: "2026-06-20T00:00:00.000Z",
      registrationClosesAt: "2026-06-10T00:00:00.000Z",
      settings: { timezone: "UTC" },
    }
    const result = evaluateEditionSetup(input)
    expect(result.allComplete).toBe(false)
    expect(result.steps.find((s) => s.id === "rules")?.missing).toContain("matchRules")
    expect(result.steps.find((s) => s.id === "schedule")?.missing).toContain("registrationOrder")
  })
})

describe("shouldAutoOpenSetupWizard", () => {
  it("auto-opens for hosts on unfinished draft editions only", () => {
    expect(shouldAutoOpenSetupWizard({
      edition: { status: "draft", settings: {} },
      canManage: true,
    })).toBe(true)

    expect(shouldAutoOpenSetupWizard({
      edition: { status: "draft", settings: { setupCompletedAt: "2026-06-01T00:00:00.000Z" } },
      canManage: true,
    })).toBe(false)

    expect(shouldAutoOpenSetupWizard({
      edition: { status: "registration", settings: {} },
      canManage: true,
    })).toBe(false)

    expect(shouldAutoOpenSetupWizard({
      edition: { status: "draft", settings: {} },
      canManage: false,
    })).toBe(false)
  })
})
