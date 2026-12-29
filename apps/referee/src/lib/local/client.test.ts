import {
  applyDraftAction,
  applyRoll,
  createMatchDraft,
  undoLastDraftAction,
} from '@osutourney/contracts/match-draft-domain';
import { beforeEach, describe, expect, it } from "vitest"
import { createLocalMatch, createLocalRefereeClient } from "./client"
import { upsertLocalMappool, upsertLocalTeam } from "./crud"
import { installMemoryLocalStorage } from "./memory-storage"
import { createLocalEdition, LOCAL_STORE_KEY } from "./store"

describe("local referee client draft", () => {
  beforeEach(() => {
    installMemoryLocalStorage()
    localStorage.removeItem(LOCAL_STORE_KEY)
  })

  it("starts roll ban/pick and undoes via client", async () => {
    const bundle = createLocalEdition({
      tournamentName: "Draft Cup",
      editionName: "T1",
    })
    const red = upsertLocalTeam(bundle.edition.id, { name: "Red" })
    const blue = upsertLocalTeam(bundle.edition.id, { name: "Blue" })
    const pool = upsertLocalMappool(bundle.edition.id, {
      name: "Pool",
      beatmaps: [
        { id: crypto.randomUUID(), slot: "NM1", osuBeatmapId: 101 },
        { id: crypto.randomUUID(), slot: "NM2", osuBeatmapId: 102 },
        { id: crypto.randomUUID(), slot: "HD1", osuBeatmapId: 103 },
        { id: crypto.randomUUID(), slot: "TB", osuBeatmapId: 999, tiebreaker: true },
      ],
    })
    const created = createLocalMatch({
      editionId: bundle.edition.id,
      name: "SF",
      format: "team_match",
      homeTeamId: red.id,
      awayTeamId: blue.id,
      mappoolId: pool.id,
    })

    const client = createLocalRefereeClient()
    const lobbyId = String(created.lobby.id)

    await client.draftAction(lobbyId, "start", {
      mode: "manual",
      mappool_id: pool.id,
      rules: { bansPerTeam: 1, protectsPerTeam: 0, bestOf: 3, firstTo: 2, firstPick: "roll" },
    })
    await client.draftAction(lobbyId, "roll", { red: 80, blue: 20 })
    await client.draftAction(lobbyId, "ban", {
      side: "red",
      beatmap_id: 101,
      slot: "NM1",
    })
    const afterBan = await client.getLobbyDraft(lobbyId)
    const draft = (afterBan as { draft: ReturnType<typeof createMatchDraft> }).draft
    expect(draft.bans).toHaveLength(1)

    await client.draftAction(lobbyId, "undo")
    const afterUndo = await client.getLobbyDraft(lobbyId)
    expect((afterUndo as { draft: { bans: unknown[] } }).draft.bans).toHaveLength(0)
  })

  it("runs pure domain helpers for parity", () => {
    let draft = createMatchDraft({
      mode: "manual",
      rules: { bansPerTeam: 1, protectsPerTeam: 0, bestOf: 3, firstTo: 2 },
    })
    draft = applyRoll(draft, 10, 90)
    expect(draft.roll?.winner).toBe("blue")
    draft = applyDraftAction(draft, { type: "ban", side: "blue", beatmap_id: 1, slot: "NM1" })
    draft = undoLastDraftAction(draft)
    expect(draft.bans).toHaveLength(0)
  })
})
