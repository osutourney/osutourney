"use client"

import type { CommentView, CommunitySubject } from '@osutourney/contracts/community';
import { Button, EmptyState, EntityAvatar, LoadingState, Stack, Text, Textarea } from "@osutourney/ui"
import {
  IconArrowBackUp,
  IconCheck,
  IconLogin2,
  IconMessageCircle,
  IconPencil,
  IconSend,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { type ReactNode, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { IconAction } from "@/components/icon-action"
import { useNotify } from "@/components/notify/toast"
import { useAuth } from "@/features/auth/auth-provider"
import { deleteComment, editComment, getThread, postComment, voteComment } from "@/features/community/api"
import { RatingSummary, StarPicker, Stars } from "@/features/community/stars"
import { VoteButtons } from "@/features/community/vote-buttons"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { formatDateTime } from "@/lib/format-date"
import "./thread.css"

export const threadKey = (subject: CommunitySubject) => ["thread", subject.type, subject.key]

/** Text and, on reviews, stars: the same box to write, answer and edit. */
function Composer({
  initialBody = "",
  initialStars = 0,
  withStars,
  placeholder,
  submitLabel,
  submitIcon,
  busy,
  autoFocus,
  onSubmit,
  onCancel,
}: {
  initialBody?: string
  initialStars?: number
  withStars?: boolean
  placeholder: string
  submitLabel: string
  submitIcon: ReactNode
  busy: boolean
  autoFocus?: boolean
  /** Resolves `true` once saved: the box empties. */
  onSubmit: (body: string, stars: number | undefined) => Promise<boolean>
  onCancel?: () => void
}) {
  const { t } = useSiteI18n()
  const [body, setBody] = useState(initialBody)
  const [stars, setStars] = useState(initialStars)

  async function submit() {
    const written = body.trim()
    if (!written) return
    if (await onSubmit(written, withStars && stars ? stars : undefined)) {
      setBody("")
      setStars(0)
    }
  }

  return (
    <div className="thread__compose">
      {withStars ? <StarPicker value={stars} onChange={setStars} /> : null}
      <Textarea
        aria-label={placeholder}
        placeholder={placeholder}
        maxLength={4000}
        autoFocus={autoFocus}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onCancel?.()
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) void submit()
        }}
      />
      <div className="thread__send">
        {onCancel ? (
          <IconAction label={t("common:community.cancel")} onClick={onCancel}>
            <IconX size={16} />
          </IconAction>
        ) : null}
        <Button size="sm" disabled={busy || !body.trim()} onClick={() => void submit()}>
          {submitIcon}
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}

