import { describe, expect, it } from "vitest"
import { describeDiscordError, discordErrorCodes } from "./discord-setup-errors"

const t = (key: string, vars?: Record<string, string | number>) => `${key.split(".").pop()} ${vars?.name ?? ""}`.trim()
const setup = { roles: [{ key: "host", name: "Anfitrión" }] } as never

describe("Discord setup errors", () => {
  it("reads the codes of a refused save, a failed apply and the stored outcome", () => {
    expect(discordErrorCodes({ body: { message: "discord_setup_invalid:roles:host:not_in_server,discord_unreachable" } }))
      .toEqual(["roles:host:not_in_server", "discord_unreachable"])
    expect(discordErrorCodes({ body: { errors: ["edition_guild_missing"] } })).toEqual(["edition_guild_missing"])
    expect(discordErrorCodes("bot:401; roles:host:above_bot")).toEqual(["bot:401", "roles:host:above_bot"])
    expect(discordErrorCodes(new Error("network"))).toEqual([])
  })

  it("names the entry an error is about", () => {
    expect(describeDiscordError("roles:host:above_bot", setup, t)).toBe("above_bot Anfitrión")
    expect(describeDiscordError('roles:host:403:{"code":50013}', setup, t)).toBe("refused Anfitrión")
    expect(describeDiscordError("something_else", setup, t)).toBe("something_else")
  })
})
