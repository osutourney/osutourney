"use client"

import { rowsOf } from "@/lib/paged-list"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  Button,
  Checkbox,
  LoadingState,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { EntitySelect } from "@/components/entity-select"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import {
  addLobbyTeam,
  assignLobbyRole,
  banchoInvite,
  clearLobbyRole,
  closeLobby,
  deleteLobby,
  getLobby,
  getLobbyAutoref,
  getMatchCorrections,
  joinLobbyRole,
  leaveLobbyRole,
  listRounds,
  patchLobby,
  patchLobbyAutoref,
  dispatchReferee,
} from "@/features/competition/api"
import { useLobbyMatch } from "@/features/competition/use-lobby-match"
import { listStaff, listTeams } from "@/features/dashboard/api"
import { labelOf } from "@/components/resource-list"
import { asRecord } from "@/lib/format-record"
import { useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { CatalogSearch } from "@/features/catalogs/catalog-search"
import { LobbyRoleAssign } from "@/features/competition/lobby-role-assign"
import { useLobbyRoleAccess } from "@/features/competition/lobby-roles"
import { useAuth } from "@/features/auth/auth-provider"
import {
  LOBBY_STAFF_ROLES,
  lobbyNodeId,
  lobbyStaffIds,
  type LobbyStaffRole,
} from "@/features/competition/node-utils"
import { RefereeMatchSheet } from "@/features/competition/referee-match-sheet"
import { StatusChip } from "@/components/status-chip"
import { toEntityId } from "@/lib/public-id"

export default function LobbyDetailPage() {
  const { t } = useSiteI18n()
  const { lng, guild_id, tournament_id, edition_id, lobby_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
    lobby_id: string
  }>()
  const lobbyIdNum = toEntityId(lobby_id)
  const router = useRouter()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const { user } = useAuth()
  const access = useLobbyRoleAccess(edition_id)
  const staff = useQuery({
    queryKey: ["staff", edition_id],
    queryFn: () => listStaff({ edition_id }),
    enabled: access.assign,
  })
  const staffRows = rowsOf(staff.data)
  const [playerId, setPlayerId] = useState("")
  const [playerLabel, setPlayerLabel] = useState("")
  const [teamId, setTeamId] = useState("")

  const lobby = useQuery({
    queryKey: ["lobby", lobby_id],
    queryFn: () => getLobby(lobby_id),
  })
  const autoref = useQuery({
    queryKey: ["lobby-autoref", lobby_id],
    queryFn: () => getLobbyAutoref(lobby_id),
  })
  const rounds = useQuery({
    queryKey: ["rounds", edition_id],
    queryFn: () => listRounds(toEntityId(edition_id)),
  })
  const teams = useQuery({
    queryKey: ["teams", edition_id],
    queryFn: () => listTeams({ edition_id }),
  })

  const lobbyRow = (lobby.data ?? {}) as Record<string, unknown>
  const lobbySettings =
    lobby.data?.settings && typeof lobby.data.settings === "object"
      ? (lobby.data.settings as Record<string, unknown>)
      : {}
  const roundId = String(lobby.data?.round_id ?? "")
  const round =
    rowsOf(rounds.data).find((row) => String(row.id) === roundId) ?? null
  const roundSettings = asRecord(round?.settings) ?? {}
  const assignedTeamIds = useMemo(() => {
    const raw = lobbySettings.team_ids
    if (!Array.isArray(raw)) return new Set<string>()
    return new Set(raw.map((id) => String(id)).filter(Boolean))
  }, [lobbySettings.team_ids])
  const teamOptions = useMemo(
    () =>
      rowsOf(teams.data)
        .map((team) => ({
          value: String(team.id),
          label: labelOf(team),
          disabled: assignedTeamIds.has(String(team.id)),
        }))
        .filter((opt) => opt.value),
    [teams.data, assignedTeamIds],
  )
  const isQualifierLobby =
    String(roundSettings.format ?? "") === "qualifier" ||
    String(roundSettings.type ?? "").toLowerCase() === "qualifiers" ||
    String(lobbySettings.source ?? "") === "qualifiers_manual" ||
    Array.isArray(lobbySettings.team_ids)
  const autorefEnabled =
    autoref.data?.enabled === true || lobbySettings.autorefereeEnabled === true

  const setAutoref = useMutation({
    mutationFn: (enabled: boolean) =>
      patchLobbyAutoref(lobby_id, { enabled, start: enabled }),
    onSuccess: (_data, enabled) => {
      notify.success(
        enabled ? t("dashboard:lobby.autorefEnabled") : t("dashboard:lobby.autorefDisabled"),
      )
      void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
      void qc.invalidateQueries({ queryKey: ["lobby-autoref", lobby_id] })
    },
    onError: (e) => notify.error(e),
  })

  const held = autoref.data?.held === true
  const takeRoom = useMutation({
    mutationFn: (type: "panic" | "resume") => dispatchReferee(lobby_id, type),
    onSuccess: () => {
      notify.success(t("dashboard:lobby.autorefOrderSent"))
      void qc.invalidateQueries({ queryKey: ["lobby-autoref", lobby_id] })
    },
    onError: (e) => notify.error(e),
  })

  const lobbyMatch = useLobbyMatch(lobby_id)
  const matchId = String(lobbyMatch.data?.id ?? "")
  const corrections = useQuery({
    queryKey: ["match-corrections", matchId],
    queryFn: () => getMatchCorrections(matchId) as Promise<Record<string, unknown>>,
    enabled: Boolean(matchId),
  })

  useEffect(() => {
    if (corrections.isError) notify.error(corrections.error)
  }, [corrections.isError, corrections.error, notify])

  const room = useMemo(() => ({ lobby_id: lobbyIdNum }), [lobbyIdNum])
  useRealtimeRoom(room, () => {
    void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
    void qc.invalidateQueries({ queryKey: ["lobby-draft", lobby_id] })
    void qc.invalidateQueries({ queryKey: ["lobby-autoref", lobby_id] })
    void qc.invalidateQueries({ queryKey: ["lobby-match", lobby_id] })
  })

  const finishMatch = useMutation({
    mutationFn: () => closeLobby(lobby_id, true),
    onSuccess: (outcome) => {
      if (outcome.waitingForWinner) notify.error(t("dashboard:lobby.closedWithoutWinner"))
      else notify.success(t("dashboard:lobby.closedAndAdvanced"))
      void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
      void qc.invalidateQueries({ queryKey: ["matches", edition_id] })
      if (matchId) void corrections.refetch()
    },
    onError: (e) => notify.error(e),
  })

  function lobbyRoleLabel(role: LobbyStaffRole) {
    return t(`dashboard:lobby.roleName.${role}`)
  }

  const joinAsMe = useMutation({
    mutationFn: ({ role, joined }: { role: LobbyStaffRole; joined: boolean }) => {
      if (!user?.id) throw new Error(t("dashboard:competitionFlow.loginRequired"))
      return joined
        ? leaveLobbyRole(lobby_id, role, user.id)
        : joinLobbyRole(lobby_id, role, user.id)
    },
    onSuccess: (_data, { role, joined }) => {
      const label = lobbyRoleLabel(role)
      notify.success(
        joined
          ? t("dashboard:lobby.roleCleared", { role: label })
          : t("dashboard:lobby.roleAssigned", { role: label }),
      )
      void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
    },
    onError: (e) => notify.error(e),
  })

  const nodeId = lobbyNodeId(lobbyRow)
  const lobbyStatus = String(lobby.data?.status ?? "").toLowerCase()
  const finished =
    lobbyStatus === "closed" ||
    lobbyStatus === "forfeit" ||
    lobbyStatus === "completed" ||
    lobbyStatus === "finished"

  const editionBase = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}`
  const bracketHref = `${editionBase}/bracket`
  const matchesHref = `${editionBase}/matches`

  if (lobby.isLoading) return <LoadingState />

  return (
    <EditionPageChrome
      title={String(lobby.data?.name ?? "Lobby")}
      crumb={String(lobby.data?.name ?? "Lobby")}
      description={t("dashboard:lobby.pageDescriptionSheet")}
      actions={
        <Toolbar>
          <StatusChip kind="lobby" status={String(lobby.data?.status ?? "")} />
          <Button
            variant="outline"
            render={
              <Link
                href={
                  nodeId
                    ? `${bracketHref}?${lobbySettings.bracket_id ? `bracket=${String(lobbySettings.bracket_id)}&` : ""}node=${nodeId}`
                    : matchesHref
                }
              />
            }
          >
            {nodeId
              ? t("dashboard:competitionFlow.backToNode")
              : t("dashboard:matches.title")}
          </Button>
          <Button
            variant="secondary"
            loading={finishMatch.isPending}
            disabled={finished && lobbyStatus !== "finished"}
            onClick={() => {
              void (async () => {
                const ok = await feedback.confirm({
                  title: t("dashboard:lobby.closeAndAdvanceConfirmTitle"),
                  description: t("dashboard:lobby.closeAndAdvanceConfirm"),
                  confirmLabel: t("dashboard:lobby.closeAndAdvance"),
                })
                if (!ok) return
                finishMatch.mutate()
              })()
            }}
          >
            {t("dashboard:lobby.closeAndAdvance")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              void (async () => {
                const next = await feedback.prompt({
                  title: t("dashboard:lobby.renameLobby"),
                  defaultValue: String(lobby.data?.name ?? ""),
                })
                if (!next) return
                const done = notify.pending(t("dashboard:common.renaming"))
                try {
                  await patchLobby(lobby_id, { name: next })
                  done()
                  notify.success(t("dashboard:lobby.lobbyRenamed"))
                  void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
                } catch (e) {
                  done()
                  notify.error(e)
                }
              })()
            }}
          >
            {t("dashboard:common.rename")}
          </Button>
          <Button
            size="sm"
            variant="destructive"
            onClick={() => {
              void (async () => {
                const ok = await feedback.confirm({
                  title: t("dashboard:lobby.deleteLobby"),
                  description: t("dashboard:edition.deleteCannotUndo"),
                  destructive: true,
                })
                if (!ok) return
                const done = notify.pending(t("dashboard:common.deletingLobby"))
                try {
                  await deleteLobby(lobby_id)
                  done()
                  notify.success(t("dashboard:lobby.lobbyDeleted"))
                  router.back()
                } catch (e) {
                  done()
                  notify.error(e)
                }
              })()
            }}
          >
            {t("dashboard:common.delete")}
          </Button>
        </Toolbar>
      }
    >
      <Stack spacing="tight" className="lobby-workspace">
        <section className="lobby-ops" aria-label={t("dashboard:lobby.opsTitle")}>
          <div className="lobby-ops__block">
            <Text muted className="lobby-ops__label">
              {t("dashboard:lobby.tabStaff")}
            </Text>
            <Toolbar>
              {LOBBY_STAFF_ROLES.map((role) => {
                const ids = lobbyStaffIds(lobbyRow, role)
                const joined = Boolean(user?.id && ids.includes(String(user.id)))
                if (!joined && !access.claim[role]) return null
                return (
                  <Button
                    key={`me-${role}`}
                    size="sm"
                    variant={joined ? "secondary" : "outline"}
                    disabled={!user?.id}
                    loading={joinAsMe.isPending}
                    onClick={() => joinAsMe.mutate({ role, joined })}
                  >
                    {joined
                      ? t(`dashboard:competitionFlow.leave.${role}`)
                      : t(`dashboard:competitionFlow.join.${role}`)}
                    {ids.length ? ` · ${ids.length}` : ""}
                  </Button>
                )
              })}
            </Toolbar>
            {access.assign ? (
            <Toolbar>
              {LOBBY_STAFF_ROLES.map((role) => (
                <LobbyRoleAssign
                  key={`assign-${role}`}
                  label={lobbyRoleLabel(role)}
                  staff={staffRows}
                  role={role}
                  taken={lobbyStaffIds(lobbyRow, role)}
                  onAssign={(userId) =>
                    void assignLobbyRole(lobby_id, role, userId)
                      .then(() => {
                        notify.success(
                          t("dashboard:lobby.roleAssigned", {
                            role: lobbyRoleLabel(role),
                          }),
                        )
                        void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
                      })
                      .catch((e) => notify.error(e))
                  }
                />
              ))}
              {LOBBY_STAFF_ROLES.map((role) =>
                lobbyStaffIds(lobbyRow, role).length > 0 ? (
                  <Button
                    key={`clear-${role}`}
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void clearLobbyRole(lobby_id, role)
                        .then(() => {
                          notify.success(
                            t("dashboard:lobby.roleCleared", {
                              role: lobbyRoleLabel(role),
                            }),
                          )
                          void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
                        })
                        .catch((e) => notify.error(e))
                    }
                  >
                    {t("dashboard:lobby.clearRole", { role: lobbyRoleLabel(role) })}
                  </Button>
                ) : null,
              )}
            </Toolbar>
            ) : null}
          </div>

          <div className="lobby-ops__block">
            <Text muted className="lobby-ops__label">
              {t("dashboard:lobby.banchoTitle")}
            </Text>
            <label className="lobby-ops__autoref">
              <Checkbox
                checked={autorefEnabled}
                disabled={setAutoref.isPending || autoref.isLoading}
                onCheckedChange={(checked) => setAutoref.mutate(checked === true)}
              />
              <span>{t("dashboard:lobby.useAutoreferee")}</span>
            </label>
            {autorefEnabled ? (
              <Toolbar>
                {held ? <Text>{t("dashboard:lobby.autorefHeld", { by: String(autoref.data?.heldBy ?? "staff") })}</Text> : null}
                <Button
                  size="sm"
                  variant={held ? "secondary" : "ghost"}
                  disabled={takeRoom.isPending}
                  onClick={() => takeRoom.mutate(held ? "resume" : "panic")}
                >
                  {t(held ? "dashboard:lobby.autorefResume" : "dashboard:lobby.autorefPanic")}
                </Button>
              </Toolbar>
            ) : null}
            <Toolbar>
              <CatalogSearch
                resource="players"
                placeholder={t("dashboard:lobby.invitePlaceholder")}
                valueLabel={playerLabel}
                onSelect={(item) => {
                  setPlayerId(item.id)
                  setPlayerLabel(String(item.label ?? item.name ?? item.id))
                }}
              />
              <Button
                size="sm"
                disabled={!playerId}
                onClick={() =>
                  void banchoInvite(lobby_id, { player_id: playerId })
                    .then(() => notify.success(t("dashboard:lobby.banchoInviteSent")))
                    .catch((e) => notify.error(e))
                }
              >
                {t("dashboard:lobby.invite")}
              </Button>
            </Toolbar>
            {isQualifierLobby ? (
              <Toolbar className="lobby-ops__teams">
                <EntitySelect
                  size="sm"
                  value={teamId || null}
                  onValueChange={(next) => setTeamId(next ?? "")}
                  options={teamOptions}
                  placeholder={t("dashboard:lobby.addTeamPlaceholder")}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!teamId}
                  onClick={() =>
                    void addLobbyTeam(lobby_id, teamId)
                      .then(() => {
                        notify.success(t("dashboard:lobby.teamAdded"))
                        setTeamId("")
                        void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
                      })
                      .catch((e) => notify.error(e))
                  }
                >
                  {t("dashboard:lobby.addTeam")}
                </Button>
              </Toolbar>
            ) : null}
          </div>
        </section>

        <RefereeMatchSheet
          lobby={lobbyRow}
          lobbyId={lobby_id}
          matchId={matchId}
          editionId={edition_id}
          onChanged={() => {
            void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
            void qc.invalidateQueries({ queryKey: ["lobby-draft", lobby_id] })
          }}
        />

        <Text muted>{t("dashboard:referee.flow.scoresHint")}</Text>
      </Stack>
    </EditionPageChrome>
  )
}
