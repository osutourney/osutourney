"use client"

import "@/components/shells/shell.css"
import { useSheetDetailPage } from "@/features/sheets/use-sheet-detail-page"
import { SheetDetailView } from "@/features/sheets/sheet-detail-view"

export default function SheetDetailPage() {
  const model = useSheetDetailPage()

  return <SheetDetailView model={model} />
}
