import { SITE_COMPONENTS_LIBRARY, type SiteSheetDto } from "@osutourney/contracts"
import { render } from "bbxlang/render"
import { contextOrigin, localizeHrefs, resolveLabels, type BbxMessages } from "./bbx-sheet"

/** Renders a sheet (with the `ot-*` library it uses) with its context and the site catalog. Never throws (bbxlang recovers). */
export function renderSheet(
  sheet: Pick<SiteSheetDto, "source" | "components">,
  context: Record<string, unknown> & { edition?: { href?: string }; tournament?: { href?: string } },
  t: BbxMessages,
): string {
  const data = { ...resolveLabels(context, t), t }
  const html = render(sheet.source, data, { components: { [SITE_COMPONENTS_LIBRARY]: sheet.components } })
  return localizeHrefs(html, contextOrigin(context))
}
