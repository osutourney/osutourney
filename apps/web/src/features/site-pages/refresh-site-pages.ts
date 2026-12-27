"use server"

import { revalidateTag } from "next/cache"
import type { SitePagesScope } from "./site-pages-api"

/**
 * Drops the cached custom pages of an edition (`fetchSiteEditionPage`, sitemap) so a published or
 * deleted page shows on the next visit instead of after the 60 s cache. View sheets are not cached.
 * Server actions are public endpoints: this one only takes a known scope and a numeric id, and
 * all it can do is make the next visit read the API again.
 */
export async function refreshSitePages(kind: SitePagesScope["kind"], id: string): Promise<void> {
  if ((kind !== "edition" && kind !== "tournament") || !/^\d{1,18}$/.test(id)) return
  revalidateTag(`${kind}:${id}:pages`)
}
