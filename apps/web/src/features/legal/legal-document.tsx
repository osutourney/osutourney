import { PageHeader, Stack, Text } from "@osutourney/ui"
import { t } from "@osutourney/i18n"
import { SiteContent } from "@/components/site-content"
import type { LegalDoc } from "./content"
import "@/components/shells/shell.css"

export function LegalDocument({ doc, lng }: { doc: LegalDoc; lng: string }) {
  return (
    <SiteContent as="main">
    <Stack spacing="loose" className="legal-doc">
      <PageHeader title={doc.title} description={doc.summary} />
      <Text muted>
        {t(lng, "legal.lastUpdated")}: {doc.updated}
      </Text>
      {doc.sections.map((section) => (
        <Stack key={section.heading} spacing="tight" className="legal-doc__section">
          <Text style={{ fontWeight: 600, fontSize: "1.05rem" }}>{section.heading}</Text>
          {section.paragraphs.map((p) => (
            <Text key={p.slice(0, 48)} muted>
              {p}
            </Text>
          ))}
        </Stack>
      ))}
    </Stack>
    </SiteContent>
  )
}
