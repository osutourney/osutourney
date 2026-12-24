import { describe, expect, it } from "vitest"
import { saveTeamDraftSchema, teamDraftTurnJobSchema } from "./team-draft"

const captain = (player_id: number, teamName = "") => ({ player_id, teamName })

describe("saveTeamDraftSchema", () => {
  const draft = { name: "Main", captains: [captain(1), captain(2)], picksPerTeam: 7 }

  it("fills in the usual rules: snake, two minutes, best player on timeout", () => {
    expect(saveTeamDraftSchema.parse(draft)).toMatchObject({
      order: "snake", timeout: "best", pickSeconds: 120, picksPerTeam: 7, division_id: null,
    })
  })

  it("refuses the same captain twice and turns that are too short", () => {
    expect(saveTeamDraftSchema.safeParse({ ...draft, captains: [captain(1), captain(1)] }).success).toBe(false)
    expect(saveTeamDraftSchema.safeParse({ ...draft, pickSeconds: 5 }).success).toBe(false)
  })
})

it("a turn job without a draft is the sweep of overdue turns", () => {
  expect(teamDraftTurnJobSchema.parse({}).draft_id ?? null).toBeNull()
  expect(teamDraftTurnJobSchema.parse({ draft_id: 4 }).draft_id).toBe(4)
})
