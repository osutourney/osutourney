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
  if (modules.community) {
    sections.push({
      kind: "static",
      key: "community",
      href: base.replace(/\/editions\/(\d+)$/, "/community?edition=$1"),
      labelKey: "edition.community",
    })
  }
  return [...sections, ...customPageItems(base, pages)]
}

/** The published custom pages of an edition or a tournament, whose site is at `base`. */
export function customPageItems(base: string, pages: readonly SitePageDto[]) {
  return pages
    .filter((page) => !page.viewKey && page.published)
    .map((page) => ({
      kind: "custom" as const,
      key: `page:${page.slug}`,
      href: `${base}/pages/${encodeURIComponent(page.slug)}`,
      title: page.title,
    }))
}
