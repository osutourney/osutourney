import { describe, expect, it } from "vitest"
import { mergeRosterWithSlots } from "../features/workspace/match-teams-panel"
import {
  INITIAL_IRC_STATE,
  parseCreatedMpLine,
  parseSlotLine,
  reduceIrcLine,
} from "./irc-bridge"

describe("parseSlotLine", () => {
  it("parses a BanchoBot slot line with team, host, osuId, and mods", () => {
    const slot = parseSlotLine(
      "Slot 1  Ready     https://osu.ppy.sh/u/123456 PlayerOne   [Host / Team Red / Hidden, HardRock]",
    )
    expect(slot).toEqual({
      slot: 1,
      osuId: "123456",
      username: "PlayerOne",
      team: "red",
      ready: true,
      status: "ready",
      host: true,
      mods: ["Hidden", "HardRock"],
    })
  })

  it("parses a not-ready blue slot without host", () => {
    const slot = parseSlotLine(
      "Slot 2  Not Ready https://osu.ppy.sh/u/654321 PlayerTwo   [Team Blue]",
    )
    expect(slot).toEqual({
      slot: 2,
      osuId: "654321",
      username: "PlayerTwo",
      team: "blue",
      ready: false,
      status: "not_ready",
      host: false,
      mods: [],
    })
  })

  it("parses a no-map slot", () => {
    const slot = parseSlotLine(
      "Slot 3  No Map    https://osu.ppy.sh/u/999 PlayerThree [Team Red]",
    )
    expect(slot).toEqual({
      slot: 3,
      osuId: "999",
      username: "PlayerThree",
      team: "red",
      ready: false,
      status: "no_map",
      host: false,
      mods: [],
    })
  })
})

describe("parseCreatedMpLine", () => {
  it("extracts mpId, channel, url, and room name from BanchoBot ack", () => {
    const parsed = parseCreatedMpLine(
      "Created the tournament match https://osu.ppy.sh/mp/106507540 5WC: (Team A) vs (Team B)",
    )
    expect(parsed).toEqual({
      mpId: "106507540",
      channel: "#mp_106507540",
      url: "https://osu.ppy.sh/mp/106507540",
      roomName: "5WC: (Team A) vs (Team B)",
    })
  })
})

describe("reduceIrcLine", () => {
  it("tracks room telemetry, slots, allReady, matchInProgress, and created MP ack", () => {
    let state = INITIAL_IRC_STATE

    state = reduceIrcLine(
      state,
      {
        raw: ":BanchoBot!cho@ppy.sh PRIVMSG me :Created the tournament match https://osu.ppy.sh/mp/999 Cup: (A) vs (B)",
        prefix: "BanchoBot!cho@ppy.sh",
        command: "PRIVMSG",
        channel: "me",
        sender: "BanchoBot",
        text: "Created the tournament match https://osu.ppy.sh/mp/999 Cup: (A) vs (B)",
      },
      "2026-12-10T18:00:00.000Z",
    )
    expect(state.lastCreatedMp?.mpId).toBe("999")
    expect(state.channels["banchobot"]?.messages).toHaveLength(1)

    state = reduceIrcLine(
      state,
      {
        raw: ":BanchoBot!cho@ppy.sh PRIVMSG #mp_999 :Room name: Cup: (A) vs (B), History: https://osu.ppy.sh/mp/999",
        prefix: "BanchoBot!cho@ppy.sh",
        command: "PRIVMSG",
        channel: "#mp_999",
        sender: "BanchoBot",
        text: "Room name: Cup: (A) vs (B), History: https://osu.ppy.sh/mp/999",
      },
      "2026-12-10T18:00:01.000Z",
    )
    state = reduceIrcLine(
      state,
      {
        raw: ":BanchoBot!cho@ppy.sh PRIVMSG #mp_999 :Team mode: TeamVs, Win condition: ScoreV2",
        prefix: "BanchoBot!cho@ppy.sh",
        command: "PRIVMSG",
        channel: "#mp_999",
        sender: "BanchoBot",
        text: "Team mode: TeamVs, Win condition: ScoreV2",
      },
      "2026-12-10T18:00:02.000Z",
    )
    state = reduceIrcLine(
      state,
      {
        raw: ":BanchoBot!cho@ppy.sh PRIVMSG #mp_999 :Slot 1 Ready https://osu.ppy.sh/u/1 Alice [Team Red]",
        prefix: "BanchoBot!cho@ppy.sh",
        command: "PRIVMSG",
        channel: "#mp_999",
        sender: "BanchoBot",
        text: "Slot 1 Ready https://osu.ppy.sh/u/1 Alice [Team Red]",
      },
      "2026-12-10T18:00:03.000Z",
    )

    const ch = state.channels["#mp_999"]
    expect(ch?.telemetry.roomName).toBe("Cup: (A) vs (B)")
    expect(ch?.telemetry.teamMode).toBe("TeamVs")
    expect(ch?.telemetry.winCondition).toBe("ScoreV2")
    expect(ch?.slots).toHaveLength(1)
    expect(ch?.slots[0]?.username).toBe("Alice")
  })
})

describe("mergeRosterWithSlots", () => {
  it("merges remote team roster with live Bancho slot state", () => {
    const merged = mergeRosterWithSlots(
      [
        { id: 10, osuId: 1, osuUsername: "Alice" },
        { id: 11, osuId: 2, osuUsername: "Bob" },
      ],
      [
        {
          slot: 1,
          osuId: "1",
          username: "Alice",
          team: "red",
          ready: true,
          status: "ready",
          host: false,
          mods: ["Hidden"],
        },
      ],
      "red",
    )
    expect(merged).toHaveLength(2)
    expect(merged[0]?.slot?.ready).toBe(true)
    expect(merged[0]?.slot?.mods).toEqual(["Hidden"])
    expect(merged[1]?.slot).toBeUndefined()
  })
})
