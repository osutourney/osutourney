"use client"

import { useEditionSchedulingPage } from "@/features/scheduling/use-edition-scheduling-page"
import { EditionSchedulingView } from "@/features/scheduling/edition-scheduling-view"

export default function EditionSchedulingPage() {
  const model = useEditionSchedulingPage()

  return <EditionSchedulingView model={model} />
}
