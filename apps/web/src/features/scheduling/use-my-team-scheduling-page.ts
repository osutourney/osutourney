"use client"

import { toEntityId } from "@/lib/public-id"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useAuth } from "@/features/auth/auth-provider"
import { useNotify } from "@/components/notify/toast"
import {
  createUserScheduleRequest,
  joinQualifierLobby,
  listOpenQualifierLobbies,
  listUserScheduleRequests,
  peerAcceptUserScheduleRequest,
  switchQualifierLobby,
} from "@/features/sheets/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

export function useMyTeamSchedulingPage({
  lng,
  tournamentId,
  editionId,
  initialEdition,
}: {
  lng: string
  tournamentId: string
  editionId: string
  initialEdition?: Record<string, unknown> | null
}) {
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const { user, loading, login } = useAuth()
  const qc = useQueryClient()
  const myTeamBase = `/${lng}/tournaments/${tournamentId}/editions/${editionId}/my-team`
  const editionName =
    initialEdition && typeof initialEdition.name === "string" ? initialEdition.name : ""
  const isLivePace = readStoredEditionSettings(initialEdition?.settings).structure?.pace === "live"

  const [reqKind, setReqKind] = useState("qualifier_join")
  const [proposedAt, setProposedAt] = useState("")
  const [lobbyId, setLobbyId] = useState("")
  const picksLobby = reqKind === "qualifier_join" || reqKind === "qualifier_switch_lobby"

  const requests = useQuery({
    queryKey: ["user-schedule-requests", editionId],
    queryFn: () => listUserScheduleRequests(editionId),
    enabled: Boolean(user),
  })

  const lobbies = useQuery({
    queryKey: ["open-qualifier-lobbies", editionId],
    queryFn: () => listOpenQualifierLobbies(editionId),
    enabled: Boolean(user) && picksLobby,
  })

  const createReq = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error(t("settings.signInRequired"))
      const targetLobby = lobbyId.trim()
      if (reqKind === "qualifier_join") {
        if (!targetLobby) throw new Error(t("dashboard:availability.lobbyIdRequired"))
        return joinQualifierLobby(editionId, targetLobby)
      }
      if (reqKind === "qualifier_switch_lobby") {
        if (!targetLobby) throw new Error(t("dashboard:availability.lobbyIdRequired"))
        return switchQualifierLobby(editionId, targetLobby)
      }
      if (!proposedAt) throw new Error(t("dashboard:availability.timeRequired"))
      return createUserScheduleRequest({
        edition_id: toEntityId(editionId),
        team_id: null,
        kind: reqKind,
        payload: {
          schedule_at: proposedAt || undefined,
        },
      })
    },
    onSuccess: () => {
      const successMessage = () => {
        if (reqKind === "qualifier_join") return t("dashboard:availability.joinedLobby")
        if (reqKind === "qualifier_switch_lobby") return t("dashboard:availability.switchedLobby")
        return t("dashboard:availability.requestCreated")
      }
      notify.success(successMessage())
      setProposedAt("")
      setLobbyId("")
      void qc.invalidateQueries({ queryKey: ["user-schedule-requests", editionId] })
      void qc.invalidateQueries({ queryKey: ["open-qualifier-lobbies", editionId] })
    },
    onError: (e) => notify.error(e),
  })

  const peerAccept = useMutation({
    mutationFn: (id: string) => peerAcceptUserScheduleRequest(id, {}),
    onSuccess: () => {
      notify.success(t("dashboard:scheduling.peerAccepted") || "Accepted — waiting for staff")
      void qc.invalidateQueries({ queryKey: ["user-schedule-requests", editionId] })
    },
    onError: (e) => notify.error(e),
  })

  const requestRows = (requests.data ?? []) as Record<string, unknown>[]

  return {
    t,
    user,
    loading,
    login,
    myTeamBase,
    editionName,
    isLivePace,
    reqKind,
    setReqKind,
    proposedAt,
    setProposedAt,
    lobbyId,
    setLobbyId,
    picksLobby,
    requests,
    lobbies,
    createReq,
    peerAccept,
    requestRows,
    lng,
  }
}

export type MyTeamSchedulingPageModel = ReturnType<typeof useMyTeamSchedulingPage>
