import { notFound } from "next/navigation"
import { isSurfaceHidden } from "@/lib/hidden-surfaces"

export default function TournamentPortalEditorLayout({
  children,
}: {
  children: React.ReactNode
}) {
  if (isSurfaceHidden("portalEditor")) notFound()
  return children
}
