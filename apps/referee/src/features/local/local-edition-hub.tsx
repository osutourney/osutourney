import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Panel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SlotChip,
  Stack,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconArrowLeft, IconPencil, IconPlus, IconSearch } from "@tabler/icons-react"
import { useEffect, useMemo, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import { createLocalMatch } from "../../lib/local/client"
import {
  removeLocalBeatmap,
  removeLocalMappool,
  removeLocalPlayer,
  removeLocalTeam,
  renameLocalEdition,
  updateLocalMatch,
  upsertLocalBeatmap,
  upsertLocalMappool,
  upsertLocalPlayer,
  upsertLocalTeam,
} from "../../lib/local/crud"
import { toRemoteLobby } from "../../lib/local/mappers"
import type {
  LocalBeatmap,
  LocalEditionBundle,
  LocalMatch,
  LocalMatchFormat,
  LocalPlayer,
  LocalTeam,
} from "../../lib/local/schema"
import { getLocalBundle, subscribeLocalStore } from "../../lib/local/store"
import type {
  OsuBeatmapLookup,
  RefereeRemoteClient,
  RemoteLobby,
  StaffEdition,
} from "../../lib/remote-api"
import { ConfirmActionDialog } from "../workspace/confirm-action-dialog"
import { LocalMatchDetail } from "./local-match-detail"
import { LocalMappoolGrid } from "./local-mappool-grid"

type LocalEditionHubProps = {
  t: (key: RefereeMessageKey) => string
  edition: StaffEdition
  remote: RefereeRemoteClient
  onBack: () => void
  onOpenMatch: (lobby: RemoteLobby, edition: StaffEdition) => void
}

type HubDialog =
  | "rename"
  | "team"
  | "member"
  | "mappool"
  | "beatmap"
  | "match"
  | null

type HubTab = "matches" | "mappools" | "teams"

type PendingRemove =
  | { kind: "beatmap"; poolId: string; beatmapId: string }
  | { kind: "mappool"; poolId: string }
  | { kind: "team"; teamId: string }
  | { kind: "player"; playerId: string }

export function LocalEditionHub({
  t,
  edition,
  remote,
  onBack,
  onOpenMatch,
}: LocalEditionHubProps) {
  const editionId = String(edition.id)
  const [bundle, setBundle] = useState<LocalEditionBundle | null>(() =>
    getLocalBundle(editionId),
  )
  const [tab, setTab] = useState<HubTab>("matches")
  const [dialog, setDialog] = useState<HubDialog>(null)
  const [detailMatchId, setDetailMatchId] = useState<string | null>(null)
  const [pendingRemove, setPendingRemove] = useState<PendingRemove | null>(null)
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null)
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null)
  const [editingMappoolId, setEditingMappoolId] = useState<string | null>(null)
  const [editingBeatmapId, setEditingBeatmapId] = useState<string | null>(null)
  const [editingMatchId, setEditingMatchId] = useState<string | null>(null)

  const [tournamentName, setTournamentName] = useState("")
  const [editionName, setEditionName] = useState("")
  const [teamName, setTeamName] = useState("")
  const [memberName, setMemberName] = useState("")
  const [memberOsuId, setMemberOsuId] = useState("")
  const [memberDiscordId, setMemberDiscordId] = useState("")
  const [memberDiscordUsername, setMemberDiscordUsername] = useState("")
  const [memberTeamId, setMemberTeamId] = useState("")
  const [poolName, setPoolName] = useState("")
  const [beatmapSlot, setBeatmapSlot] = useState("")
  const [beatmapOsuId, setBeatmapOsuId] = useState("")
  const [beatmapPoolId, setBeatmapPoolId] = useState("")
  const [beatmapTb, setBeatmapTb] = useState(false)
  const [lookup, setLookup] = useState<OsuBeatmapLookup | null>(null)
  const [lookupBusy, setLookupBusy] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [matchName, setMatchName] = useState("")
  const [matchFormat, setMatchFormat] = useState<LocalMatchFormat>("team_match")
  const [matchPoolId, setMatchPoolId] = useState("")
  const [redTeamId, setRedTeamId] = useState("")
  const [blueTeamId, setBlueTeamId] = useState("")

  useEffect(() => {
    const sync = () => setBundle(getLocalBundle(editionId))
    sync()
    return subscribeLocalStore(sync)
  }, [editionId])

  useEffect(() => {
    if (!bundle) return
    if (!memberTeamId && bundle.teams[0]) setMemberTeamId(bundle.teams[0].id)
    if (!beatmapPoolId && bundle.mappools[0]) setBeatmapPoolId(bundle.mappools[0].id)
    if (!matchPoolId && bundle.mappools[0]) setMatchPoolId(bundle.mappools[0].id)
  }, [bundle, memberTeamId, beatmapPoolId, matchPoolId])

  const lobbyByMatch = useMemo(() => {
    const map = new Map<string, LocalEditionBundle["lobbies"][number]>()
    for (const lobby of bundle?.lobbies ?? []) map.set(lobby.matchId, lobby)
    return map
  }, [bundle])

  const teamLabel = (id: string) => bundle?.teams.find((team) => team.id === id)?.name
  const mappoolLabel = (id: string) => bundle?.mappools.find((pool) => pool.id === id)?.name
  const formatLabel = (format: LocalMatchFormat) => {
    if (format === "qualifier") return t("localFormatQualifier")
    if (format === "play_all") return t("localFormatPlayAll")
    return t("localFormatTeamMatch")
  }

  function closeDialog() {
    setDialog(null)
    setLookup(null)
    setLookupError(null)
    setLookupBusy(false)
    setEditingTeamId(null)
    setEditingPlayerId(null)
    setEditingMappoolId(null)
    setEditingBeatmapId(null)
    setEditingMatchId(null)
  }

  function pendingRemoveBody(pending: PendingRemove): string {
    if (pending.kind === "beatmap") return t("localRemoveBeatmapConfirm")
    if (pending.kind === "mappool") return t("localRemoveMappoolConfirm")
    if (pending.kind === "team") return t("localRemoveTeamConfirm")
    return t("localRemovePlayerConfirm")
  }

  function confirmPendingRemove() {
    if (!pendingRemove) return
    if (pendingRemove.kind === "beatmap") {
      removeLocalBeatmap(editionId, pendingRemove.poolId, pendingRemove.beatmapId)
    } else if (pendingRemove.kind === "mappool") {
      removeLocalMappool(editionId, pendingRemove.poolId)
    } else if (pendingRemove.kind === "team") {
      removeLocalTeam(editionId, pendingRemove.teamId)
    } else {
      removeLocalPlayer(editionId, pendingRemove.playerId)
    }
    setPendingRemove(null)
  }

  function lookupFromBeatmap(bm: LocalBeatmap): OsuBeatmapLookup | null {
    const rawId = bm.osuBeatmapId
    if (rawId == null || rawId === "") return null
    const id = Number(rawId)
    if (!Number.isFinite(id)) return null
    return {
      id,
      beatmapSetId:
        bm.beatmapSetId != null && bm.beatmapSetId !== ""
          ? Number(bm.beatmapSetId)
          : null,
      title: bm.title,
      artist: bm.artist,
      difficulty: bm.version,
      mapper: bm.mapper,
      starRating: bm.sr,
      duration: bm.length,
      bpm: bm.bpm,
      cs: bm.cs,
      ar: bm.ar,
      od: bm.od,
      hp: bm.hp,
      maxCombo: bm.maxCombo,
      coverUrl: bm.coverUrl,
      songUrl: bm.songUrl,
    }
  }

  function openRename() {
    if (!bundle) return
    setTournamentName(bundle.tournament.name)
    setEditionName(bundle.edition.name)
    setDialog("rename")
  }

  function openTeam(team?: LocalTeam) {
    setEditingTeamId(team?.id ?? null)
    setTeamName(team?.name ?? "")
    setDialog("team")
  }

  function openMember(player?: LocalPlayer, teamId?: string) {
    setEditingPlayerId(player?.id ?? null)
    setMemberName(player?.osuUsername ?? player?.username ?? "")
    setMemberOsuId(player?.osuId ?? "")
    setMemberDiscordId(player?.discordId ?? "")
    setMemberDiscordUsername(player?.discordUsername ?? "")
    setMemberTeamId(
      player?.teamId ?? teamId ?? bundle?.teams[0]?.id ?? memberTeamId,
    )
    setDialog("member")
  }

  function openMappool(pool?: { id: string; name: string }) {
    setEditingMappoolId(pool?.id ?? null)
    setPoolName(pool?.name ?? "")
    setDialog("mappool")
  }

  function openBeatmap(poolId?: string, beatmap?: LocalBeatmap) {
    setEditingBeatmapId(beatmap?.id ?? null)
    setBeatmapSlot(beatmap?.slot ?? "")
    setBeatmapOsuId(
      beatmap?.osuBeatmapId != null ? String(beatmap.osuBeatmapId) : "",
    )
    setBeatmapTb(Boolean(beatmap?.tiebreaker))
    setLookup(beatmap ? lookupFromBeatmap(beatmap) : null)
    setLookupError(null)
    if (poolId) setBeatmapPoolId(poolId)
    else if (bundle?.mappools[0]) setBeatmapPoolId(bundle.mappools[0].id)
    setDialog("beatmap")
  }

  function openMatch(match?: LocalMatch) {
    const lobby = match ? lobbyByMatch.get(match.id) : undefined
    setEditingMatchId(match?.id ?? null)
    setMatchName(match?.name ?? "")
    setMatchFormat(match?.format ?? "team_match")
    setMatchPoolId(
      match?.mappoolId ?? lobby?.mappoolId ?? bundle?.mappools[0]?.id ?? "",
    )
    setRedTeamId(match?.homeTeamId ?? lobby?.redTeamId ?? "")
    setBlueTeamId(match?.awayTeamId ?? lobby?.blueTeamId ?? "")
    setDialog("match")
  }

  async function handleFetchBeatmap() {
    const id = beatmapOsuId.trim()
    if (!id) return
    setLookupBusy(true)
    setLookupError(null)
    try {
      const found = await remote.lookupOsuBeatmap(id)
      setLookup(found)
    } catch {
      setLookup(null)
      setLookupError(t("localFetchBeatmapFailed"))
    } finally {
      setLookupBusy(false)
    }
  }

  if (!bundle) {
    return (
      <Stack spacing="loose">
        <Button type="button" variant="ghost" onClick={onBack}>
          <IconArrowLeft size={16} />
          <span>{t("localHubBack")}</span>
        </Button>
        <EmptyState title={t("localEmpty")} />
      </Stack>
    )
  }

  const detailMatch = detailMatchId
    ? bundle.matches.find((m) => m.id === detailMatchId) ?? null
    : null

  function handleRename() {
    renameLocalEdition(editionId, { tournamentName, editionName })
    closeDialog()
  }

  function handleSaveTeam() {
    if (!teamName.trim()) return
    upsertLocalTeam(editionId, {
      id: editingTeamId ?? undefined,
      name: teamName,
    })
    closeDialog()
  }

  function handleSaveMember() {
    if (!memberName.trim() || !memberTeamId) return
    const osuUsername = memberName.trim()
    upsertLocalPlayer(editionId, {
      id: editingPlayerId ?? undefined,
      teamId: memberTeamId,
      username: osuUsername,
      osuUsername,
      osuId: memberOsuId.trim() || null,
      discordId: memberDiscordId.trim() || null,
      discordUsername: memberDiscordUsername.trim() || null,
    })
    closeDialog()
  }

  function handleSaveMappool() {
    if (!poolName.trim()) return
    upsertLocalMappool(editionId, {
      id: editingMappoolId ?? undefined,
      name: poolName,
    })
    closeDialog()
  }

  function handleSaveBeatmap() {
    if (!bundle || !beatmapSlot.trim() || !beatmapPoolId) return
    const existing = editingBeatmapId
      ? bundle.mappools
          .flatMap((pool) => pool.beatmaps)
          .find((bm) => bm.id === editingBeatmapId)
      : undefined
    upsertLocalBeatmap(editionId, beatmapPoolId, {
      id: editingBeatmapId ?? undefined,
      slot: beatmapSlot,
      osuBeatmapId:
        lookup?.id ?? (beatmapOsuId.trim() || existing?.osuBeatmapId),
      beatmapSetId: lookup?.beatmapSetId ?? existing?.beatmapSetId,
      title: lookup?.title ?? existing?.title,
      artist: lookup?.artist ?? existing?.artist,
      version: lookup?.difficulty ?? existing?.version,
      mapper: lookup?.mapper ?? existing?.mapper,
      sr: lookup?.starRating ?? existing?.sr,
      bpm: lookup?.bpm ?? existing?.bpm,
      length: lookup?.duration ?? existing?.length,
      cs: lookup?.cs ?? existing?.cs,
      ar: lookup?.ar ?? existing?.ar,
      od: lookup?.od ?? existing?.od,
      hp: lookup?.hp ?? existing?.hp,
      maxCombo: lookup?.maxCombo ?? existing?.maxCombo,
      coverUrl: lookup?.coverUrl ?? existing?.coverUrl,
      songUrl: lookup?.songUrl ?? existing?.songUrl,
      tiebreaker: beatmapTb || undefined,
      unbannable: beatmapTb || undefined,
      unprotectable: beatmapTb || undefined,
    })
    closeDialog()
  }

  function handleSaveMatch() {
    if (!bundle || !matchPoolId) return
    if (matchFormat === "team_match" && (!redTeamId || !blueTeamId)) return
    const payload = {
      name: matchName.trim() || "Match",
      format: matchFormat,
      homeTeamId: matchFormat === "team_match" ? redTeamId : null,
      awayTeamId: matchFormat === "team_match" ? blueTeamId : null,
      teamIds:
        matchFormat === "team_match" ? [] : bundle.teams.map((team) => team.id),
      mappoolId: matchPoolId,
    }
    if (editingMatchId) {
      updateLocalMatch(editionId, editingMatchId, payload)
      closeDialog()
      return
    }
    const created = createLocalMatch({
      editionId,
      ...payload,
      rules: {
        format: matchFormat,
        draft: bundle.edition.matchRules.draft,
      },
    })
    closeDialog()
    onOpenMatch(created.lobby, created.edition)
  }

  function openExisting(match: LocalMatch) {
    const lobby = lobbyByMatch.get(match.id)
    if (!lobby) return
    if (match.status === "closed" || match.status === "forfeit") {
      setDetailMatchId(match.id)
      return
    }
    onOpenMatch(toRemoteLobby(lobby, editionId, match), edition)
  }

  return (
    <Stack spacing="loose" className="ref-local-hub">
      <div className="ref-local-section__head">
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          <IconArrowLeft size={16} />
          <span>{t("localHubBack")}</span>
        </Button>
        <Badge variant="secondary">{t("localBadge")}</Badge>
      </div>

      <div className="ref-local-row">
        <div>
          <Text style={{ fontWeight: 700, fontSize: "1.25rem" }}>{t("localHubTitle")}</Text>
          <Text muted>
            {bundle.tournament.name}
            {bundle.edition.name !== bundle.tournament.name
              ? ` · ${bundle.edition.name}`
              : ""}
          </Text>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={openRename}>
          <IconPencil size={15} />
          <span>{t("localEditEdition")}</span>
        </Button>
      </div>

      <Tabs value={tab} onValueChange={(next) => setTab(String(next) as HubTab)}>
        <TabsList full>
          <TabsTrigger value="matches">{t("localTabMatches")}</TabsTrigger>
          <TabsTrigger value="mappools">{t("localTabMappools")}</TabsTrigger>
          <TabsTrigger value="teams">{t("localTabTeams")}</TabsTrigger>
        </TabsList>

        <TabsContent value="matches">
          <Panel>
            <Panel.Header>
              <div className="ref-local-row">
                <Text style={{ fontWeight: 600 }}>{t("localMatchesTitle")}</Text>
                <Button type="button" size="sm" onClick={() => openMatch()}>
                  <IconPlus size={15} />
                  <span>{t("localCreateMatch")}</span>
                </Button>
              </div>
            </Panel.Header>
            <Panel.Body>
              {bundle.matches.length === 0 ? (
                <EmptyState title={t("editionMatchesEmpty")} />
              ) : (
                <Stack spacing="loose">
                  {bundle.matches.map((match) => (
                    <div key={match.id} className="ref-local-row">
                      <div>
                        <Text style={{ fontWeight: 600 }}>{match.name}</Text>
                        <Text muted>
                          {formatLabel(match.format)}
                          {match.status !== "open" ? ` · ${t("localMatchClosed")}` : ""}
                        </Text>
                      </div>
                      <div className="ref-local-section__actions">
                        {match.status === "open" ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openMatch(match)}
                            >
                              <IconPencil size={15} />
                              <span>{t("localEdit")}</span>
                            </Button>
                            <Button type="button" size="sm" onClick={() => openExisting(match)}>
                              {t("localMatchOpen")}
                            </Button>
                          </>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setDetailMatchId(match.id)}
                          >
                            {t("localMatchDetail")}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </Stack>
              )}
            </Panel.Body>
          </Panel>
        </TabsContent>

        <TabsContent value="mappools">
          <Stack spacing="loose">
            <div className="ref-local-section__actions">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={bundle.mappools.length === 0}
                onClick={() => openBeatmap()}
              >
                <IconPlus size={15} />
                <span>{t("localAddBeatmap")}</span>
              </Button>
              <Button type="button" size="sm" onClick={() => openMappool()}>
                <IconPlus size={15} />
                <span>{t("localAddMappool")}</span>
              </Button>
            </div>
            {bundle.mappools.length === 0 ? (
              <EmptyState title={t("localNoMappool")} />
            ) : (
              bundle.mappools.map((pool) => (
                <Panel key={pool.id}>
                  <Panel.Header>
                    <div className="ref-local-row">
                      <Text style={{ fontWeight: 600 }}>{pool.name}</Text>
                      <div className="ref-local-section__actions">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openBeatmap(pool.id)}
                        >
                          <IconPlus size={15} />
                          <span>{t("localAddBeatmap")}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openMappool(pool)}
                        >
                          <IconPencil size={15} />
                          <span>{t("localEdit")}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            setPendingRemove({ kind: "mappool", poolId: pool.id })
                          }}
                        >
                          {t("localRemove")}
                        </Button>
                      </div>
                    </div>
                  </Panel.Header>
                  <Panel.Body>
                    <LocalMappoolGrid
                      t={t}
                      beatmaps={pool.beatmaps}
                      onEdit={(beatmapId) => {
                        const beatmap = pool.beatmaps.find((bm) => bm.id === beatmapId)
                        if (!beatmap) return
                        openBeatmap(pool.id, beatmap)
                      }}
                      onRemove={(beatmapId) =>
                        setPendingRemove({
                          kind: "beatmap",
                          poolId: pool.id,
                          beatmapId,
                        })
                      }
                    />
                  </Panel.Body>
                </Panel>
              ))
            )}
          </Stack>
        </TabsContent>

        <TabsContent value="teams">
          <Stack spacing="loose">
            <div className="ref-local-section__actions">
              <Button type="button" size="sm" onClick={() => openTeam()}>
                <IconPlus size={15} />
                <span>{t("localAddTeam")}</span>
              </Button>
            </div>
            {bundle.teams.length === 0 ? (
              <EmptyState title={t("localNoTeams")} />
            ) : (
              bundle.teams.map((team) => {
                const members = bundle.players.filter((p) => p.teamId === team.id)
                return (
                  <Panel key={team.id} className="ref-local-team">
                    <Panel.Header>
                      <div className="ref-local-row">
                        <div>
                          <Text style={{ fontWeight: 600 }}>{team.name}</Text>
                          <Text muted>
                            {t("localMembers")}: {members.length}
                          </Text>
                        </div>
                        <div className="ref-local-section__actions">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openMember(undefined, team.id)}
                          >
                            <IconPlus size={15} />
                            <span>{t("localAddMember")}</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openTeam(team)}
                          >
                            <IconPencil size={15} />
                            <span>{t("localEdit")}</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={(event) => {
                              event.preventDefault()
                              event.stopPropagation()
                              setPendingRemove({ kind: "team", teamId: team.id })
                            }}
                          >
                            {t("localRemove")}
                          </Button>
                        </div>
                      </div>
                    </Panel.Header>
                    <Panel.Body>
                      {members.length === 0 ? (
                        <Text muted>{t("localNoMembers")}</Text>
                      ) : (
                        <ul className="ref-local-team__roster">
                          {members.map((player) => (
                            <li key={player.id} className="ref-local-team__member">
                              <div className="ref-local-team__member-main">
                                <Text style={{ fontWeight: 600 }}>
                                  {player.osuUsername ?? player.username}
                                </Text>
                                <Text muted className="ref-local-team__meta">
                                  {[
                                    player.osuId ? `osu #${player.osuId}` : null,
                                    player.discordUsername
                                      ? `@${player.discordUsername}`
                                      : player.discordId
                                        ? `Discord ${player.discordId}`
                                        : null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ") || "—"}
                                </Text>
                              </div>
                              <div className="ref-local-section__actions">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openMember(player)}
                                >
                                  <IconPencil size={15} />
                                  <span>{t("localEdit")}</span>
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={(event) => {
                                    event.preventDefault()
                                    event.stopPropagation()
                                    setPendingRemove({
                                      kind: "player",
                                      playerId: player.id,
                                    })
                                  }}
                                >
                                  {t("localRemove")}
                                </Button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Panel.Body>
                  </Panel>
                )
              })
            )}
            {bundle.players.some((p) => !p.teamId) ? (
              <Panel className="ref-local-team ref-local-team--orphan">
                <Panel.Header>
                  <Text style={{ fontWeight: 600 }}>{t("localUnassignedMembers")}</Text>
                </Panel.Header>
                <Panel.Body>
                  <ul className="ref-local-team__roster">
                    {bundle.players
                      .filter((p) => !p.teamId)
                      .map((player) => (
                        <li key={player.id} className="ref-local-team__member">
                          <div className="ref-local-team__member-main">
                            <Text style={{ fontWeight: 600 }}>
                              {player.osuUsername ?? player.username}
                            </Text>
                          </div>
                          <div className="ref-local-section__actions">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openMember(player)}
                            >
                              <IconPencil size={15} />
                              <span>{t("localEdit")}</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setPendingRemove({
                                  kind: "player",
                                  playerId: player.id,
                                })
                              }
                            >
                              {t("localRemove")}
                            </Button>
                          </div>
                        </li>
                      ))}
                  </ul>
                </Panel.Body>
              </Panel>
            ) : null}
          </Stack>
        </TabsContent>
      </Tabs>

      <Dialog open={dialog === "rename"} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("localEditEdition")}</DialogTitle>
          </DialogHeader>
          <Stack spacing="loose">
            <label className="ref-local-field">
              <span>{t("localTournamentName")}</span>
              <Input value={tournamentName} onChange={(e) => setTournamentName(e.target.value)} />
            </label>
            <label className="ref-local-field">
              <span>{t("localEditionName")}</span>
              <Input value={editionName} onChange={(e) => setEditionName(e.target.value)} />
            </label>
            <Toolbar>
              <Button type="button" variant="outline" onClick={closeDialog}>
                {t("cancel")}
              </Button>
              <Button
                type="button"
                onClick={handleRename}
                disabled={!tournamentName.trim() || !editionName.trim()}
              >
                {t("localSave")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "team"} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingTeamId ? t("localEditTeam") : t("localAddTeam")}
            </DialogTitle>
          </DialogHeader>
          <Stack spacing="loose">
            <label className="ref-local-field">
              <span>{t("localTeamName")}</span>
              <Input
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder={t("localTeamName")}
              />
            </label>
            <Toolbar>
              <Button type="button" variant="outline" onClick={closeDialog}>
                {t("cancel")}
              </Button>
              <Button type="button" onClick={handleSaveTeam} disabled={!teamName.trim()}>
                {t("localSave")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "member"} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingPlayerId ? t("localEditMember") : t("localAddMember")}
            </DialogTitle>
          </DialogHeader>
          <Stack spacing="loose">
            <label className="ref-local-field">
              <span>{t("localTeamsTitle")}</span>
              <Select value={memberTeamId || null} onValueChange={(v) => setMemberTeamId(v ?? "")}>
                <SelectTrigger>
                  <SelectValue placeholder={t("localTeamsTitle")}>
                    {teamLabel(memberTeamId)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {bundle.teams.map((team) => (
                    <SelectItem key={team.id} value={team.id}>
                      {team.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="ref-local-field">
              <span>{t("localMemberName")}</span>
              <Input
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder={t("localMemberName")}
              />
            </label>
            <label className="ref-local-field">
              <span>{t("localOsuId")}</span>
              <Input
                value={memberOsuId}
                onChange={(e) => setMemberOsuId(e.target.value)}
                placeholder={t("localOsuId")}
              />
            </label>
            <label className="ref-local-field">
              <span>{t("localDiscordId")}</span>
              <Input
                value={memberDiscordId}
                onChange={(e) => setMemberDiscordId(e.target.value)}
                placeholder={t("localDiscordId")}
              />
            </label>
            <label className="ref-local-field">
              <span>{t("localDiscordUsername")}</span>
              <Input
                value={memberDiscordUsername}
                onChange={(e) => setMemberDiscordUsername(e.target.value)}
                placeholder={t("localDiscordUsername")}
              />
            </label>
            <Toolbar>
              <Button type="button" variant="outline" onClick={closeDialog}>
                {t("cancel")}
              </Button>
              <Button
                type="button"
                onClick={handleSaveMember}
                disabled={!memberName.trim() || !memberTeamId}
              >
                {t("localSave")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "mappool"} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingMappoolId ? t("localEditMappool") : t("localAddMappool")}
            </DialogTitle>
          </DialogHeader>
          <Stack spacing="loose">
            <label className="ref-local-field">
              <span>{t("localMappoolName")}</span>
              <Input
                value={poolName}
                onChange={(e) => setPoolName(e.target.value)}
                placeholder={t("localMappoolName")}
              />
            </label>
            <Toolbar>
              <Button type="button" variant="outline" onClick={closeDialog}>
                {t("cancel")}
              </Button>
              <Button type="button" onClick={handleSaveMappool} disabled={!poolName.trim()}>
                {t("localSave")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "beatmap"} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent className="ref-local-beatmap-dialog">
          <DialogHeader>
            <DialogTitle>
              {editingBeatmapId ? t("localEditBeatmap") : t("localAddBeatmap")}
            </DialogTitle>
          </DialogHeader>
          <Stack spacing="loose">
            <label className="ref-local-field">
              <span>{t("localPickMappool")}</span>
              <Select value={beatmapPoolId || null} onValueChange={(v) => setBeatmapPoolId(v ?? "")}>
                <SelectTrigger>
                  <SelectValue placeholder={t("localPickMappool")}>
                    {mappoolLabel(beatmapPoolId)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {bundle.mappools.map((pool) => (
                    <SelectItem key={pool.id} value={pool.id}>
                      {pool.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="ref-local-field">
              <span>{t("localOsuBeatmapId")}</span>
              <div className="ref-local-inline">
                <Input
                  value={beatmapOsuId}
                  onChange={(e) => {
                    setBeatmapOsuId(e.target.value)
                    setLookup(null)
                    setLookupError(null)
                  }}
                  placeholder={t("localOsuBeatmapId")}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!beatmapOsuId.trim() || lookupBusy}
                  loading={lookupBusy}
                  onClick={() => void handleFetchBeatmap()}
                >
                  <IconSearch size={15} />
                  <span>
                    {lookupBusy ? t("localFetchingBeatmap") : t("localFetchBeatmap")}
                  </span>
                </Button>
              </div>
            </label>
            {lookupError ? (
              <Text className="ref-local-section__error">{lookupError}</Text>
            ) : null}
            {lookup ? (
              <div className="ref-local-beatmap-preview">
                <Text style={{ fontWeight: 600 }}>{t("localBeatmapPreview")}</Text>
                <article className="beatmap-card beatmap-card--portal">
                  <div className="beatmap-card__media">
                    {lookup.coverUrl ? (
                      <img
                        src={lookup.coverUrl}
                        alt=""
                        className="beatmap-card__cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="beatmap-card__cover beatmap-card__cover--empty">
                        {t("localNoCover")}
                      </div>
                    )}
                    {beatmapSlot ? (
                      <SlotChip slot={beatmapSlot} className="beatmap-card__slot" />
                    ) : null}
                  </div>
                  <div className="beatmap-card__body">
                    <div className="beatmap-card__title">
                      <span className="beatmap-card__name">
                        {lookup.title ?? `Beatmap #${lookup.id}`}
                      </span>
                      {lookup.difficulty ? (
                        <span className="beatmap-card__diff">[{lookup.difficulty}]</span>
                      ) : null}
                    </div>
                    <div className="beatmap-card__sub">
                      {[lookup.artist, lookup.mapper].filter(Boolean).join(" · ")}
                    </div>
                    <div className="beatmap-card__stats">
                      <span className="beatmap-card__stat">
                        ★{" "}
                        {lookup.starRating != null
                          ? Number(lookup.starRating).toFixed(2)
                          : "—"}
                      </span>
                      <span className="beatmap-card__stat">
                        BPM {lookup.bpm != null ? Math.round(lookup.bpm) : "—"}
                      </span>
                      <span className="beatmap-card__stat">#{lookup.id}</span>
                    </div>
                  </div>
                </article>
              </div>
            ) : null}
            <label className="ref-local-field">
              <span>{t("localSlot")}</span>
              <Input
                value={beatmapSlot}
                onChange={(e) => setBeatmapSlot(e.target.value)}
                placeholder="NM1"
              />
            </label>
            <label className="ref-local-field ref-local-field--row">
              <span>{t("localTiebreaker")}</span>
              <Switch checked={beatmapTb} onCheckedChange={setBeatmapTb} />
            </label>
            <Toolbar>
              <Button type="button" variant="outline" onClick={closeDialog}>
                {t("cancel")}
              </Button>
              <Button
                type="button"
                onClick={handleSaveBeatmap}
                disabled={!beatmapSlot.trim() || !beatmapPoolId}
              >
                {t("localSave")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "match"} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingMatchId ? t("localEditMatch") : t("localCreateMatch")}
            </DialogTitle>
          </DialogHeader>
          <Stack spacing="loose">
            <label className="ref-local-field">
              <span>{t("localMatchName")}</span>
              <Input value={matchName} onChange={(e) => setMatchName(e.target.value)} />
            </label>
            <label className="ref-local-field">
              <span>{t("localMatchFormat")}</span>
              <Select
                value={matchFormat}
                onValueChange={(v) => setMatchFormat((v as LocalMatchFormat) ?? "team_match")}
              >
                <SelectTrigger>
                  <SelectValue>{formatLabel(matchFormat)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="team_match">{t("localFormatTeamMatch")}</SelectItem>
                  <SelectItem value="qualifier">{t("localFormatQualifier")}</SelectItem>
                  <SelectItem value="play_all">{t("localFormatPlayAll")}</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <label className="ref-local-field">
              <span>{t("localPickMappool")}</span>
              <Select value={matchPoolId || null} onValueChange={(v) => setMatchPoolId(v ?? "")}>
                <SelectTrigger>
                  <SelectValue placeholder={t("localPickMappool")}>
                    {mappoolLabel(matchPoolId)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {bundle.mappools.map((pool) => (
                    <SelectItem key={pool.id} value={pool.id}>
                      {pool.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            {matchFormat === "team_match" ? (
              <>
                <label className="ref-local-field">
                  <span>{t("localPickRed")}</span>
                  <Select value={redTeamId || null} onValueChange={(v) => setRedTeamId(v ?? "")}>
                    <SelectTrigger>
                      <SelectValue placeholder={t("localPickRed")}>
                        {teamLabel(redTeamId)}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {bundle.teams.map((team) => (
                        <SelectItem key={team.id} value={team.id}>
                          {team.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
                <label className="ref-local-field">
                  <span>{t("localPickBlue")}</span>
                  <Select value={blueTeamId || null} onValueChange={(v) => setBlueTeamId(v ?? "")}>
                    <SelectTrigger>
                      <SelectValue placeholder={t("localPickBlue")}>
                        {teamLabel(blueTeamId)}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {bundle.teams.map((team) => (
                        <SelectItem key={team.id} value={team.id}>
                          {team.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
              </>
            ) : null}
            {!bundle.mappools.length ? <Text muted>{t("localNoMappool")}</Text> : null}
            {matchFormat === "team_match" && bundle.teams.length < 2 ? (
              <Text muted>{t("localNoTeams")}</Text>
            ) : null}
            <Toolbar>
              <Button type="button" variant="outline" onClick={closeDialog}>
                {t("cancel")}
              </Button>
              <Button
                type="button"
                disabled={
                  !matchPoolId ||
                  (matchFormat === "team_match" &&
                    (!redTeamId || !blueTeamId || redTeamId === blueTeamId))
                }
                onClick={handleSaveMatch}
              >
                {editingMatchId ? t("localSave") : t("localCreateMatch")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(detailMatch)}
        onOpenChange={(open) => {
          if (!open) setDetailMatchId(null)
        }}
      >
        <DialogContent>
          {detailMatch ? (
            <LocalMatchDetail t={t} bundle={bundle} match={detailMatch} />
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmActionDialog
        open={Boolean(pendingRemove)}
        title={t("localRemoveConfirmTitle")}
        body={pendingRemove ? pendingRemoveBody(pendingRemove) : ""}
        cancelLabel={t("cancel")}
        confirmLabel={t("localRemove")}
        onOpenChange={(open) => {
          if (!open) setPendingRemove(null)
        }}
        onConfirm={confirmPendingRemove}
      />
    </Stack>
  )
}
