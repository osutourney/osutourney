import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { editionPageMetadata, tournamentLanguage } from "@/lib/site-seo"
import { EditionDraftClient } from "./draft-client"

type Params = { lng: string; tournament_id: string; edition_id: string }

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { lng, tournament_id, edition_id } = await params
  const language = await tournamentLanguage(tournament_id, lng)
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: t(language.lng, "edition.captainDraft"),
    pathSuffix: "/draft",
    description: t(language.lng, "teamDraft.description"),
  })
}

export default async function EditionDraftPage({
  params,
  searchParams,
}: {
  params: Promise<Params>
  searchParams: Promise<{ draft?: string | string[] }>
}) {
  const { edition_id } = await params
  const { draft } = await searchParams
  return <EditionDraftClient editionId={edition_id} initialDraft={typeof draft === "string" ? draft : null} />
}
