import { describe, expect, it } from "vitest"
import {
  applyPortalTokens,
  formatPortalFieldValue,
  readPortalPath,
  selectPortalCollectionItems,
  type PortalDataItem,
} from "@osutourney/portal"

const sample: PortalDataItem[] = [
  {
    id: "1",
    label: "Alpha",
    status: "live",
    live: true,
    role: "Referee",
    division_id: "10",
    scheduledAt: "2026-01-02T12:00:00.000Z",
  },
  {
    id: "2",
    label: "Beta",
    status: "upcoming",
    live: false,
    role: "Host",
    division_id: "10",
    scheduledAt: "2026-01-01T12:00:00.000Z",
  },
  {
    id: "3",
    label: "Gamma",
    status: "live",
    live: true,
    role: "Referee",
    division_id: "11",
    scheduledAt: "2026-01-03T12:00:00.000Z",
  },
]

describe("portal data bindings", () => {
  it("reads nested paths and formats values", () => {
    expect(readPortalPath({ id: "1", home: { name: "A" } }, "home.name")).toBe("A")
    expect(formatPortalFieldValue(12, "score")).toBe("12")
    expect(formatPortalFieldValue(null, "score", "–")).toBe("–")
  })

  it("applies safe merge tokens", () => {
    expect(applyPortalTokens("Hello {{label}}", sample[0])).toBe("Hello Alpha")
    expect(applyPortalTokens("x {{missing}} y", sample[0])).toBe("x  y")
  })

  it("filters, sorts and limits curated rows", () => {
    const live = selectPortalCollectionItems(sample, {
      source: "matches_live",
      filter: { liveOnly: true },
      sort: "name",
    })
    expect(live.map((row) => row.id)).toEqual(["1", "3"])

    const referees = selectPortalCollectionItems(sample, {
      source: "staff",
      filter: { role: "Referee" },
      division_id: "10",
      limit: 1,
    })
    expect(referees).toHaveLength(1)
    expect(referees[0]?.id).toBe("1")

    const byDate = selectPortalCollectionItems(sample, {
      source: "rounds",
      sort: "scheduled_at",
    })
    expect(byDate.map((row) => row.id)).toEqual(["2", "1", "3"])
  })
})
