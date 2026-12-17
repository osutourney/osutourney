import { describe, expect, it } from "vitest"
import {
  createEmptyBundle,
  localEditionBundleSchema,
  newLocalId,
} from "./schema"

describe("local edition schema", () => {
  it("creates a valid empty bundle with uuids", () => {
    const bundle = createEmptyBundle({
      tournamentName: "Friday Locals",
      editionName: "Week 1",
      abbreviation: "FL",
    })
    const parsed = localEditionBundleSchema.parse(bundle)
    expect(parsed.kind).toBe("osutourney.referee.local")
    expect(parsed.version).toBe(1)
    expect(parsed.tournament.abbreviation).toBe("FL")
    expect(parsed.edition.tournamentId).toBe(parsed.tournament.id)
    expect(parsed.teams).toEqual([])
  })

  it("rejects non-local payloads", () => {
    const result = localEditionBundleSchema.safeParse({
      id: newLocalId(),
      name: "remote-looking",
    })
    expect(result.success).toBe(false)
  })

  it("roundtrips JSON", () => {
    const bundle = createEmptyBundle({
      tournamentName: "A",
      editionName: "B",
    })
    const again = localEditionBundleSchema.parse(JSON.parse(JSON.stringify(bundle)))
    expect(again.edition.id).toBe(bundle.edition.id)
  })
})
