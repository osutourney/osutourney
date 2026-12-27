import { beforeEach, describe, expect, it } from "vitest"
import { claimCreatedLobby, expectCreatedLobby, forgetCreatedLobby } from "./pending-lobby"

const ack = (roomName: string, receivedAt = "2026-01-01T00:00:05.000Z") => ({
  mpId: "9", channel: "#mp_9", url: "https://osu.ppy.sh/mp/9", roomName, receivedAt,
})
const since = "2026-01-01T00:00:00.000Z"

describe("claimCreatedLobby", () => {
  beforeEach(() => {
    forgetCreatedLobby("1")
    forgetCreatedLobby("2")
  })

  it("gives the room only to the match that asked for it", () => {
    expectCreatedLobby("1", "OT: (A) vs (B)", since)
    expect(claimCreatedLobby("2", ack("OT: (A) vs (B)"))).toBe(false)
    expect(claimCreatedLobby("1", ack("OT: (A) vs (B)"))).toBe(true)
    expect(claimCreatedLobby("1", ack("OT: (A) vs (B)"))).toBe(false)
  })

  it("tells two waiting matches apart by the name of the room", () => {
    expectCreatedLobby("1", "OT: (A) vs (B)", since)
    expectCreatedLobby("2", "OT: (C) vs (D)", since)
    expect(claimCreatedLobby("1", ack("OT: (C) vs (D)"))).toBe(false)
    expect(claimCreatedLobby("2", ack("OT: (C) vs (D)"))).toBe(true)
  })

  it("ignores a room created before the request", () => {
    expectCreatedLobby("1", "OT: (A) vs (B)", since)
    expect(claimCreatedLobby("1", ack("OT: (A) vs (B)", "2025-12-31T00:00:00.000Z"))).toBe(false)
  })
})
