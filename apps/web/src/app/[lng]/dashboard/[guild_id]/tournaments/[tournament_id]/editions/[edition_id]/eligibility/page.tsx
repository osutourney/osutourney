"use client"

import { useEligibilityPage } from "@/features/screening/use-eligibility-page"
import { EligibilityView } from "@/features/screening/eligibility-view"

export default function EligibilityPage() {
  const model = useEligibilityPage()

  return <EligibilityView model={model} />
}
