import { describe, expect, it } from "vitest"
import { softLinkHref } from "./soft-navigation"

const here = {
  origin: "https://site.test",
  pathname: "/es/tournaments/1",
  search: "",
  href: "https://site.test/es/tournaments/1",
}
const link = (attrs: Record<string, string>) => ({
  getAttribute: (name: string) => attrs[name] ?? null,
  hasAttribute: (name: string) => name in attrs,
})

describe("softLinkHref", () => {
  it("takes the pages of the site", () => {
    expect(softLinkHref(link({ href: "/es/tournaments/1/editions/2?page=3" }), here)).toBe("/es/tournaments/1/editions/2?page=3")
    expect(softLinkHref(link({ href: "https://site.test/en/x" }), here)).toBe("/en/x")
    expect(softLinkHref(link({ href: "?page=2" }), here)).toBe("/es/tournaments/1?page=2")
  })

  it("leaves the rest to the browser", () => {
    for (const attrs of [
      { href: "https://osu.ppy.sh/users/2" },
      { href: "osu://b/1" },
      { href: "/uploads/file.png" },
      { href: "#rules" },
      { href: "/es/x", target: "_blank" },
      { href: "/es/x", download: "" },
      {},
    ] as Array<Record<string, string>>) {
      expect(softLinkHref(link(attrs), here)).toBeNull()
    }
    expect(softLinkHref(null, here)).toBeNull()
  })
})
