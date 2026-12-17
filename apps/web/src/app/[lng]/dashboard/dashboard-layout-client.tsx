"use client"

import { DashboardShell } from "@/components/shells/dashboard-shell"
import { RequireAuth } from "@/features/auth/require-auth"
import { useParams } from "next/navigation"
import { Suspense, type ReactNode } from "react"

export function DashboardLayoutClient({ children }: { children: ReactNode }) {
  const { lng, guild_id } = useParams<{ lng: string; guild_id?: string }>()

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
