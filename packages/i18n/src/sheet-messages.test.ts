import { describe, expect, it } from "vitest"
import { SHEET_NAMESPACES, sheetMessages } from "./sheet-messages"

const keysOf = (node: unknown, path = ""): string[] =>
  node && typeof node === "object"
    ? Object.entries(node).flatMap(([key, value]) => keysOf(value, path ? `${path}.${key}` : key))
    : [path]

describe("sheetMessages", () => {
  it("carries the same keys in both locales, only of the sheet namespaces", () => {
    const es = sheetMessages("es")
    expect(Object.keys(es)).toEqual([...SHEET_NAMESPACES])
    expect(keysOf(es).sort()).toEqual(keysOf(sheetMessages("en")).sort())
  })

  it("translates, with Spanish for an unknown locale", () => {
    const label = (lng: string) => (sheetMessages(lng).edition as Record<string, string>).scheduleFinished
    expect(label("es")).toBe("Finalizados")
    expect(label("en")).toBe("Finished")
    expect(label("fr")).toBe("Finalizados")
  })
})
