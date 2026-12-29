"use client"

import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import Link from "next/link"
import { useState } from "react"
import { LobbyImportScores } from "@/features/competition/lobby-import-scores"
import { StatusChip } from "@/components/status-chip"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { useAuth } from "@/features/auth/auth-provider"
import {
  ensureBracketNodeLobbies,
  joinLobbyRole,
  leaveLobbyRole,
} from "@/features/competition/api"
import {
  LOBBY_STAFF_ROLES,
  lobbyMode,
  lobbyPlayingSide,
  lobbyStaffIds,
  type LobbyStaffRole,
  type NodeMode,
} from "@/features/competition/node-utils"
import { useLobbyMatch } from "@/features/competition/use-lobby-match"
import { useLobbyRoleAccess } from "@/features/competition/lobby-roles"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export function BracketNodeLobbies({
  nodeId,
  editionId,
  mode,
  lobbies,
  base,
  onChanged,
  onOpenRundown,
}: {
  nodeId: string
  editionId: string
  mode: NodeMode
  lobbies: Record<string, unknown>[]
  /** `/…/competition` base path used for lobby detail links. */
  base: string
  onChanged: () => void
  onOpenRundown: (lobbyId: string) => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const { user } = useAuth()
  const access = useLobbyRoleAccess(editionId)
  const [creating, setCreating] = useState(false)
  const [busyKey, setBusyKey] = useState("")
  const [importLobbyId, setImportLobbyId] = useState<string | null>(null)
  const importLobby = lobbies.find((lobby) => String(lobby.id) === importLobbyId) ?? null
  const importMatch = useLobbyMatch(importLobby ? String(importLobby.id) : "")
  const importMatchId = String(importMatch.data?.id ?? "")

  /** Bracket lobbies are generated automatically; this is only a recovery action. */
  async function syncLobbies() {
    setCreating(true)
    try {
      await ensureBracketNodeLobbies(nodeId, { mode })
      notify.success(t("dashboard:competitionFlow.lobbiesSynced"))
      onChanged()
    } catch (e) {
      notify.error(e)
    } finally {
      setCreating(false)
    }
  }

  async function toggleStaff(lobbyId: string, role: LobbyStaffRole, joined: boolean) {
    if (!user?.id) {
      notify.error(t("dashboard:competitionFlow.loginRequired"))
      return
    }
    setBusyKey(`${lobbyId}:${role}`)
    try {
      if (joined) await leaveLobbyRole(lobbyId, role, user.id)
      else await joinLobbyRole(lobbyId, role, user.id)
      notify.success(
        joined
          ? t("dashboard:lobby.roleCleared", { role })
          : t("dashboard:lobby.roleAssigned", { role }),
      )
      onChanged()
    } catch (e) {
      notify.error(e)
    } finally {
      setBusyKey("")
    }
  }

  return (
    <Stack spacing="loose">
      <Toolbar>
        <Badge variant="outline">
          {mode === "async"
            ? t("dashboard:competitionFlow.modeAsync")
            : t("dashboard:competitionFlow.modeSync")}
        </Badge>
        <Button size="sm" variant="outline" disabled={creating} onClick={() => syncLobbies()}>
          {t("dashboard:competitionFlow.syncLobbies")}
        </Button>
      </Toolbar>
      <Text muted>{t("dashboard:competitionFlow.lobbiesAutoHint")}</Text>

      {lobbies.length === 0 ? (
        <Text muted>{t("dashboard:competitionFlow.noLobbies")}</Text>
      ) : (
        <Stack spacing="tight">
          {lobbies.map((lobby) => {
            const lobbyId = String(lobby.id)
            const side = lobbyPlayingSide(lobby)
            return (
              <div key={lobbyId} className="node-panel__lobby">
                <Stack row between full wrap spacing="tight" className="node-panel__lobby-head">
                  <Button
                    variant="link"
                    size="sm"
                    render={<Link href={`${base}/lobbies/${lobbyId}`} />}
                  >
                    {labelOf(lobby, "Lobby")}
                  </Button>
                  <div className="node-panel__lobby-meta">
                    <StatusChip kind="lobby" status={String(lobby.status ?? "")} />
                    <span>
                      {lobbyMode(lobby) === "async"
                        ? t("dashboard:competitionFlow.modeAsync")
                        : t("dashboard:competitionFlow.modeSync")}
                      {side ? ` · ${side === "home" ? t("dashboard:competitionFlow.home") : t("dashboard:competitionFlow.away")}` : ""}
                    </span>
                  </div>
                </Stack>

                <div className="node-panel__staff">
                  {LOBBY_STAFF_ROLES.map((role) => {
                    const ids = lobbyStaffIds(lobby, role)
                    const joined = Boolean(user?.id && ids.includes(String(user.id)))
                    if (!joined && !access.claim[role]) return null
                    return (
                      <Button
                        key={role}
                        size="sm"
                        variant={joined ? "secondary" : "outline"}
                        disabled={busyKey === `${lobbyId}:${role}`}
                        onClick={() => toggleStaff(lobbyId, role, joined)}
                      >
                        {joined
                          ? t(`dashboard:competitionFlow.leave.${role}`)
                          : t(`dashboard:competitionFlow.join.${role}`)}
                        {ids.length ? ` (${ids.length})` : ""}
                      </Button>
                    )
                  })}
                </div>

                <Toolbar>
                  <Button size="sm" variant="outline" onClick={() => onOpenRundown(lobbyId)}>
                    {t("dashboard:competitionFlow.openRundown")}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setImportLobbyId(lobbyId)}>
                    {t("dashboard:competitionFlow.importScores")}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    render={<Link href={`${base}/lobbies/${lobbyId}`} />}
                  >
                    {t("dashboard:competitionFlow.openLobby")}
                  </Button>
                </Toolbar>
              </div>
            )
          })}
        </Stack>
      )}

      <Dialog
        open={importLobbyId != null}
        onOpenChange={(open) => {
          if (!open) setImportLobbyId(null)
        }}
      >
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>{t("dashboard:competitionFlow.importScores")}</DialogTitle>
          </DialogHeader>
          {importLobbyId && importMatchId ? (
            <LobbyImportScores
              lobbyId={importLobbyId}
              editionId={editionId}
              matchId={importMatchId}
              onImported={() => {
                setImportLobbyId(null)
                onChanged()
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </Stack>
  )
}
