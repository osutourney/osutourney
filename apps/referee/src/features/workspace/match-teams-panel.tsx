import { normalizeModList } from '@osutourney/contracts/mod-score';
import { mpCommands } from '@osutourney/contracts/referee-helpers';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  Panel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SlotChip,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconBrandDiscord, IconCheck, IconUserPlus, IconUserMinus } from "@tabler/icons-react"
import { useMemo, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import type { LobbySlotReadyStatus, LobbySlotState } from "../../lib/irc-bridge"
import {
  playerDiscordMention,
  playerDisplayName,
  playerOsuId,
  playerOsuUsername,
  type RemotePlayer,
  type RemoteTeam,
} from "../../lib/remote-api"

export type MergedTeamPlayer = {
  key: string
  username: string
  displayName: string
  osuId: string | null
  discordMention: string | null
  slot?: LobbySlotState
  isReserve?: boolean
}

function lobbyStatusChip(
  inLobby: boolean,
  status: LobbySlotReadyStatus | null,
  t: (key: RefereeMessageKey) => string,
): { label: string; className: string } {
  if (!inLobby) {
    return { label: t("playerOffline"), className: "status-chip__danger" }
  }
  if (status === "ready") {
    return { label: t("playerReady"), className: "status-chip__success" }
  }
  if (status === "no_map") {
    return { label: t("playerNoMap"), className: "status-chip__danger" }
  }
  return { label: t("playerNotReady"), className: "status-chip__warning" }
}

export function mergeRosterWithSlots(
  roster: RemotePlayer[],
  slots: LobbySlotState[],
  side: "red" | "blue" | null,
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
      discordMention: playerDiscordMention(player),
      slot: liveSlot,
      isReserve: Boolean(player.isReserve),
    }
  })

  if (side) {
    for (const s of slots) {
      if (!matchedSlotNums.has(s.slot) && s.team === side) {
        merged.push({
          key: `slot-${s.slot}-${s.username}`,
          username: s.username,
          displayName: s.username,
          osuId: s.osuId ?? null,
          discordMention: null,
          slot: s,
        })
      }
    }
  }

  return merged
}

type TeamColumn = {
  id: string
  name: string
  side: "red" | "blue" | null
  roster: RemotePlayer[]
  canRemove?: boolean
}

type MatchTeamsPanelProps = {
  t: (key: RefereeMessageKey) => string
  teams: TeamColumn[]
  allEditionTeams?: RemoteTeam[]
  slots: LobbySlotState[]
  ircChannel: string | null
  qualifier?: boolean
  busy?: boolean
  onSendCommand: (channel: string, command: string) => Promise<void>
  onAddTeam?: (teamId: string) => Promise<void>
  onRemoveTeam?: (teamId: string) => Promise<void>
}

