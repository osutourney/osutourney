import { describe, expect, it } from "vitest"
import { clockLabel, defaultDraft, playerFacts, secondsLeft, upcomingSeats } from "./draft-format"

describe("draft clock", () => {
  it("counts by the clock of the server and never below zero", () => {
    const now = Date.parse("2026-01-01T00:00:00Z")
    expect(secondsLeft("2026-01-01T00:01:05Z", 0, now)).toBe(65)
    // This computer runs 5 s late.
    expect(secondsLeft("2026-01-01T00:01:05Z", 5_000, now)).toBe(60)
    expect(secondsLeft("2025-12-31T00:00:00Z", 0, now)).toBe(0)
    expect(clockLabel(65)).toBe("1:05")
  })
})

it("describes a player by tier, rank or BWS, and rating", () => {
  expect(playerFacts({ tier: "T1", rank: 900, bws: 812, rating: 1850 })).toBe("T1 · BWS #812 · 1,850")
  expect(playerFacts({ tier: null, rank: 12_000, bws: null, rating: null })).toBe("#12,000")
  expect(playerFacts({ tier: null, rank: null, bws: null, rating: null })).toBe("—")
})

it("opens the draft asked for, then the one being played, then the latest", () => {
  const drafts = [{ id: 3, status: "setup" }, { id: 2, status: "paused" }, { id: 1, status: "completed" }]
  expect(defaultDraft(drafts, "1")?.id).toBe(1)
  expect(defaultDraft(drafts, "99")?.id).toBe(2)
  expect(defaultDraft([drafts[0]!, drafts[2]!])?.id).toBe(3)
  expect(defaultDraft([])).toBeNull()
})

it("lists the turns that come after the current one", () => {
  const pick = { number: 0, round: 1, seat: 0, player: null, auto: false }
  expect(upcomingSeats({ sequence: [0, 1, 1, 0], picks: [pick] }, 5)).toEqual([1, 0])
})
