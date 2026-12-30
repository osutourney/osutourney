"use client"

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
import Link from "next/link"
import {
  addLobbyTeam,
  assignLobbyRole,
  banchoInvite,
  clearLobbyRole,
  deleteLobby,
  patchLobby,
} from "@/features/competition/api"
import { CatalogSearch } from "@/features/catalogs/catalog-search"
import { LobbyRoleAssign } from "@/features/competition/lobby-role-assign"
import { LOBBY_STAFF_ROLES, lobbyStaffIds } from "@/features/competition/node-utils"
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
    finishMatch,
    lobbyRoleLabel,
    joinAsMe,
    nodeId,
    lobbyStatus,
    finished,
    bracketHref,
    matchesHref,
  } = model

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
