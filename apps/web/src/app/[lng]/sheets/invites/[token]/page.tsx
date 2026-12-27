"use client"

import { Button, EmptyState, PageHeader, Stack } from "@osutourney/ui"
import { useMutation } from "@tanstack/react-query"
import { useParams, useRouter } from "next/navigation"
import { RequireAuth } from "@/features/auth/require-auth"
import { acceptWorkspaceOpenToken } from "@/features/sheets/api"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export default function SheetInvitePage() {
  const { lng, token } = useParams<{ lng: string; token: string }>()
  const { t } = useSiteI18n(lng)
  const router = useRouter()
  const notify = useNotify()
  const accept = useMutation({
    mutationFn: () => acceptWorkspaceOpenToken(token),
    onSuccess: () => {
      notify.success(t("dashboard:sheets.inviteAccepted"))
      router.push(`/${lng}/my-teams`)
    },
    onError: (e) => notify.error(e),
  })

  return (
    <RequireAuth>
      <Stack spacing="loose">
        <PageHeader title={t("dashboard:sheets.inviteTitle")} />
        <EmptyState
          title={t("dashboard:sheets.joinWorkspace")}
          description={t("dashboard:sheets.joinWorkspaceHint")}
        >
          <Button onClick={() => accept.mutate()} loading={accept.isPending}>
            {t("dashboard:sheets.acceptInvite")}
          </Button>
        </EmptyState>
      </Stack>
    </RequireAuth>
  )
}
