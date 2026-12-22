import { describe, expect, it } from "vitest"
import { readTournamentLanguage } from "@/features/settings/config"
import { bbxMessages, resolveLabels } from "./bbx-sheet"

const t = bbxMessages("es")

describe("resolveLabels", () => {
  it("fills label and every …Label from its key", () => {
    expect(
      resolveLabels(
        {
          nav: [{ labelKey: "edition.schedule", label: null }],
          match: { statusLabelKey: "edition.statuses.match.ongoing", statusLabel: null },
          me: { screening: { closedLabelKey: "screening.notAppealable", closedLabel: null } },
        },
        t,
      ),
    ).toMatchObject({
      nav: [{ label: expect.any(String) }],
      match: { statusLabel: "En juego" },
      me: { screening: { closedLabel: expect.stringMatching(/\S/) } },
    })
  })

  it("keeps a label the context already has", () => {
    expect(resolveLabels({ statusLabelKey: null, statusLabel: "Under review" }, t).statusLabel).toBe("Under review")
    expect(resolveLabels({ labelKey: "edition.schedule", label: "Mine" }, t).label).toBe("Mine")
  })
})

describe("readTournamentLanguage", () => {
  it("is null when nobody chose a language, so the URL decides", () => {
    expect(readTournamentLanguage({})).toBeNull()
    expect(readTournamentLanguage(null)).toBeNull()
    expect(readTournamentLanguage({ language: "es" })).toBe("es")
  })
})
