"use client"

import { PageHeader, Stack, Text } from "@osutourney/ui"
import { IconBrandDiscord, IconCoin, IconRocket, IconTrophy, IconWorld } from "@tabler/icons-react"
import Link from "next/link"
import "./docs.css"
import { DOCS_SLUGS, type DocsSlug } from "@/features/site/docs-slugs"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

const LOOK: Record<DocsSlug, { icon: typeof IconRocket; accent: string }> = {
  "getting-started": { icon: IconRocket, accent: "sky" },
  "discord-bot": { icon: IconBrandDiscord, accent: "violet" },
  portal: { icon: IconWorld, accent: "teal" },
  billing: { icon: IconCoin, accent: "amber" },
  seeding: { icon: IconTrophy, accent: "rose" },
}

export function DocsClient() {
  const { lng, t } = useSiteI18n()

  return (
    <Stack spacing="loose">
      <PageHeader title={t("docs.title")} description={t("docs.description")} />

      <div className="docs-grid">
        {DOCS_SLUGS.map((slug) => {
          const { icon: Icon, accent } = LOOK[slug]
          return (
            <Link key={slug} className="docs-card" data-accent={accent} href={`/${lng}/docs/${slug}`}>
              <Icon size={24} aria-hidden />
              <strong>{t(`docs.articles.${slug}.title`)}</strong>
              <span>{t(`docs.articles.${slug}.summary`)}</span>
            </Link>
          )
        })}
      </div>

      <Text muted>{t("docs.repoHint")}</Text>
    </Stack>
  )
}