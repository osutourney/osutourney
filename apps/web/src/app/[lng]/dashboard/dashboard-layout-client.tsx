"use client"

import "@osutourney/i18n/dashboard"
import { DashboardShell } from "@/components/shells/dashboard-shell"
import { useEditionAccess } from "@/features/dashboard/use-edition-access"
import { useEditionModules } from "@/features/dashboard/use-edition-modules"
import { RequireAuth } from "@/features/auth/require-auth"
import { useParams } from "next/navigation"
import { Suspense, type ReactNode } from "react"

export function DashboardLayoutClient({ children }: { children: ReactNode }) {
  const { lng, guild_id, tournament_id, edition_id } = useParams<{
    lng: string
    guild_id?: string
    tournament_id?: string
    edition_id?: string
  }>()
  // Start with the session check, not after it: the shell and the role gate wait for these.
  useEditionAccess(edition_id)
  useEditionModules(edition_id, tournament_id)

  return (
    <RequireAuth>
      <Suspense fallback={null}>
        {guild_id ? (
          <DashboardShell lng={lng}>{children}</DashboardShell>
        ) : (
          children
        )}
      </Suspense>
    </RequireAuth>
  )
}
