"use client"

import { Button, Stack, Text } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useParams, usePathname } from "next/navigation"
import type { ReactNode } from "react"
import { getStagingStatus } from "@/features/site/api"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Always reachable while staging is on (legal + staging UX). */
const PUBLIC_WHEN_GATED = [
  "/staging-gate",
  "/staging-blocked",
  "/terms",
  "/privacy",
  "/cookies",
  "/refunds",
]

/**
 * Staging access gate.
 *
 * Critical for SEO/SSR: while status/auth are still loading, render children
 * (optimistic open). Only block after we know staging is enabled and the
 * visitor is not allowed. Never replace the whole public page with
 * "Checking access…" on first paint.
 */
export function StagingGate({ children }: { children: ReactNode }) {
  const { lng } = useParams<{ lng: string }>()
  const { t } = useSiteI18n(lng)
  const pathname = usePathname()
  const { user, login, loading: authLoading } = useAuth()
  const status = useQuery({
    queryKey: ["staging-status"],
    queryFn: getStagingStatus,
    retry: false,
    staleTime: 60_000,
  })

  const pathWithoutLocale = pathname.replace(new RegExp(`^/${lng}`), "") || "/"
  const allowlisted = PUBLIC_WHEN_GATED.some(
    (p) => pathWithoutLocale === p || pathWithoutLocale.startsWith(`${p}/`),
  )

  // Optimistic open while hydrating — keeps SSR HTML for crawlers and LCP.
  if (status.isLoading || status.isPending) return children
  if (status.isError) return children

  const enabled = Boolean(status.data?.enabled)
  if (!enabled || allowlisted) return children

  // Staging on: wait for auth only when we actually need membership.
  if (authLoading) {
    return (
      <Stack spacing="loose" className="staging-gate staging-gate--pending">
        <Text muted>{t("dashboard:staging.checkingAccess")}</Text>
      </Stack>
    )
  }

  if (status.data && "allowed" in status.data && status.data.allowed === false) {
    return (
      <Stack spacing="loose" className="staging-gate">
        <Text>{t("dashboard:staging.accessRequired")}</Text>
        {!user ? (
          <Button onClick={() => login()}>{t("dashboard:staging.logIn")}</Button>
        ) : (
          <Button render={<Link href={`/${lng}/staging-blocked`} />}>
            {t("dashboard:staging.whyBlocked")}
          </Button>
        )}
      </Stack>
    )
  }

  if (enabled && !user && status.data?.allowed !== true) {
    return (
      <Stack spacing="loose" className="staging-gate">
        <Text>{t("dashboard:staging.signedInRequired")}</Text>
        <Button onClick={() => login()}>{t("dashboard:staging.logInDiscord")}</Button>
        <Button variant="outline" render={<Link href={`/${lng}/staging-gate`} />}>
          {t("dashboard:staging.checkStatus")}
        </Button>
      </Stack>
    )
  }

  return children
}
