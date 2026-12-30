import type { BbxEditionContext } from "@osutourney/contracts/bbx-context"
import type { SiteSheetDto } from "@osutourney/contracts/site-templates"
import { renderSheet } from "@/features/site-pages/bbx-render"
import { bbxMessages, contextLanguage } from "@/features/site-pages/bbx-sheet"
import { serverApiGet } from "@/lib/server-api"
import { readSidebarMenu, type SidebarMenuGroup } from "@/lib/sidebar-sheet"

/** Server side. `null` when it cannot be read (a draft, an API error): the shell has its own menu. */
export async function loadSidebarMenu(lng: string, editionId: string): Promise<SidebarMenuGroup[] | null> {
  const id = encodeURIComponent(editionId)
  try {
    const [sheet, context] = await Promise.all([
      serverApiGet<SiteSheetDto>(`/site/editions/${id}/sheets/sidebar`, { revalidate: false }),
      serverApiGet<BbxEditionContext>(`/bbx/editions/${id}/context?view=sidebar&lng=${lng === "en" ? "en" : "es"}`, {
        revalidate: false,
      }),
    ])
    const menu = readSidebarMenu(renderSheet(sheet.source, context, bbxMessages(contextLanguage(context, lng))))
    return menu.length > 0 ? menu : null
  } catch {
    return null
  }
}
