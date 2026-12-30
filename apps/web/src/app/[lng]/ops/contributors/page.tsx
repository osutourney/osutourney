"use client"

import { useOpsContributorsPage } from "@/features/ops/use-ops-contributors-page"
import { OpsContributorsView } from "@/features/ops/ops-contributors-view"

export default function OpsContributorsPage() {
  const model = useOpsContributorsPage()

  return <OpsContributorsView model={model} />
}
