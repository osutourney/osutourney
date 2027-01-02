import type { MatchAnnouncementView, MatchNotice } from "@osutourney/contracts/match-announcement"
import { MatchNotices } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { RefereeRemoteClient } from "../../lib/remote-api"
import type { RefereeMessageKey } from "../../lib/i18n"
import { useLocalResults, type LocalResultsInput } from "./use-local-results"

const COOLDOWN_MS = 60_000

const TITLES: Record<MatchNotice, RefereeMessageKey> = {
  match_results: "noticeTitle_match_results",
  match_ping: "noticeTitle_match_ping",
  stream_started: "noticeTitle_stream_started",
}

type Props = { t: (key: RefereeMessageKey) => string; editionId: string }

const labelsOf = (t: Props["t"]) => ({
  title: t("noticesTitle"),
  copy: t("noticesCopy"),
  copied: t("copied"),
  send: t("noticesSend"),
  preview: t("noticesPreview"),
})

const justAsked = (view: MatchAnnouncementView) =>
  view.state?.status !== "failed" && Date.now() - Date.parse(view.state?.requestedAt ?? "") < COOLDOWN_MS

/** The bot notices of an online match: copy them, or have the bot post them. */
export function RemoteMatchNotices({ t, remote, matchId }: Props & { remote: RefereeRemoteClient; matchId: string }) {
  const qc = useQueryClient()
  const key = ["match-announcements", matchId]
  const notices = useQuery({
    queryKey: key,
    queryFn: () => remote.getMatchAnnouncements!(matchId),
    enabled: Boolean(matchId && remote.getMatchAnnouncements),
    refetchInterval: (query) => (query.state.data?.some((view) => view.state?.status === "queued") ? 3_000 : 15_000),
  })
  const send = useMutation({
    mutationFn: (notice: MatchNotice) => remote.sendMatchAnnouncement!(matchId, notice),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })

  const statusOf = (view: MatchAnnouncementView) => {
    if (send.isError && send.variables === view.notice) {
      return { status: send.error instanceof Error ? send.error.message : String(send.error), failed: true }
    }
    if (!view.state) return {}
    const at = view.state.sentAt ? new Date(view.state.sentAt).toLocaleString(t("localeCode")) : ""
    return {
      status: t(`noticeStatus_${view.state.status}`).replace("{at}", at).replace("{error}", view.state.error ?? ""),
      failed: view.state.status === "failed",
    }
  }

  const blockedOf = (view: MatchAnnouncementView) => {
    if (view.blocked) return t(`noticeBlocked_${view.blocked}`)
    return justAsked(view) ? t("noticeCooldown") : undefined
  }

  if (!matchId) return null
  if (notices.isError) return <p className="match-notices__note">{t("noticesLoadError")}</p>
  if (!notices.data) return null

  return (
    <MatchNotices
      labels={labelsOf(t)}
      onSend={(notice) => send.mutate(notice as MatchNotice)}
      items={notices.data.map((view) => ({
        key: view.notice,
        title: t(TITLES[view.notice]),
        text: view.text,
        blocked: blockedOf(view),
        sending: send.isPending && send.variables === view.notice,
        ...statusOf(view),
      }))}
    />
  )
}

/** A local edition has no bot: its results message is only copied, in this device's format. */
export function LocalMatchNotices({ t, editionId, input }: Props & { input: LocalResultsInput }) {
  const results = useLocalResults({ t, editionId, input })
  return (
    <>
      <MatchNotices
        labels={labelsOf(t)}
        items={[{
          key: "match_results",
          title: t("noticeTitle_match_results"),
          text: results.text,
          blocked: results.tooLong ? t("resultsTooLong") : undefined,
        }]}
      />
      {results.editor}
    </>
  )
}
