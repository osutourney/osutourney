import type { Metadata } from "next"
import type { ReactNode } from "react"
import { OpsLayoutClient } from "./ops-layout-client"
import { noIndexRobots } from "@/lib/site-seo"

export const metadata: Metadata = {
  robots: noIndexRobots,
}

export default function OpsLayout({ children }: { children: ReactNode }) {
  return <OpsLayoutClient>{children}</OpsLayoutClient>
}
