import { beforeEach, describe, expect, it } from "vitest"
import { installMemoryLocalStorage } from "./memory-storage"
import { createEmptyBundle } from "./schema"
import {
  removeLocalBeatmap,
  removeLocalMappool,
  removeLocalTeam,
  upsertLocalBeatmap,
  upsertLocalMappool,
  upsertLocalTeam,
} from "./crud"
import {
  createLocalEdition,
  getLocalBundle,
  importLocalBundleJson,
  LOCAL_STORE_BACKUP_KEY,
  LOCAL_STORE_KEY,
  listLocalBundles,
  removeLocalBundle,
  upsertLocalBundle,
} from "./store"

describe("local store", () => {
  beforeEach(() => {
    installMemoryLocalStorage()
    localStorage.removeItem(LOCAL_STORE_KEY)
  })

  it("creates and lists editions", () => {
    const created = createLocalEdition({
      tournamentName: "Local Cup",
      editionName: "Spring",
    })
    expect(listLocalBundles()).toHaveLength(1)
    expect(getLocalBundle(created.edition.id)?.tournament.name).toBe("Local Cup")
  })

  it("keeps the readable editions and a copy when one is broken", () => {
    const good = createLocalEdition({ tournamentName: "Good", editionName: "E" })
    const doc = JSON.parse(localStorage.getItem(LOCAL_STORE_KEY)!)
    doc.editions.bad = { nope: true }
    const raw = JSON.stringify(doc)
    localStorage.setItem(LOCAL_STORE_KEY, raw)
    expect(listLocalBundles().map((b) => b.edition.id)).toEqual([good.edition.id])
    expect(localStorage.getItem(LOCAL_STORE_BACKUP_KEY)).toBe(raw)
  })

  it("sets aside a store that is not JSON", () => {
    localStorage.setItem(LOCAL_STORE_KEY, "{oops")
    expect(listLocalBundles()).toEqual([])
    expect(localStorage.getItem(LOCAL_STORE_BACKUP_KEY)).toBe("{oops")
  })

  it("upserts import by uuid", () => {
    const first = createLocalEdition({
      tournamentName: "Old",
      editionName: "E1",
    })
    const updated = {
      ...first,
      tournament: { ...first.tournament, name: "New Name" },
    }
    importLocalBundleJson(updated)
    expect(listLocalBundles()).toHaveLength(1)
    expect(getLocalBundle(first.edition.id)?.tournament.name).toBe("New Name")
  })

  it("imports a new uuid as insert", () => {
    createLocalEdition({ tournamentName: "A", editionName: "A" })
    const other = createEmptyBundle({ tournamentName: "B", editionName: "B" })
    upsertLocalBundle(other)
    expect(listLocalBundles()).toHaveLength(2)
  })

  it("removes editions", () => {
    const created = createLocalEdition({
      tournamentName: "X",
      editionName: "Y",
    })
    expect(removeLocalBundle(created.edition.id)).toBe(true)
    expect(listLocalBundles()).toHaveLength(0)
  })
})

describe("local remove mutations", () => {
  beforeEach(() => {
    installMemoryLocalStorage()
    localStorage.removeItem(LOCAL_STORE_KEY)
  })

  it("removes beatmaps / teams / mappools with nullish osu metadata", () => {
    const created = createLocalEdition({
      tournamentName: "Cup",
      editionName: "E",
    })
    const team = upsertLocalTeam(created.edition.id, { name: "Alpha" })
    const pool = upsertLocalMappool(created.edition.id, { name: "Pool" })
    const bm = upsertLocalBeatmap(created.edition.id, pool.id, {
      slot: "NM1",
      osuBeatmapId: 42,
      title: "Song",
      // simulate API nulls that used to break Zod on save
      coverUrl: null as unknown as undefined,
      mapper: null as unknown as undefined,
    })

    removeLocalBeatmap(created.edition.id, pool.id, bm.id)
    expect(getLocalBundle(created.edition.id)?.mappools[0]?.beatmaps).toEqual([])

    removeLocalMappool(created.edition.id, pool.id)
    expect(getLocalBundle(created.edition.id)?.mappools).toEqual([])

    removeLocalTeam(created.edition.id, team.id)
    expect(getLocalBundle(created.edition.id)?.teams).toEqual([])
  })
})
