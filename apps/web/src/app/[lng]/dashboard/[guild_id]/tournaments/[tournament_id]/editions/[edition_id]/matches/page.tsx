"use client"

import "@/features/site/portal-cards.css"
import { useMatchesPage } from "@/features/matches/use-matches-page"
import { MatchesView } from "@/features/matches/matches-view"

export default function MatchesPage() {
  const model = useMatchesPage()

  return <MatchesView model={model} />
}
