import { enabledEditionSections, type EditionModules, type SitePageDto } from "@osutourney/contracts"

export type SiteNavItem =
  | { kind: "static"; key: string; href: string; labelKey: string }
  | { kind: "custom"; key: string; href: string; title: string }

/** Public edition nav: the enabled static sections, the captain draft, then the published custom pages. */
export function editionNavItems(
  base: string,
  modules: EditionModules,
  pages: readonly SitePageDto[],
  hasDraft = false,
): SiteNavItem[] {
  const sections: SiteNavItem[] = enabledEditionSections(modules, pages)
    .map((section) => ({
      kind: "static",
      key: section.key,
      href: section.segment ? `${base}/${section.segment}` : base,
      labelKey: section.labelKey,
    }))
  if (hasDraft) sections.push({ kind: "static", key: "draft", href: `${base}/draft`, labelKey: "edition.captainDraft" })
  const custom: SiteNavItem[] = pages
    .filter((page) => !page.viewKey && page.published)
    .map((page) => ({
      kind: "custom",
      key: `page:${page.slug}`,
      href: `${base}/pages/${encodeURIComponent(page.slug)}`,
      title: page.title,
    }))
  return [...sections, ...custom]
}
