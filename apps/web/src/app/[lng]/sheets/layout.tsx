import { DashboardMessages } from "@/components/providers/dashboard-messages"
import { SectionShell } from "@/components/shells/section-shell"
import type { ReactNode } from "react"

export default function SheetsLayout({ children }: { children: ReactNode }) {
  return (
    <DashboardMessages>
      <SectionShell>{children}</SectionShell>
    </DashboardMessages>
  )
}