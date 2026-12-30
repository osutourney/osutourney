/** Public docs articles and their sections; the text is in `site.json` (`docs.articles`). */
export const DOCS_SECTIONS = {
  "getting-started": ["account", "create", "edition", "stages"],
  "discord-bot": ["link", "players", "staff"],
  "portal": ["brand", "pages", "domain"],
  "billing": ["free", "credits", "when"],
  "seeding": ["common", "score", "placements", "percent", "z", "zipf", "versions"],
} as const

export type DocsSlug = keyof typeof DOCS_SECTIONS

export const DOCS_SLUGS = Object.keys(DOCS_SECTIONS) as DocsSlug[]

export function isDocsSlug(slug: string): slug is DocsSlug {
  return DOCS_SLUGS.includes(slug as DocsSlug)
}
