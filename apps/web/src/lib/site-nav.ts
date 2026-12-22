import { enabledEditionSections, type EditionModules, type SitePageDto } from "@osutourney/contracts"

export type SiteNavItem =
  | { kind: "static"; key: string; href: string; labelKey: string }
  | { kind: "custom"; key: string; href: string; title: string }

/** Public edition nav: the static sections that are enabled, then the published custom pages. */
export function editionNavItems(
  base: string,
  modules: EditionModules,
  customPages: readonly SitePageDto[],
): SiteNavItem[] {
  const sections: SiteNavItem[] = enabledEditionSections(modules)
    .map((section) => ({
      kind: "static",
      key: section.key,
      href: section.segment ? `${base}/${section.segment}` : base,
      labelKey: section.labelKey,
    }))
  const custom: SiteNavItem[] = customPages
    .filter((page) => !page.viewKey && page.published)
    .map((page) => ({
      kind: "custom",
      key: `page:${page.slug}`,
      href: `${base}/pages/${encodeURIComponent(page.slug)}`,
      title: page.title,
    }))
  return [...sections, ...custom]
}
