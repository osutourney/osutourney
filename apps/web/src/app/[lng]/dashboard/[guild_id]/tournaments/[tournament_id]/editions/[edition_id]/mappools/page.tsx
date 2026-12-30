"use client"

import { useMappoolsPage } from "@/features/mappool/use-mappools-page"
import { MappoolsView } from "@/features/mappool/mappools-view"

export default function MappoolsPage() {
  const model = useMappoolsPage()

  return <MappoolsView model={model} />
}
