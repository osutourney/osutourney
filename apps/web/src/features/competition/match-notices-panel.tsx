"use client"

import type { MatchAnnouncementView, MatchNotice } from "@osutourney/contracts/match-announcement"
import { LoadingState, MatchNotices, Text } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { apiGet, apiSend } from "@/lib/api"

const COOLDOWN_MS = 60_000

const pathOf = (matchId: string) => `/dashboard/competition/matches/${matchId}/announcements`

const justAsked = (view: MatchAnnouncementView) =>
  view.state?.status !== "failed" && Date.now() - Date.parse(view.state?.requestedAt ?? "") < COOLDOWN_MS

/** The bot notices of a match: copy them, or have the bot post them in their channel. */
export function MatchNoticesPanel({ matchId }: { matchId: string }) {
  const { t, lng } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const key = ["match-announcements", matchId]
  const notices = useQuery({
    queryKey: key,
    queryFn: () => apiGet<MatchAnnouncementView[]>(pathOf(matchId)),
    enabled: Boolean(matchId),
    refetchInterval: (query) => (query.state.data?.some((view) => view.state?.status === "queued") ? 3_000 : 15_000),
  })
  const send = useMutation({
    mutationFn: (notice: MatchNotice) => apiSend(`${pathOf(matchId)}/${notice}`, "POST", {}),
    onSuccess: () => notify.success(t("dashboard:matchNotices.queuedToast")),
    onError: (error) => notify.error(error),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })

  if (!matchId) return null
  if (notices.isLoading) return <LoadingState />
  if (!notices.data) return <Text muted>{t("dashboard:matchNotices.loadError")}</Text>

  const statusOf = (view: MatchAnnouncementView) => {
    if (!view.state) return undefined
    const at = view.state.sentAt ? new Date(view.state.sentAt).toLocaleString(lng) : ""
    return t(`dashboard:matchNotices.status.${view.state.status}`, { at, error: view.state.error ?? "" })
  }

  const blockedOf = (view: MatchAnnouncementView) => {
    if (view.blocked) return t(`dashboard:matchNotices.blocked.${view.blocked}`)
    return justAsked(view) ? t("dashboard:matchNotices.cooldown") : undefined
  }

  return (
    <MatchNotices
      labels={{
        title: t("dashboard:matchNotices.title"),
        copy: t("dashboard:matchNotices.copy"),
        copied: t("dashboard:matchNotices.copied"),
        send: t("dashboard:matchNotices.send"),
        preview: t("dashboard:matchNotices.preview"),
      }}
      onCopyError={(error) => notify.error(error)}
      onSend={(notice) => send.mutate(notice as MatchNotice)}
      items={notices.data.map((view) => ({
        key: view.notice,
        title: t(`dashboard:messageTemplates.type.${view.notice}`),
        text: view.text,
        blocked: blockedOf(view),
        status: statusOf(view),
        failed: view.state?.status === "failed",
        sending: send.isPending && send.variables === view.notice,
      }))}
    />
  )
}
