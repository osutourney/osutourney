import { describe, expect, it } from "vitest"
import { DEFAULT_FEEDBACK, parseFeedbackPreferences } from "./preferences"

describe("parseFeedbackPreferences", () => {
  it("keeps what is valid and replaces the rest with defaults", () => {
    expect(parseFeedbackPreferences('{"motion":"minimal","sound":"loud"}')).toEqual({
      ...DEFAULT_FEEDBACK,
      motion: "minimal",
    })
  })

  it("survives garbage", () => {
    expect(parseFeedbackPreferences("{")).toEqual(DEFAULT_FEEDBACK)
    expect(parseFeedbackPreferences(null)).toEqual(DEFAULT_FEEDBACK)
  })
})