export function MatchTeamsPanel({
  t,
  teams,
  allEditionTeams = [],
  slots,
  ircChannel,
  qualifier = false,
  busy = false,
  onSendCommand,
  onAddTeam,
  onRemoveTeam,
}: MatchTeamsPanelProps) {
  const [addTeamId, setAddTeamId] = useState("")
  const [copiedMentionKey, setCopiedMentionKey] = useState<string | null>(null)
  const assigned = useMemo(() => new Set(teams.map((team) => team.id)), [teams])
  const addOptions = useMemo(
    () =>
      allEditionTeams.filter((team) => {
        const id = String(team.id)
        return id && !assigned.has(id)
      }),
    [allEditionTeams, assigned],
  )
  const addTeamLabel =
    addTeamId === ""
      ? null
      : (addOptions.find((team) => String(team.id) === addTeamId)?.name ?? addTeamId)

  const mergedByTeam = useMemo(
    () =>
      teams.map((team) => ({
        ...team,
        players: mergeRosterWithSlots(team.roster, slots, team.side),
      })),
    [teams, slots],
  )

  const allPlayers = mergedByTeam.flatMap((team) => team.players)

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

  function renderTeamColumn(team: (typeof mergedByTeam)[number]) {
    const sideClass = team.side ? ` ref-team-col--${team.side}` : ""
    return (
      <div className={`ref-team-col${sideClass}`}>
        <div className="ref-team-col__header">
          <Text style={{ fontWeight: 700 }}>{team.name}</Text>
          <Toolbar>
            <Button
              size="sm"
              variant="outline"
              disabled={!ircChannel || team.players.length === 0}
              onClick={() => void inviteList(team.players)}
            >
              <IconUserPlus size={14} />
              <span>{t("inviteTeam")}</span>
            </Button>
            {team.canRemove && onRemoveTeam ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => void onRemoveTeam(team.id)}
              >
                <IconUserMinus size={14} />
                <span>{t("removeTeam")}</span>
              </Button>
            ) : null}
          </Toolbar>
        </div>

        {team.players.length === 0 ? (
          <Text muted style={{ fontSize: "0.8125rem" }}>
            {t("noRosterPlayers")}
          </Text>
        ) : (
          <div className="ref-player-cards">
            {team.players.map((p) => {
              const avatarUrl = p.osuId ? `https://a.ppy.sh/${p.osuId}` : undefined
              const inLobby = Boolean(p.slot)
              const lobbyStatus: LobbySlotReadyStatus | null = p.slot
                ? (p.slot.status ?? (p.slot.ready ? "ready" : "not_ready"))
                : null
              const modCodes = p.slot?.mods?.length ? normalizeModList(p.slot.mods) : []
              const statusMeta = lobbyStatusChip(inLobby, lobbyStatus, t)
              return (
                <div
                  key={p.key}
                  className={`ref-player-card${inLobby ? " ref-player-card--in" : ""}`}
                >
                  <div className="ref-player-card__main">
                    <div className="ref-player-card__left">
                      <div className="ref-player-card__identity">
                        <Avatar size="lg">
                          {avatarUrl ? (
                            <AvatarImage src={avatarUrl} alt={p.displayName} />
                          ) : null}
                          <AvatarFallback>
                            {(p.displayName || "?").slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="ref-player-card__info">
                          <span className="ref-player-card__name">{p.displayName}</span>
                          {inLobby && p.slot ? (
                            <span className="ref-player-card__sub">
                              {t("playerSlot").replace("{slot}", String(p.slot.slot))}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="ref-player-card__actions">
                        <Button
                          size="sm"
                          variant={inLobby ? "ghost" : "secondary"}
                          disabled={!ircChannel || !p.username.trim()}
                          onClick={() => void inviteOne(p.username)}
                        >
                          <IconUserPlus size={14} />
                          <span>{t("invitePlayer")}</span>
                        </Button>
                        {p.discordMention ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              void navigator.clipboard?.writeText(p.discordMention!).then(() => {
                                setCopiedMentionKey(p.key)
                                window.setTimeout(() => setCopiedMentionKey(null), 1600)
                              })
                            }}
                          >
                            {copiedMentionKey === p.key ? (
                              <IconCheck size={14} />
                            ) : (
                              <IconBrandDiscord size={14} />
                            )}
                            <span>
                              {copiedMentionKey === p.key
                                ? t("copied")
                                : t("copyDiscordMention")}
                            </span>
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    <div className="ref-player-card__status">
                      <Badge variant="outline" className={statusMeta.className}>
                        {statusMeta.label}
                      </Badge>
                      {modCodes.length > 0 ? (
                        <div className="ref-player-card__mods">
                          {modCodes.map((mod) => (
                            <SlotChip key={mod} slot={mod} size="xs" />
                          ))}
                        </div>
                      ) : null}
                    </div>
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
            disabled={!ircChannel || allPlayers.length === 0}
            onClick={() => void inviteList(allPlayers)}
          >
            <IconUserPlus size={14} />
            <span>{t("inviteAll")}</span>
          </Button>
        </Toolbar>
      </Panel.Header>
      <Panel.Body>
        {qualifier && onAddTeam ? (
          <Toolbar className="ref-teams-add">
            <Select
              value={addTeamId || null}
              onValueChange={(next) => setAddTeamId(next ?? "")}
              disabled={busy || addOptions.length === 0}
            >
              <SelectTrigger size="sm">
                <SelectValue placeholder={t("addTeamPlaceholder")}>
                  {addTeamLabel ?? undefined}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {addOptions.map((team) => (
                  <SelectItem key={String(team.id)} value={String(team.id)}>
                    {team.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              variant="secondary"
              disabled={!addTeamId || busy}
              onClick={() => {
                if (!addTeamId) return
                void onAddTeam(addTeamId).then(() => setAddTeamId(""))
              }}
            >
              {t("addTeam")}
            </Button>
          </Toolbar>
        ) : null}

        {mergedByTeam.length === 0 ? (
          <Text muted>{t("noTeams")}</Text>
        ) : (
          <div className={`ref-teams-grid${qualifier ? " ref-teams-grid--multi" : ""}`}>
            {mergedByTeam.map((team) => (
              <div key={team.id}>{renderTeamColumn(team)}</div>
            ))}
          </div>
        )}
      </Panel.Body>
    </Panel>
  )
}
