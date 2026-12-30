"use client"

import { useMappoolDetailPage } from "@/features/mappool/use-mappool-detail-page"
import { MappoolDetailView } from "@/features/mappool/mappool-detail-view"

export default function MappoolDetailPage() {
  const model = useMappoolDetailPage()

  return <MappoolDetailView model={model} />
}
