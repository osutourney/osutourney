"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useCallback, useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { useAuth } from "@/features/auth/auth-provider"
import { applyStaffMember } from "@/features/dashboard/api"
import {
  createEditionTeamAsPlayer,
  registerAsPlayer,
} from "@/features/site/api"
import {
  createUserScheduleRequest,
  joinQualifierLobby,
  peerAcceptUserScheduleRequest,
  switchQualifierLobby,
} from "@/features/sheets/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/**
 * Host-side handlers for editable portal `form` / `action` blocks.
 */
export function usePortalActions({
  lng,
  editionId,
}: {
  lng: string
  editionId: string
}) {
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const { user, login } = useAuth()
  const qc = useQueryClient()
  const [pending, setPending] = useState(false)

  const requireUser = useCallback(() => {
    if (user?.id) return user.id
    login(typeof window !== "undefined" ? window.location.href : undefined)
    throw new Error(t("settings.signInRequired"))
  }, [login, t, user?.id])

  const invalidate = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ["portal-bundle", editionId] })
    void qc.invalidateQueries({ queryKey: ["edition-me", editionId] })
    void qc.invalidateQueries({ queryKey: ["user-schedule-requests", editionId] })
  }, [editionId, qc])

  const run = useMutation({
    mutationFn: async ({
      action,
      payload,
    }: {
      action: string
      payload: Record<string, unknown>
    }) => {
      const userId = requireUser()
      switch (action) {
        case "register_player":
        case "register_free_agent":
          return registerAsPlayer(editionId)
        case "register_team": {
          const name = String(payload.name ?? "").trim()
          if (!name) throw new Error(t("edition.registerTeamNameHint") || "Team name required")
          const rawMembers = String(payload.members ?? payload.memberNames ?? "")
          const memberNames = rawMembers
            .split(/[\n,;|]+/)
            .map((part) => part.trim())
            .filter(Boolean)
          return createEditionTeamAsPlayer(editionId, {
            name,
            memberNames: memberNames.length ? memberNames : undefined,
            banner: typeof payload.banner === "string" ? payload.banner : undefined,
            icon: typeof payload.icon === "string" ? payload.icon : undefined,
            logoUrl: typeof payload.logoUrl === "string" ? payload.logoUrl : undefined,
          })
        }
        case "register_staff": {
          const raw = String(payload.roles ?? "")
          const roles = raw
            .split(/[,|]/)
            .map((part) => part.trim())
            .filter(Boolean)
          return applyStaffMember(editionId, roles.length ? roles : ["referee"])
        }
        case "schedule_propose": {
          const kind = String(payload.kind ?? "qualifier_propose_lobby")
          const scheduleAt = payload.schedule_at ?? payload.proposedScheduleAt
          const lobbyId = payload.lobby_id ?? payload.id
          if (kind === "qualifier_join" && lobbyId != null && lobbyId !== "") {
            return joinQualifierLobby(editionId, String(lobbyId), {
              team_id: payload.team_id as string | number | undefined,
            })
          }
          if (kind === "qualifier_switch_lobby" && lobbyId != null && lobbyId !== "") {
            return switchQualifierLobby(editionId, String(lobbyId), {
              team_id: payload.team_id as string | number | undefined,
              from_lobby_id: payload.from_lobby_id as string | number | undefined,
            })
          }
          return createUserScheduleRequest({
            edition_id: editionId,
            team_id: payload.team_id ?? null,
            requested_by: userId,
            kind,
            payload: {
              schedule_at: scheduleAt || undefined,
              proposedScheduleAt: scheduleAt || undefined,
              lobby_id: payload.lobby_id || undefined,
              round_id: payload.round_id || undefined,
              from_lobby_id: payload.from_lobby_id || undefined,
              bracket_node_id: payload.bracket_node_id || undefined,
            },
          })
        }
        case "schedule_peer_accept": {
          const id = String(payload.id ?? payload.request_id ?? "")
          if (!id) throw new Error("Missing schedule request")
          return peerAcceptUserScheduleRequest(id, {})
        }
        case "lobby_join": {
          const lobbyId = payload.lobby_id ?? payload.id
          if (lobbyId == null || lobbyId === "") {
            throw new Error(t("dashboard:portal.defaults.inputLobbyId"))
          }
          return joinQualifierLobby(editionId, String(lobbyId), {
            team_id: payload.team_id as string | number | undefined,
          })
        }
        case "navigate":
          return null
        default:
          throw new Error(`Unsupported portal action: ${action}`)
      }
    },
    onMutate: () => setPending(true),
    onSettled: () => setPending(false),
    onSuccess: (_data, vars) => {
      if (vars.action === "navigate") return
      if (vars.action === "lobby_join") {
        notify.success(t("dashboard:availability.joinedLobby"))
      } else if (vars.action === "schedule_propose") {
        const kind = String(vars.payload.kind ?? "qualifier_propose_lobby")
        if (kind === "qualifier_join" || kind === "qualifier_switch_lobby") {
          notify.success(
            kind === "qualifier_switch_lobby"
              ? t("dashboard:availability.switchedLobby")
              : t("dashboard:availability.joinedLobby"),
          )
        } else {
          notify.success(t("dashboard:availability.requestCreated"))
        }
      } else {
        notify.success(t("common.saved"))
      }
      invalidate()
    },
    onError: (error) => notify.error(error),
  })

  const runAction = useCallback(
    async (action: string, payload: Record<string, unknown>) => {
      if (action === "navigate") {
        const url = typeof payload.url === "string" ? payload.url : typeof payload.href === "string" ? payload.href : null
        if (url && typeof window !== "undefined") window.location.assign(url)
        return
      }
      await run.mutateAsync({ action, payload })
    },
    [run],
  )

  return { runAction, actionPending: pending || run.isPending }
}
