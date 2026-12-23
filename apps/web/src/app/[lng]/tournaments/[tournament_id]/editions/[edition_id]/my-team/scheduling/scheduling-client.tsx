"use client"

import "@osutourney/i18n/dashboard"
import {
  Button,
  EmptyState,
  Input,
  LoadingState,
  PageHeader,
  Panel,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useState } from "react"
import { DateTimeField } from "@/components/datetime-range-field"
import { ListRow } from "@/components/list-row"
import "@/components/list-row.css"
import { useAuth } from "@/features/auth/auth-provider"
import { useNotify } from "@/components/notify/toast"
import {
  createUserScheduleRequest,
  joinQualifierLobby,
  listUserScheduleRequests,
  peerAcceptUserScheduleRequest,
  switchQualifierLobby,
} from "@/features/sheets/api"
import { StatusChip } from "@/components/status-chip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { EntitySelect } from "@/components/entity-select"
import { formatCell } from "@/lib/format-record"

export function EditionMyTeamSchedulingClient({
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
  const settings =
    initialEdition?.settings &&
    typeof initialEdition.settings === "object" &&
    !Array.isArray(initialEdition.settings)
      ? (initialEdition.settings as Record<string, unknown>)
      : {}
  const structure =
    settings.structure &&
    typeof settings.structure === "object" &&
    !Array.isArray(settings.structure)
      ? (settings.structure as Record<string, unknown>)
      : {}
  const isLivePace = structure.pace === "live"

  const [reqKind, setReqKind] = useState("qualifier_join")
  const [proposedAt, setProposedAt] = useState("")
  const [lobbyId, setLobbyId] = useState("")
  const [roundId, setRoundId] = useState("")

  const requests = useQuery({
    queryKey: ["user-schedule-requests", editionId],
    queryFn: () => listUserScheduleRequests(editionId),
    enabled: Boolean(user),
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
      return createUserScheduleRequest({
        edition_id: editionId,
        team_id: null,
        requested_by: user.id,
        kind: reqKind,
        payload: {
          schedule_at: proposedAt || undefined,
          proposedScheduleAt: proposedAt || undefined,
          lobby_id: targetLobby || undefined,
          round_id: roundId.trim() || undefined,
        },
      })
    },
    onSuccess: () => {
      const msg =
        reqKind === "qualifier_join"
          ? t("dashboard:availability.joinedLobby")
          : reqKind === "qualifier_switch_lobby"
            ? t("dashboard:availability.switchedLobby")
            : t("dashboard:availability.requestCreated")
      notify.success(msg)
      setProposedAt("")
      setLobbyId("")
      setRoundId("")
      void qc.invalidateQueries({ queryKey: ["user-schedule-requests", editionId] })
      void qc.invalidateQueries({ queryKey: ["site-bundle", editionId] })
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

  if (loading) return <LoadingState>{t("common.loading")}</LoadingState>

  if (isLivePace) {
    return (
      <EmptyState
        title={t("edition.moduleDisabledTitle")}
        description={t("edition.myTeamLivePaceHint")}
      />
    )
  }

  if (!user) {
    return (
      <Stack spacing="loose">
        <PageHeader
          title={t("dashboard:nav.scheduling")}
          description={t("edition.myTeamSchedulingDescription")}
        />
        <EmptyState title={t("edition.myTeamSignIn")} description={t("edition.myTeamSignInHint")}>
          <Button onClick={() => login(`${window.location.origin}${myTeamBase}/scheduling`)}>
            {t("auth.login")}
          </Button>
        </EmptyState>
      </Stack>
    )
  }

  return (
      <Stack spacing="loose">
        <PageHeader
          title={t("dashboard:nav.scheduling")}
          description={
            editionName
              ? `${t("edition.myTeamSchedulingDescription")} · ${editionName}`
              : t("edition.myTeamSchedulingDescription")
          }
          actions={
            <Toolbar>
              <Button size="sm" variant="outline" render={<Link href={myTeamBase} />}>
                {t("edition.myTeamOverview")}
              </Button>
            </Toolbar>
          }
        />

        <Panel variant="glass">
          <Panel.Header>
            <Text style={{ fontWeight: 600 }}>{t("dashboard:availability.createRequestTitle")}</Text>
          </Panel.Header>
          <Panel.Body>
            <Toolbar>
              <EntitySelect
                value={reqKind}
                onValueChange={(next) => setReqKind(next ?? "qualifier_join")}
                className="availability-request-kind"
                options={[
                  { value: "qualifier_join", label: t("dashboard:availability.kindQualifierJoin") },
                  { value: "qualifier_propose_lobby", label: t("dashboard:availability.kindProposeLobby") },
                  { value: "qualifier_switch_lobby", label: t("dashboard:availability.kindSwitchLobby") },
                  { value: "bracket_propose_time", label: t("dashboard:availability.kindBracketTime") },
                ]}
              />
              <DateTimeField
                value={proposedAt}
                onChange={setProposedAt}
                aria-label={t("dashboard:availability.proposedTime")}
                empty={t("common.pickDateTime")}
              />
              <Input
                value={lobbyId}
                onChange={(event) => setLobbyId(event.target.value)}
                placeholder={t("dashboard:portal.defaults.inputLobbyId")}
                aria-label={t("dashboard:portal.defaults.inputLobbyId")}
              />
              <Input
                value={roundId}
                onChange={(event) => setRoundId(event.target.value)}
                placeholder="round_id"
                aria-label="round_id"
              />
              <Button onClick={() => createReq.mutate()} loading={createReq.isPending}>
                {t("dashboard:common.create")}
              </Button>
            </Toolbar>
            <Text muted style={{ marginTop: "0.5rem", display: "block" }}>
              {t("dashboard:scheduling.consensusHint")
                || "Match-time proposals need the other captain to accept, then staff confirmation. Qualifier joins go to staff directly."}
            </Text>
          </Panel.Body>
        </Panel>

        {requests.isLoading ? (
          <LoadingState>{t("common.loading")}</LoadingState>
        ) : requestRows.length === 0 ? (
          <EmptyState
            title={t("dashboard:scheduling.empty")}
            description={t("dashboard:scheduling.emptyHint")}
          />
        ) : (
          <div className="list-stack">
            {requestRows.map((row) => {
              const id = String(row.id ?? "")
              const status = String(row.status ?? "pending")
              const kind = String(row.type ?? row.kind ?? "—")
              const canPeerAccept =
                kind === "bracket_propose_time"
                && status === "pending"
                && user?.id
                && String(row.requested_by ?? row.requestedBy ?? "") !== String(user.id)
              return (
                <ListRow
                  key={id || `${kind}-${String(row.created_at)}`}
                  title={kind}
                  status={<StatusChip kind="generic" status={status} />}
                  meta={
                    <span className="list-row__meta-item">
                      <strong>{t("dashboard:common.colWhen")}</strong>{" "}
                      {formatCell(row.proposed_at ?? row.proposedAt ?? row.created_at)}
                    </span>
                  }
                  menu={
                    canPeerAccept ? (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={peerAccept.isPending}
                        onClick={() => peerAccept.mutate(id)}
                      >
                        {t("dashboard:scheduling.peerAccept") || "Accept as captain"}
                      </Button>
                    ) : null
                  }
                />
              )
            })}
          </div>
        )}
      </Stack>
  )
}