/** Discussion of any subject: comments or reviews, answers and votes. Only authors edit and delete. */
export function Thread({ subject, summary = true }: { subject: CommunitySubject; summary?: boolean }) {
  const { t, lng } = useSiteI18n()
  const { user, login } = useAuth()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const queryKey = threadKey(subject)
  const thread = useQuery({ queryKey, queryFn: () => getThread(subject) })
  /** The one box open inside the thread: an answer to a comment, or its edit. */
  const [open, setOpen] = useState<{ id: number; mode: "reply" | "edit" } | null>(null)
  const [busy, setBusy] = useState(false)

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

  async function save(action: () => Promise<unknown>) {
    const saved = await run(action)
    if (saved) setOpen(null)
    return saved
  }

  async function remove(comment: CommentView) {
    const ok = await feedback.confirm({ title: t("common:community.deleteComment"), destructive: true })
    if (ok) await run(() => deleteComment(comment.id))
  }

  if (thread.isLoading) return <LoadingState />
  if (!thread.data) return <EmptyState title={t("common:community.unavailable")} />

  const { comments, can, reviews, rating } = thread.data
  const mine = (comment: CommentView) => !!comment.author && String(comment.author.id) === String(user?.id)
  const reviewed = comments.some((comment) => comment.rating != null && mine(comment))
  const answers = new Map<number | null, CommentView[]>()
  for (const comment of comments) {
    answers.set(comment.parent_id, [...(answers.get(comment.parent_id) ?? []), comment])
  }
  const toggle = (id: number, mode: "reply" | "edit") =>
    setOpen((current) => (current?.id === id && current.mode === mode ? null : { id, mode }))

  const render = (comment: CommentView) => {
    const editing = open?.mode === "edit" && open.id === comment.id
    return (
      <li key={comment.id} className="thread__comment">
        {comment.author
          ? <EntityAvatar size="sm" name={comment.author.username} src={comment.author.avatarUrl} />
          : <span className="thread__gone" aria-hidden><IconTrash size={14} /></span>}
        <div className="thread__main">
          {comment.author ? (
            <Stack row wrap spacing="tight" className="thread__head">
              <strong>{comment.author.username}</strong>
              {comment.rating != null && !editing ? <Stars value={comment.rating} /> : null}
              <Text as="span" muted className="thread__date">
                {formatDateTime(comment.createdAt, { locale: lng })}
                {comment.editedAt ? ` · ${t("common:community.edited")}` : ""}
              </Text>
            </Stack>
          ) : null}
          {editing ? (
            <Composer
              autoFocus
              busy={busy}
              initialBody={comment.body ?? ""}
              initialStars={comment.rating ?? 0}
              withStars={comment.rating != null || (reviews && comment.parent_id == null && !reviewed)}
              placeholder={t("common:community.write")}
              submitLabel={t("common:save")}
              submitIcon={<IconCheck size={14} aria-hidden />}
              onSubmit={(body, stars) => save(() => editComment(comment.id, body, stars))}
              onCancel={() => setOpen(null)}
            />
          ) : null}
          {!editing && comment.body == null ? <Text muted>{t("common:community.deleted")}</Text> : null}
          {!editing && comment.body != null ? <Text className="thread__body">{comment.body}</Text> : null}
          {comment.deleted || editing ? null : (
            <Stack row wrap spacing="tight" className="thread__actions">
              <VoteButtons
                compact
                votes={comment.votes}
                disabled={busy || !can.write}
                onVote={(value) => void run(() => voteComment(comment.id, value))}
              />
              {can.write ? (
                <IconAction label={t("common:community.reply")} onClick={() => toggle(comment.id, "reply")}>
                  <IconArrowBackUp size={16} />
                </IconAction>
              ) : null}
              {mine(comment) && can.write ? (
                <IconAction label={t("common:community.edit")} onClick={() => toggle(comment.id, "edit")}>
                  <IconPencil size={16} />
                </IconAction>
              ) : null}
              {mine(comment) ? (
                <IconAction label={t("common:community.delete")} disabled={busy} onClick={() => void remove(comment)}>
                  <IconTrash size={16} />
                </IconAction>
              ) : null}
            </Stack>
          )}
          {open?.mode === "reply" && open.id === comment.id ? (
            <Composer
              autoFocus
              busy={busy}
              placeholder={t("common:community.replyingTo", { name: comment.author?.username ?? "—" })}
              submitLabel={t("common:community.send")}
              submitIcon={<IconSend size={14} aria-hidden />}
              onSubmit={(body) => save(() => postComment(subject, { body, parent_id: comment.id }))}
              onCancel={() => setOpen(null)}
            />
          ) : null}
          {answers.has(comment.id) ? <ul className="thread thread--answers">{answers.get(comment.id)!.map(render)}</ul> : null}
        </div>
      </li>
    )
  }

  return (
    <Stack spacing="loose">
      {summary && reviews ? <RatingSummary rating={rating} large /> : null}
      {can.write ? (
        <Composer
          busy={busy}
          withStars={reviews && !reviewed}
          placeholder={t(reviews && !reviewed ? "common:community.writeReview" : "common:community.write")}
          submitLabel={t("common:community.send")}
          submitIcon={<IconSend size={14} aria-hidden />}
          onSubmit={(body, stars) => run(() => postComment(subject, { body, rating: stars }))}
        />
      ) : null}
      {!can.write && !user ? (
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
