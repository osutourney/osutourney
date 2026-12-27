import * as bbx from "@bbxlang/html"
import { contextOrigin, drawSheet, resolveLabels, type BbxMessages } from "./bbx-sheet"

/** Renders a sheet with its context and the site catalog. Never throws (bbxlang recovers). */
export function renderSheet(
  source: string,
  context: Record<string, unknown> & { edition?: { href?: string }; tournament?: { href?: string } },
  t: BbxMessages,
): bbx.View {
  return drawSheet(bbx, source, { ...resolveLabels(context, t), t }, contextOrigin(context))
}
