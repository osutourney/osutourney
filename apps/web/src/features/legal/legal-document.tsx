import { PageHeader, Stack, Text } from "@osutourney/ui"
import { t } from "@osutourney/i18n"
import Link from "next/link"
import { Fragment } from "react"
import { SiteContent } from "@/components/site-content"
import { getLegalDoc, type LegalDoc } from "./content"
import "@/components/shells/shell.css"
import "./legal.css"

const PAGES: LegalDoc["id"][] = ["terms", "privacy", "cookies", "refunds", "license"]

/** Plain prose with its URLs clickable and `names` shown as code. */
function Prose({ text }: { text: string }) {
  return text.split(/(https:\/\/[^\s)]+|`[^`]+`)/).map((part, index) => {
    if (part.startsWith("https://")) {
      return (
        <a key={index} href={part} target="_blank" rel="noreferrer">
          {part}
        </a>
      )
    }
    if (part.startsWith("`")) return <code key={index}>{part.slice(1, -1)}</code>
    return <Fragment key={index}>{part}</Fragment>
  })
}

export function LegalDocument({ doc, lng }: { doc: LegalDoc; lng: string }) {
  return (
    <SiteContent as="main">
      <Stack spacing="loose" className="legal-doc" data-accent="violet">
        <nav className="legal-doc__tabs" aria-label="Legal">
          {PAGES.map((id) => (
            <Link key={id} href={`/${lng}/${id}`} aria-current={id === doc.id ? "page" : undefined}>
              {getLegalDoc(id, lng).title}
            </Link>
          ))}
        </nav>
        <PageHeader kicker="Legal" title={doc.title} description={doc.summary} />
        <Text muted>
          {t(lng, "legal.lastUpdated")}: {doc.updated}
        </Text>
        {doc.sections.map((section) => (
          <section key={section.heading} className="legal-doc__section">
            <h2>{section.heading}</h2>
            {section.paragraphs.map((p) => (
              <Text key={p.slice(0, 48)} muted>
                <Prose text={p} />
              </Text>
            ))}
          </section>
        ))}
      </Stack>
    </SiteContent>
  )
}
