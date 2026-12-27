import type { Metadata } from "next"
import type { ReactNode } from "react"
import { DashboardLayoutClient } from "./dashboard-layout-client"
import { noIndexRobots } from "@/lib/site-seo"

export const metadata: Metadata = {
  robots: noIndexRobots,
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <DashboardLayoutClient>{children}</DashboardLayoutClient>
}
