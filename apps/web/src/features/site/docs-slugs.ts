/** Public docs index slugs (article stubs until CMS ships). */
export const DOCS_SLUGS = [
  "getting-started",
  "discord-bot",
  "portal",
  "billing",
] as const

export type DocsSlug = (typeof DOCS_SLUGS)[number]

export function isDocsSlug(slug: string): slug is DocsSlug {
  return (DOCS_SLUGS as readonly string[]).includes(slug)
}