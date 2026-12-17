import { SectionShell } from "@/components/shells/section-shell"
import type { ReactNode } from "react"

export default function SheetsLayout({ children }: { children: ReactNode }) {
  return <SectionShell>{children}</SectionShell>
}