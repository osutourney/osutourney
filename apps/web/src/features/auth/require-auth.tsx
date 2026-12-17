"use client"

import { Button, Stack, Text } from "@osutourney/ui"
import type { ReactNode } from "react"
import { RouteLoading } from "@/components/feedback/route-loading"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useAuth } from "./auth-provider"
import "./require-auth.css"

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading, login } = useAuth()
  const { t } = useSiteI18n()

  if (loading) {
    return (
      <RouteLoading
        compact
        brand={t("common:brand")}
        label={t("auth:checkingSession")}
      />
    )
  }

  if (!user) {
    return (
      <div className="require-auth">
        <p className="require-auth__brand">{t("common:brand")}</p>
        <Stack spacing="tight" className="require-auth__body">
          <Text className="require-auth__title">{t("auth:signInRequired")}</Text>
          <Text muted>{t("auth:signInHint")}</Text>
          <Button onClick={() => login()}>{t("auth:login")}</Button>
        </Stack>
      </div>
    )
  }

  return children
}
