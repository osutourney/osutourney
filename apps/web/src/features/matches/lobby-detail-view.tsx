"use client"

import {
  Button,
  IconButton,
  LoadingState,
  Stack,
  Switch,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { EntitySelect } from "@/components/entity-select"
import Link from "next/link"
import { IconPencil, IconTrash } from "@tabler/icons-react"
import {
  addLobbyTeam,
  assignLobbyRole,
  banchoInvite,
  clearLobbyRole,
  removeLobbyRole,
  requestStreamerAddref,
  deleteLobby,
  patchLobby,
} from "@/features/competition/api"
import { CatalogSearch } from "@/features/catalogs/catalog-search"
import { LobbyRoleAssign } from "@/features/competition/lobby-role-assign"
import { LobbyStaffPeople } from "@/features/competition/lobby-staff-people"
import { staffPeopleById } from "@/features/matches/staff-people"
import { LOBBY_STAFF_ROLES, lobbyStaffIds, type LobbyStaffRole } from "@/features/competition/node-utils"
import { RefereeMatchSheet } from "@/features/competition/referee-match-sheet"
import { StatusChip } from "@/components/status-chip"
import type { LobbyDetailPageModel } from "@/features/matches/use-lobby-detail-page"

export function LobbyDetailView({ model }: { model: LobbyDetailPageModel }) {
  const {
    t,
    edition_id,
    lobby_id,
    router,
    notify,
    feedback,
    qc,
    user,
    access,
    staffRows,
    playerId,
    setPlayerId,
    playerLabel,
    setPlayerLabel,
    teamId,
    setTeamId,
    lobby,
    autoref,
    lobbyRow,
    lobbySettings,
    teamOptions,
    isQualifierLobby,
    autorefEnabled,
    setAutoref,
    held,
    takeRoom,
    matchId,
    lobbyRoleLabel,
    joinAsMe,
    nodeId,
    bracketHref,
    matchesHref,
  } = model

  if (lobby.isLoading) return <LoadingState />

  const staffByUserId = staffPeopleById(staffRows)

  function changeStaff(role: LobbyStaffRole, userId: string, action: "remove" | "main") {
    const request = action === "remove"
      ? removeLobbyRole(lobby_id, role, userId)
      : assignLobbyRole(lobby_id, role, userId, true)
    void request
      .then(() => {
        notify.success(
          t(action === "remove" ? "dashboard:lobby.roleCleared" : "dashboard:lobby.roleAssigned", {
            role: lobbyRoleLabel(role),
          }),
        )
        void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
      })
      .catch((e) => notify.error(e))
  }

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
          <IconButton
            variant="ghost"
            aria-label={t("dashboard:common.rename")}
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
            <IconPencil aria-hidden />
          </IconButton>
          <IconButton
            variant="destructive"
            aria-label={t("dashboard:common.delete")}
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
            <IconTrash aria-hidden />
          </IconButton>
        </Toolbar>
      }
    >
      <Stack spacing="tight" className="lobby-workspace">

        <RefereeMatchSheet
          lobby={lobbyRow}
          lobbyId={lobby_id}
          matchId={matchId}
          editionId={edition_id}
          alert={
            autorefEnabled ? (
              <div className="lobby-takeover" data-held={held || undefined}>
                <Text>
                  {held
                    ? t("dashboard:lobby.autorefHeld", { by: String(autoref.data?.heldBy ?? "staff") })
                    : t("dashboard:lobby.autorefRunning")}
                </Text>
                <Button
                  size="sm"
                  variant={held ? "secondary" : "destructive"}
                  disabled={takeRoom.isPending}
                  onClick={() => takeRoom.mutate(held ? "resume" : "panic")}
                >
                  {t(held ? "dashboard:lobby.autorefResume" : "dashboard:lobby.autorefPanic")}
                </Button>
              </div>
            ) : null
          }
          setupExtra={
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
              {autorefEnabled && lobbyRow.externalId && access.claim.streamer
                && lobbyStaffIds(lobbyRow, "streamer").length > 0 ? (
                <Toolbar>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void requestStreamerAddref(lobby_id)
                        .then(() => notify.success(t("dashboard:matches.addrefSent")))
                        .catch((e) => notify.error(e))
                    }
                  >
                    {t("dashboard:matches.requestAddref")}
                  </Button>
                </Toolbar>
              ) : null}
              <div className="lobby-ops__staff">
                {LOBBY_STAFF_ROLES.map((role) => {
                  const ids = lobbyStaffIds(lobbyRow, role)
                  const bot = role === "referee" && autorefEnabled
                  if (ids.length === 0 && !bot) return null
                  return (
                    <div key={`people-${role}`} className="lobby-ops__staff-role">
                      <Text muted>{lobbyRoleLabel(role)}</Text>
                      <LobbyStaffPeople
                        ids={ids}
                        staffByUserId={staffByUserId}
                        substitutes={role !== "caster"}
                        bot={bot}
                        onRemove={access.assign ? (userId) => changeStaff(role, userId, "remove") : undefined}
                        onMakeMain={access.assign ? (userId) => changeStaff(role, userId, "main") : undefined}
                      />
                    </div>
                  )
                })}
              </div>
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
                <Switch
                  checked={autorefEnabled}
                  disabled={setAutoref.isPending || autoref.isLoading}
                  onCheckedChange={(checked) => setAutoref.mutate(checked)}
                />
                <span>{t("dashboard:lobby.useAutoreferee")}</span>
              </label>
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
          }
          onChanged={() => {
            void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
            void qc.invalidateQueries({ queryKey: ["lobby-draft", lobby_id] })
          }}
        />
      </Stack>
    </EditionPageChrome>
  )
}
