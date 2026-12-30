"use client"

import { useBracketPage } from "@/features/competition/use-bracket-page"
import { BracketView } from "@/features/competition/bracket-view"

export default function BracketPage() {
  const model = useBracketPage()

  return <BracketView model={model} />
}
