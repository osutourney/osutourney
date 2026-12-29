"use client"

import type { CommentView, CommunitySubject } from "@osutourney/contracts"
import { Button, EmptyState, EntityAvatar, LoadingState, Stack, Text, Textarea } from "@osutourney/ui"
import { IconArrowBackUp, IconLogin2, IconMessageCircle, IconSend, IconTrash, IconX } from "@tabler/icons-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { IconAction } from "@/components/icon-action"
import { useNotify } from "@/components/notify/toast"
import { useAuth } from "@/features/auth/auth-provider"
import { deleteComment, getThread, postComment, voteComment } from "@/features/community/api"
import { RatingSummary, StarPicker, Stars } from "@/features/community/stars"
import { VoteButtons } from "@/features/community/vote-buttons"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { formatDateTime } from "@/lib/format-date"
import "./thread.css"

export const threadKey = (subject: CommunitySubject) => ["thread", subject.type, subject.key]

/** Discussion of any subject: comments or reviews, answers and votes. Only authors delete. */
export function Thread({ subject, summary = true }: { subject: CommunitySubject; summary?: boolean }) {
  const { t, lng } = useSiteI18n()
  const { user, login } = useAuth()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const queryKey = threadKey(subject)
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
      await qc.invalidateQueries({ queryKey: ["map-ratings"] })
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

  const { comments, can, reviews, rating } = thread.data
  const answers = new Map<number | null, CommentView[]>()
  for (const comment of comments) {
    answers.set(comment.parent_id, [...(answers.get(comment.parent_id) ?? []), comment])
  }

  const render = (comment: CommentView) => (
    <li key={comment.id} className="thread__comment">
      {comment.author
        ? <EntityAvatar size="sm" name={comment.author.username} src={comment.author.avatarUrl} />
        : <span className="thread__gone" aria-hidden><IconTrash size={14} /></span>}
      <div className="thread__main">
        {comment.author ? (
          <Stack row wrap spacing="tight" className="thread__head">
            <strong>{comment.author.username}</strong>
            {comment.rating != null ? <Stars value={comment.rating} /> : null}
            <Text as="span" muted className="thread__date">
              {formatDateTime(comment.createdAt, { locale: lng })}
              {comment.editedAt ? ` · ${t("common:community.edited")}` : ""}
            </Text>
          </Stack>
        ) : null}
        {comment.body == null
          ? <Text muted>{t("common:community.deleted")}</Text>
          : <Text className="thread__body">{comment.body}</Text>}
        {comment.deleted ? null : (
          <Stack row wrap spacing="tight" className="thread__actions">
            <VoteButtons
              compact
              votes={comment.votes}
              disabled={busy || !can.write}
              onVote={(value) => void run(() => voteComment(comment.id, value))}
            />
            {can.write ? (
              <IconAction label={t("common:community.reply")} onClick={() => setAnswering(comment.id)}>
                <IconArrowBackUp size={16} />
              </IconAction>
            ) : null}
            {comment.author && String(comment.author.id) === String(user?.id) ? (
              <IconAction label={t("common:community.delete")} disabled={busy} onClick={() => void remove(comment)}>
                <IconTrash size={16} />
              </IconAction>
            ) : null}
          </Stack>
        )}
        {answers.has(comment.id) ? <ul className="thread thread--answers">{answers.get(comment.id)!.map(render)}</ul> : null}
      </div>
    </li>
  )

  const answered = comments.find((comment) => comment.id === answering)

  return (
    <Stack spacing="loose">
      {summary && reviews ? <RatingSummary rating={rating} large /> : null}
      {can.write ? (
        <div className="thread__compose">
          {answered ? (
            <Stack row spacing="tight" className="thread__head">
              <IconArrowBackUp size={14} aria-hidden />
              <Text as="span" muted>{t("common:community.replyingTo", { name: answered.author?.username ?? "—" })}</Text>
              <IconAction label={t("common:community.cancel")} onClick={() => setAnswering(null)}>
                <IconX size={14} />
              </IconAction>
            </Stack>
          ) : null}
          {reviews && !answered ? <StarPicker value={stars} onChange={setStars} /> : null}
          <Textarea
            aria-label={t("common:community.write")}
            placeholder={t(reviews && !answered ? "common:community.writeReview" : "common:community.write")}
            maxLength={4000}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="thread__send">
            <Button size="sm" disabled={busy || !draft.trim()} onClick={() => void send()}>
              <IconSend size={14} aria-hidden />
              {t("common:community.send")}
            </Button>
          </div>
        </div>
      ) : !user ? (
        <div>
          <Button size="sm" variant="outline" onClick={() => login()}>
            <IconLogin2 size={14} aria-hidden />
            {t("common:community.signIn")}
          </Button>
        </div>
      ) : null}
      {comments.length ? (
        <ul className="thread">{[...(answers.get(null) ?? [])].reverse().map(render)}</ul>
      ) : (
        <EmptyState icon={<IconMessageCircle size={28} />} title={t("common:community.empty")} />
      )}
    </Stack>
  )
}
