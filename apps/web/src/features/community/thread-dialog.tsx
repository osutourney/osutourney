"use client"

import type { CommentView, CommunitySubject } from "@osutourney/contracts"
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
  EntityAvatar,
  LoadingState,
  Stack,
  Text,
  Textarea,
} from "@osutourney/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { deleteComment, getThread, hideComment, postComment, voteComment } from "@/features/community/api"
import { VoteButtons } from "@/features/community/vote-buttons"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useAuth } from "@/features/auth/auth-provider"
import { formatDateTime } from "@/lib/format-date"
import "./thread.css"

/** Discussion of any subject: comments, answers and votes. */
export function ThreadDialog({
  subject,
  title,
  onClose,
}: {
  /** `null` keeps it closed. */
  subject: CommunitySubject | null
  title: string
  onClose: () => void
}) {
  return (
    <Dialog open={subject !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {subject ? <Thread subject={subject} /> : null}
      </DialogContent>
    </Dialog>
  )
}

export function Thread({ subject }: { subject: CommunitySubject }) {
  const { t, lng } = useSiteI18n()
  const { user } = useAuth()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const queryKey = ["thread", subject.type, subject.key]
  const thread = useQuery({ queryKey, queryFn: () => getThread(subject) })
  const [draft, setDraft] = useState("")
  const [answering, setAnswering] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [stars, setStars] = useState(0)

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    try {
      await action()
      await qc.invalidateQueries({ queryKey })
      await qc.invalidateQueries({ queryKey: ["community-overview"] })
      return true
    } catch (error) {
      notify.error(error)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function send() {
    const body = draft.trim()
    if (!body) return
    const rating = thread.data?.reviews && answering == null && stars ? stars : undefined
    if (await run(() => postComment(subject, { body, parent_id: answering ?? undefined, rating }))) {
      setStars(0)
      setDraft("")
      setAnswering(null)
    }
  }

  async function remove(comment: CommentView) {
    const ok = await feedback.confirm({ title: t("common:community.deleteComment"), destructive: true })
    if (ok) await run(() => deleteComment(comment.id))
  }

  if (thread.isLoading) return <LoadingState />
  if (!thread.data) return <EmptyState title={t("common:community.unavailable")} />

  const { comments, can } = thread.data
  const answers = new Map<number | null, CommentView[]>()
  for (const comment of comments) {
    answers.set(comment.parent_id, [...(answers.get(comment.parent_id) ?? []), comment])
  }

  const render = (comment: CommentView) => (
    <li key={comment.id} className="thread__comment">
      <Stack spacing="tight">
        <Stack row wrap spacing="tight" style={{ alignItems: "center" }}>
          {comment.author ? (
            <>
              <EntityAvatar size="sm" name={comment.author.username} src={comment.author.avatarUrl} />
              <Text style={{ fontWeight: 600 }}>{comment.author.username}</Text>
            </>
          ) : null}
          <Text muted>{formatDateTime(comment.createdAt, { locale: lng })}</Text>
          {comment.editedAt ? <Text muted>{t("common:community.edited")}</Text> : null}
          {comment.hidden ? <Text muted>{t("common:community.hidden")}</Text> : null}
          {comment.rating != null ? <Text>{"★".repeat(comment.rating)}{"☆".repeat(5 - comment.rating)}</Text> : null}
        </Stack>
        {comment.body == null ? (
          <Text muted>{t(comment.deleted ? "common:community.deleted" : "common:community.hidden")}</Text>
        ) : (
          <Text className="thread__body">{comment.body}</Text>
        )}
        {comment.deleted ? null : (
          <Stack row wrap spacing="tight" style={{ alignItems: "center" }}>
            {comment.body != null && !comment.hidden ? (
              <VoteButtons
                votes={comment.votes}
                disabled={busy || !can.write}
                onVote={(value) => void run(() => voteComment(comment.id, value))}
              />
            ) : null}
            {can.write ? (
              <Button size="sm" variant="ghost" onClick={() => setAnswering(comment.id)}>
                {t("common:community.reply")}
              </Button>
            ) : null}
            {can.moderate ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => void run(() => hideComment(comment.id, !comment.hidden))}
              >
                {t(comment.hidden ? "common:community.show" : "common:community.hide")}
              </Button>
            ) : null}
            {can.moderate || (comment.author && String(comment.author.id) === String(user?.id)) ? (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(comment)}>
                {t("common:community.delete")}
              </Button>
            ) : null}
          </Stack>
        )}
      </Stack>
      {answers.has(comment.id) ? <ul className="thread">{answers.get(comment.id)!.map(render)}</ul> : null}
    </li>
  )

  const answered = comments.find((comment) => comment.id === answering)

  return (
    <Stack spacing="loose">
      {thread.data.reviews && thread.data.rating.average != null ? (
        <Text>
          ★ {thread.data.rating.average.toFixed(2)} ·{" "}
          {t("common:community.reviewCount", { count: thread.data.rating.count })}
        </Text>
      ) : null}
      {comments.length ? (
        <ul className="thread">{(answers.get(null) ?? []).map(render)}</ul>
      ) : (
        <EmptyState title={t("common:community.empty")} />
      )}
      {can.write ? (
        <Stack spacing="tight">
          {answered ? (
            <Stack row spacing="tight" style={{ alignItems: "center" }}>
              <Text muted>{t("common:community.replyingTo", { name: answered.author?.username ?? "—" })}</Text>
              <Button size="sm" variant="ghost" onClick={() => setAnswering(null)}>
                {t("common:community.cancel")}
              </Button>
            </Stack>
          ) : null}
          {thread.data.reviews && !answered ? (
            <Stack row spacing="tight" style={{ alignItems: "center" }}>
              {[1, 2, 3, 4, 5].map((value) => (
                <Button
                  key={value}
                  size="sm"
                  variant="ghost"
                  aria-pressed={stars === value}
                  aria-label={t("common:community.stars", { count: value })}
                  onClick={() => setStars(stars === value ? 0 : value)}
                >
                  {value <= stars ? "★" : "☆"}
                </Button>
              ))}
              <Text muted>{t("common:community.reviewHint")}</Text>
            </Stack>
          ) : null}
          <Textarea
            aria-label={t("common:community.write")}
            placeholder={t("common:community.write")}
            maxLength={4000}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div>
            <Button disabled={busy || !draft.trim()} onClick={() => void send()}>
              {t("common:community.send")}
            </Button>
          </div>
        </Stack>
      ) : null}
    </Stack>
  )
}
