"use client"

import { Button, EmptyState, PageHeader, Stack, Toolbar } from "@osutourney/ui"
import { useMutation } from "@tanstack/react-query"
import { useParams, useRouter } from "next/navigation"
import { RequireAuth } from "@/features/auth/require-auth"
import { useAuth } from "@/features/auth/auth-provider"
import { answerWorkspaceInvite } from "@/features/sheets/api"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Personal invite to a team sheet: the link of the Discord message. */
export default function WorkspaceInvitePage() {
  const { lng, workspace_id } = useParams<{ lng: string; workspace_id: string }>()
  const { t } = useSiteI18n(lng)
  const { user } = useAuth()
  const router = useRouter()
  const notify = useNotify()
  const answer = useMutation({
    mutationFn: (choice: "accept" | "decline") => answerWorkspaceInvite(workspace_id, String(user?.id), choice),
    onSuccess: (_data, choice) => {
      notify.success(t(choice === "accept" ? "dashboard:sheets.inviteAccepted" : "dashboard:sheets.inviteDeclined"))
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
          <Toolbar>
            <Button disabled={!user || answer.isPending} onClick={() => answer.mutate("accept")}>
              {t("dashboard:sheets.acceptInvite")}
            </Button>
            <Button variant="outline" disabled={!user || answer.isPending} onClick={() => answer.mutate("decline")}>
              {t("dashboard:sheets.declineInvite")}
            </Button>
          </Toolbar>
        </EmptyState>
      </Stack>
    </RequireAuth>
  )
}
