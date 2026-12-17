import type { Metadata } from "next"
import type { ReactNode } from "react"
import { noIndexRobots } from "@/lib/site-seo"

export const metadata: Metadata = {
  robots: noIndexRobots,
}

export default function BillingLayout({ children }: { children: ReactNode }) {
  return children
}
