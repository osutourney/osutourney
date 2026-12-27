"use client"

import { PageHeader, Panel, Stack, Text } from "@osutourney/ui"
import Link from "next/link"
import { DOCS_SLUGS } from "@/features/site/docs-slugs"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export function DocsClient() {
  const { lng, t } = useSiteI18n()

  return (
    <Stack spacing="loose">
      <PageHeader title={t("docs.title")} description={t("docs.description")} />

      <Panel variant="elevated">
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>{t("docs.articlesTitle")}</Text>
        </Panel.Header>
        <Panel.Body>
        <Stack spacing="tight">
          {DOCS_SLUGS.map((slug) => (
            <Stack key={slug} spacing="tight">
              <Link href={`/${lng}/docs/${slug}`}>
                <Text style={{ fontWeight: 600 }}>{t(`docs.articles.${slug}.title`)}</Text>
              </Link>
              <Text muted>{t(`docs.articles.${slug}.summary`)}</Text>
            </Stack>
          ))}
        </Stack>
        </Panel.Body>
      </Panel>

      <Text muted>{t("docs.repoHint")}</Text>
    </Stack>
  )
}