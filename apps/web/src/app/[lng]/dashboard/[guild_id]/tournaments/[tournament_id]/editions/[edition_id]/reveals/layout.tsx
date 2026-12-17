import { notFound } from "next/navigation"
import type { ReactNode } from "react"
import { isSurfaceHidden } from "@/lib/hidden-surfaces"

export default function RevealsLayout({ children }: { children: ReactNode }) {
  if (isSurfaceHidden("reveals")) notFound()
  return children
}
