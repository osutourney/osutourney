import { render } from "bbxlang/render"
import { describe, expect, it } from "vitest"
import { withSitePlayers } from "./bbx-players"

describe("withSitePlayers", () => {
  it("leaves the place of each song instead of the browser's player", () => {
    const html = withSitePlayers(
      render('[audio src="https://b.ppy.sh/preview/1.mp3" class="card__audio"][p]Hi[/p][audio src="https://b.ppy.sh/preview/2.mp3"]', {}),
    )
    expect(html).not.toContain("<audio")
    expect(html.match(/data-bbx-audio="[^"]+"/g)).toEqual([
      'data-bbx-audio="https://b.ppy.sh/preview/1.mp3"',
      'data-bbx-audio="https://b.ppy.sh/preview/2.mp3"',
    ])
    expect(html).toContain("card__audio")
    expect(html).toContain("Hi")
  })

  it("does not touch other html", () => {
    expect(withSitePlayers("<p>audio</p>")).toBe("<p>audio</p>")
  })
})
