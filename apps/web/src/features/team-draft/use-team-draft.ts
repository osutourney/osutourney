"use client"

import type { TeamDraftView } from '@osutourney/contracts/team-draft';
import { isApiError } from "@osutourney/api-client"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { matchesAnyPrefix, useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { toEntityId } from "@/lib/public-id"
import { getTeamDraft, listTeamDrafts, type DraftScope } from "./api"
import { secondsLeft } from "./draft-format"

/** If an event is lost, a live draft still catches up. */
const LIVE_REFETCH_MS = 10_000

const listKey = (scope: DraftScope, editionId: string) => ["team-drafts", scope, editionId]
const draftKey = (scope: DraftScope, editionId: string, draftId: number | null) => ["team-draft", scope, editionId, draftId]

/** Drafts of the edition, up to date while the page is open. */
export function useTeamDrafts(scope: DraftScope, editionId: string) {
  const qc = useQueryClient()
  const room = useMemo(() => ({ edition_id: toEntityId(editionId) }), [editionId])
  useRealtimeRoom(room, (event) => {
    if (!matchesAnyPrefix(event, ["team_draft"])) return
    void qc.invalidateQueries({ queryKey: listKey(scope, editionId) })
    void qc.invalidateQueries({ queryKey: ["team-draft", scope, editionId] })
  })
  return useQuery({ queryKey: listKey(scope, editionId), queryFn: () => listTeamDrafts(scope, editionId) })
}

export function useTeamDraft(scope: DraftScope, editionId: string, draftId: number | null) {
  return useQuery({
    queryKey: draftKey(scope, editionId, draftId),
    queryFn: () => getTeamDraft(scope, editionId, draftId!),
    enabled: draftId != null,
    refetchInterval: (query) => (query.state.data?.status === "live" ? LIVE_REFETCH_MS : false),
  })
}

/** Puts the answer of a change on screen without asking for it again. */
export function useStoreDraft(scope: DraftScope, editionId: string) {
  const qc = useQueryClient()
  return useCallback((draft: TeamDraftView) => {
    qc.setQueryData(draftKey(scope, editionId, draft.id), draft)
    void qc.invalidateQueries({ queryKey: listKey(scope, editionId) })
  }, [editionId, qc, scope])
}

/** Seconds left on the turn; `null` without a turn. While paused, it stands still. */
export function useTurnClock(draft: TeamDraftView): number | null {
  const endsAt = draft.turn?.endsAt ?? null
  const offset = useMemo(() => Date.parse(draft.serverNow) - Date.now(), [draft.serverNow])
  const [, tick] = useState(0)
  useEffect(() => {
    if (!endsAt) return
    const timer = setInterval(() => tick((value) => value + 1), 250)
    return () => clearInterval(timer)
  }, [endsAt])
  if (!draft.turn) return null
  return endsAt ? secondsLeft(endsAt, offset) : draft.turn.remainingSeconds
}

/** Rules of the draft in the reader's language; anything else as it came. */
export function useDraftError() {
  const { t } = useSiteI18n()
  return useCallback((error: unknown): unknown => {
    const code = isApiError(error) ? (error.body as { code?: string } | null)?.code : null
    if (!code) return error
    const key = `teamDraft.errors.${code}`
    const text = t(key)
    return text === key ? error : text
  }, [t])
}
