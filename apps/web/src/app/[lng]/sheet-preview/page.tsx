import type { Metadata } from "next"
import { SheetPreviewSurface } from "@/features/site-pages/sheet-preview-surface"
import { noIndexRobots } from "@/lib/site-seo"

export const metadata: Metadata = {
  robots: noIndexRobots,
}

/** Frame of the sheet editor's preview: the public surface, drawn with what the editor posts. */
export default async function SheetPreviewPage({ params }: { params: Promise<{ lng: string }> }) {
  const { lng } = await params
  return <SheetPreviewSurface lng={lng} />
}
