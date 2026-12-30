import { PageHeader, Panel, Stack, Text } from "@osutourney/ui"
import { t } from "@osutourney/i18n"
import Link from "next/link"
import { DOCS_SECTIONS, type DocsSlug } from "@/features/site/docs-slugs"

export function DocsArticle({ lng, slug }: { lng: string; slug: DocsSlug }) {
  const title = t(lng, `docs.articles.${slug}.title`)
  const summary = t(lng, `docs.articles.${slug}.summary`)

  return (
    <Stack spacing="loose">
      <PageHeader
        title={title}
        description={summary}
        actions={<Link href={`/${lng}/docs`}>{t(lng, "docs.backToIndex")}</Link>}
      />
      {DOCS_SECTIONS[slug].map((section) => (
        <Panel key={section} variant="elevated">
          <Panel.Header>
            <h2>{t(lng, `docs.articles.${slug}.sections.${section}.title`)}</h2>
          </Panel.Header>
          <Panel.Body>
            <Text>{t(lng, `docs.articles.${slug}.sections.${section}.body`)}</Text>
          </Panel.Body>
        </Panel>
      ))}
    </Stack>
  )
}