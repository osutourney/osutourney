import { describe, expect, it } from "vitest"
import { isPage } from "./is-page"

describe("isPage", () => {
  it("sends the pages of the site through the router", () => {
    for (const href of ["/es", "/en/tournaments/cup/editions/2", "/es/tournaments/cup?tab=a.b#x"]) {
      expect(isPage(href)).toBe(true)
    }
  })

  it("leaves files and other sites to the browser", () => {
    for (const href of ["/en/tournaments/cup/calendar.ics", "/es/x.zip?v=1", "/uploads/a.png", "https://osu.ppy.sh"]) {
      expect(isPage(href)).toBe(false)
    }
  })
})
