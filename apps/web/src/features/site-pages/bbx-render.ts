import { siteComponents } from "@osutourney/site-templates"
import { render } from "bbxlang/render"
import { contextOrigin, localizeHrefs, resolveLabels, type BbxMessages } from "./bbx-sheet"

/** Renders a sheet with its context and the site catalog. Never throws (bbxlang recovers). */
export function renderSheet(
  source: string,
  context: Record<string, unknown> & { edition?: { href?: string }; tournament?: { href?: string } },
  t: BbxMessages,
): string {
  const data = { ...resolveLabels(context, t), t }
  const html = render(source, data, { components: siteComponents() })
  return localizeHrefs(html, contextOrigin(context))
}
