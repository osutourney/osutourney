"use client"

import "@osutourney/i18n/dashboard"
import { OpsShell } from "@/components/shells/ops-shell"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { Text } from "@osutourney/ui"
import { useParams } from "next/navigation"
import { Suspense } from "react"
import { useQuery } from "@tanstack/react-query"
import { RequireAuth } from "@/features/auth/require-auth"
import { getOpsMe } from "@/features/ops/api"
import "@/components/shells/shell.css"

export function OpsLayoutClient({ children }: { children: React.ReactNode }) {
  const { lng } = useParams<{ lng: string }>()
  const { t } = useSiteI18n(lng)
  const me = useQuery({ queryKey: ["ops-me"], queryFn: getOpsMe })

  return (
    <RequireAuth>
      {me.isError ? (
        <Text>{t("dashboard:ops.accessDenied")}</Text>
      ) : (
        <OpsShell lng={lng}>
          <div className="ops-page-dense">
            <Suspense fallback={null}>{children}</Suspense>
          </div>
        </OpsShell>
      )}
    </RequireAuth>
  )
}
