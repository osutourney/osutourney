import { beforeEach, describe, expect, it, vi } from "vitest"

const { serverApiGet, serverApiSend } = vi.hoisted(() => ({ serverApiGet: vi.fn(), serverApiSend: vi.fn() }))
vi.mock("@/lib/server-api", () => ({ serverApiGet, serverApiSend, isNotFound: () => false }))

import { tournamentLanguage, tournamentPageMetadata } from "./site-seo"

const withLanguage = (language: string | null) => serverApiSend.mockResolvedValue([{ id: 1, name: "Cup", settings: { language } }])

describe("language of a tournament's public pages", () => {
  beforeEach(() => vi.clearAllMocks())

  it("is the tournament's, whatever the URL says", async () => {
    withLanguage("en")
    expect(await tournamentLanguage("1", "es")).toEqual({ lng: "en", fixed: true })
  })

  it("is the visitor's when the tournament chose none or cannot be read", async () => {
    withLanguage(null)
    expect(await tournamentLanguage("1", "es")).toEqual({ lng: "es", fixed: false })
    serverApiSend.mockRejectedValue(new Error("down"))
    expect(await tournamentLanguage("1", "en")).toEqual({ lng: "en", fixed: false })
  })

  it("announces one address to search engines when the language is fixed", async () => {
    withLanguage("en")
    const fixed = await tournamentPageMetadata("1", "es")
    expect(String(fixed.alternates?.canonical)).toContain("/en/tournaments/1")
    expect(Object.keys(fixed.alternates?.languages ?? {})).toEqual(["en"])
    withLanguage(null)
    const open = await tournamentPageMetadata("1", "es")
    expect(String(open.alternates?.canonical)).toContain("/es/tournaments/1")
    expect(Object.keys(open.alternates?.languages ?? {})).toEqual(expect.arrayContaining(["es", "en"]))
  })
})
