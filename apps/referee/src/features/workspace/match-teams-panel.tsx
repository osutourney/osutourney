import { mpCommands } from "@osutourney/contracts"
import { Avatar, AvatarFallback, AvatarImage, Badge, Button, Panel, Text, Toolbar } from "@osutourney/ui"
import { IconCheck, IconUserPlus } from "@tabler/icons-react"
import type { RefereeMessageKey } from "../../lib/i18n"
import type { LobbySlotState } from "../../lib/irc-bridge"
import {
  playerDisplayName,
  playerOsuId,
  playerOsuUsername,
  type RemotePlayer,
} from "../../lib/remote-api"

export type MergedTeamPlayer = {
  key: string
  username: string
  displayName: string
  osuId: string | null
  slot?: LobbySlotState
  isReserve?: boolean
}

export function mergeRosterWithSlots(
  roster: RemotePlayer[],
  slots: LobbySlotState[],
  side: "red" | "blue",
): MergedTeamPlayer[] {
  const byName = new Map(slots.map((s) => [s.username.toLowerCase(), s]))
  const byOsuId = new Map(slots.filter((s) => s.osuId).map((s) => [String(s.osuId), s]))
  const matchedSlotNums = new Set<number>()

  const merged: MergedTeamPlayer[] = roster.map((player) => {
    const username = playerOsuUsername(player)
    const displayName = playerDisplayName(player)
    const osuId = playerOsuId(player)
    const liveSlot =
      (osuId ? byOsuId.get(osuId) : undefined) ??
      (username ? byName.get(username.toLowerCase()) : undefined)
    if (liveSlot) matchedSlotNums.add(liveSlot.slot)
    return {
      key: String(player.id),
      username,
      displayName,
      osuId: osuId ?? liveSlot?.osuId ?? null,
      slot: liveSlot,
      isReserve: Boolean(player.isReserve),
    }
  })

  // Also show any live lobby player sitting on this side who wasn't in the roster
  for (const s of slots) {
    if (!matchedSlotNums.has(s.slot) && s.team === side) {
      merged.push({
        key: `slot-${s.slot}-${s.username}`,
        username: s.username,
        displayName: s.username,
        osuId: s.osuId ?? null,
        slot: s,
      })
    }
  }

  return merged
}

type MatchTeamsPanelProps = {
  t: (key: RefereeMessageKey) => string
  redTeamName: string
  blueTeamName: string
  redRoster: RemotePlayer[]
  blueRoster: RemotePlayer[]
  slots: LobbySlotState[]
  ircChannel: string | null
  onSendCommand: (channel: string, command: string) => Promise<void>
}

export function MatchTeamsPanel({
  t,
  redTeamName,
  blueTeamName,
  redRoster,
  blueRoster,
  slots,
  ircChannel,
  onSendCommand,
}: MatchTeamsPanelProps) {
  const redPlayers = mergeRosterWithSlots(redRoster, slots, "red")
  const bluePlayers = mergeRosterWithSlots(blueRoster, slots, "blue")

  async function inviteOne(username: string) {
    if (!ircChannel || !username.trim()) return
    await onSendCommand(ircChannel, mpCommands.invite(username))
  }

  async function inviteList(players: MergedTeamPlayer[]) {
    if (!ircChannel) return
    for (const p of players) {
      if (!p.slot && p.username.trim()) {
        await onSendCommand(ircChannel, mpCommands.invite(p.username))
      }
    }
  }

  function renderTeamColumn(
    side: "red" | "blue",
    teamName: string,
    players: MergedTeamPlayer[],
  ) {
    return (
      <div className={`ref-team-col ref-team-col--${side}`}>
        <div className="ref-team-col__header">
          <Text style={{ fontWeight: 700 }}>{teamName}</Text>
          <Button
            size="sm"
            variant="outline"
            disabled={!ircChannel || players.length === 0}
            onClick={() => void inviteList(players)}
          >
            <IconUserPlus size={14} />
            <span>{t("inviteTeam")}</span>
          </Button>
        </div>

        {players.length === 0 ? (
          <Text muted style={{ fontSize: "0.8125rem" }}>
            {t("noRosterPlayers")}
          </Text>
        ) : (
          <div className="ref-player-cards">
            {players.map((p) => {
              const avatarUrl = p.osuId ? `https://a.ppy.sh/${p.osuId}` : undefined
              const inLobby = Boolean(p.slot)
              const isReady = Boolean(p.slot?.ready)
              const modsText = p.slot?.mods.length ? p.slot.mods.join(", ") : "None"
              return (
                <div
                  key={p.key}
                  className={`ref-player-card${inLobby ? " ref-player-card--in" : ""}`}
                >
                  <div className="ref-player-card__top">
                    <Avatar size="lg">
                      {avatarUrl ? <AvatarImage src={avatarUrl} alt={p.displayName} /> : null}
                      <AvatarFallback>
                        {(p.displayName || "?").slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="ref-player-card__info">
                      <span className="ref-player-card__name">{p.displayName}</span>
                      <span className="ref-player-card__sub">
                        {inLobby ? `Slot ${p.slot!.slot} · Mods: ${modsText}` : t("playerOffline")}
                      </span>
                    </div>
                    {isReady ? (
                      <span className="ref-ready-dot" title={t("playerReady")}>
                        <IconCheck size={13} />
                      </span>
                    ) : null}
                  </div>

                  <div className="ref-player-card__actions">
                    <Badge variant={isReady ? "default" : "outline"}>
                      {isReady
                        ? t("playerReady")
                        : inLobby
                          ? t("playerInLobby")
                          : t("playerOffline")}
                    </Badge>
                    <Button
                      size="sm"
                      variant={inLobby ? "ghost" : "secondary"}
                      disabled={!ircChannel || !p.username.trim()}
                      onClick={() => void inviteOne(p.username)}
                    >
                      <IconUserPlus size={14} />
                      <span>{t("invitePlayer")}</span>
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  return (
    <Panel>
      <Panel.Header>
        <Toolbar>
          <Text style={{ fontWeight: 700 }}>{t("teamsTitle")}</Text>
          <Button
            size="sm"
            variant="secondary"
            disabled={!ircChannel || redPlayers.length + bluePlayers.length === 0}
            onClick={() => void inviteList([...redPlayers, ...bluePlayers])}
          >
            <IconUserPlus size={14} />
            <span>{t("inviteAll")}</span>
          </Button>
        </Toolbar>
      </Panel.Header>
      <Panel.Body>
        <div className="ref-teams-grid">
          {renderTeamColumn("red", redTeamName, redPlayers)}
          {renderTeamColumn("blue", blueTeamName, bluePlayers)}
        </div>
      </Panel.Body>
    </Panel>
  )
}
