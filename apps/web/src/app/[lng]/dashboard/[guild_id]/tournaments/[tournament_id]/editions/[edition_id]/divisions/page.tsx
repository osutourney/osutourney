"use client"

import { useDivisionsPage } from "@/features/divisions/use-divisions-page"
import { DivisionsView } from "@/features/divisions/divisions-view"

/** Divisions overview: create, see counts and open one to place its players and teams. */
export default function DivisionsPage() {
  const model = useDivisionsPage()

  return <DivisionsView model={model} />
}
