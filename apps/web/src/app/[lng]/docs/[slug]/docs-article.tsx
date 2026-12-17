import { PageHeader, Panel, Stack, Text } from "@osutourney/ui"
import { t } from "@osutourney/i18n"
import Link from "next/link"
import type { DocsSlug } from "@/features/site/docs-slugs"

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
      <Panel variant="elevated">
        <Panel.Body>
          <Text muted>{t(lng, "docs.stubBody")}</Text>
        </Panel.Body>
      </Panel>
    </Stack>
  )
}