import { notFound } from "next/navigation"
import type { ReactNode } from "react"
import { isSurfaceHidden } from "@/lib/hidden-surfaces"

export default function PortalEditorLayout({ children }: { children: ReactNode }) {
  if (isSurfaceHidden("portalEditor")) notFound()
  return children
}
