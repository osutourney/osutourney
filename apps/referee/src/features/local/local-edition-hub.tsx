import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  EmptyState,
  Input,
  PropField,
  PropGrid,
  Stack,
  Tabs,
  TabsList,
  TabsTrigger,
  Text,
} from '@osutourney/ui';
import { IconArrowLeft, IconPencil } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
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
import type { PendingRemove, HubDialog } from './local-hub-types';
import { LocalFormDialog } from './local-form-dialog';
import { LocalTeamsTab } from './local-teams-tab';
import { LocalMappoolsTab } from './local-mappools-tab';
import { LocalMatchesTab } from './local-matches-tab';
import { LocalTeamDialog } from './local-team-dialog';
import { LocalBeatmapDialog } from './local-beatmap-dialog';
import { LocalMatchDialog } from './local-match-dialog';

type LocalEditionHubProps = {
  t: (key: RefereeMessageKey) => string
  edition: StaffEdition
  remote: RefereeRemoteClient
  onBack: () => void
  onOpenMatch: (lobby: RemoteLobby, edition: StaffEdition) => void
}

type HubTab = "matches" | "mappools" | "teams"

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

        <LocalTeamsTab
          t={t}
          openMatch={openMatch}
          bundle={bundle}
          formatLabel={formatLabel}
          openExisting={openExisting}
          setDetailMatchId={setDetailMatchId}
        />

        <LocalMappoolsTab
          bundle={bundle}
          openBeatmap={openBeatmap}
          t={t}
          openMappool={openMappool}
          setPendingRemove={setPendingRemove}
        />

        <LocalMatchesTab
          openTeam={openTeam}
          t={t}
          bundle={bundle}
          openMember={openMember}
          setPendingRemove={setPendingRemove}
        />
      </Tabs>

      <LocalFormDialog
        open={dialog === "rename"}
        title={t("localEditEdition")}
        onClose={closeDialog}
        onSubmit={handleRename}
        canSubmit={Boolean(tournamentName.trim() && editionName.trim())}
        cancelLabel={t("cancel")}
        submitLabel={t("localSave")}
      >
        <PropGrid columns={2}>
          <PropField label={t("localTournamentName")} htmlFor="local-tournament-name">
            <Input id="local-tournament-name" value={tournamentName} onChange={(e) => setTournamentName(e.target.value)} />
          </PropField>
          <PropField label={t("localEditionName")} htmlFor="local-edition-name">
            <Input id="local-edition-name" value={editionName} onChange={(e) => setEditionName(e.target.value)} />
          </PropField>
        </PropGrid>
      </LocalFormDialog>

      <LocalFormDialog
        open={dialog === "team"}
        title={editingTeamId ? t("localEditTeam") : t("localAddTeam")}
        onClose={closeDialog}
        onSubmit={handleSaveTeam}
        canSubmit={Boolean(teamName.trim())}
        cancelLabel={t("cancel")}
        submitLabel={t("localSave")}
      >
        <PropField label={t("localTeamName")} htmlFor="local-team-name">
          <Input id="local-team-name" autoFocus value={teamName} onChange={(e) => setTeamName(e.target.value)} />
        </PropField>
      </LocalFormDialog>

      <LocalTeamDialog
        dialog={dialog}
        editingPlayerId={editingPlayerId}
        t={t}
        closeDialog={closeDialog}
        handleSaveMember={handleSaveMember}
        memberName={memberName}
        memberTeamId={memberTeamId}
        setMemberName={setMemberName}
        memberOsuId={memberOsuId}
        setMemberOsuId={setMemberOsuId}
        setMemberTeamId={setMemberTeamId}
        teamLabel={teamLabel}
        bundle={bundle}
        memberDiscordId={memberDiscordId}
        memberDiscordUsername={memberDiscordUsername}
        setMemberDiscordId={setMemberDiscordId}
        setMemberDiscordUsername={setMemberDiscordUsername}
      />

      <LocalFormDialog
        open={dialog === "mappool"}
        title={editingMappoolId ? t("localEditMappool") : t("localAddMappool")}
        onClose={closeDialog}
        onSubmit={handleSaveMappool}
        canSubmit={Boolean(poolName.trim())}
        cancelLabel={t("cancel")}
        submitLabel={t("localSave")}
      >
        <PropField label={t("localMappoolName")} htmlFor="local-pool-name">
          <Input id="local-pool-name" autoFocus value={poolName} onChange={(e) => setPoolName(e.target.value)} />
        </PropField>
      </LocalFormDialog>

      <LocalBeatmapDialog
        dialog={dialog}
        editingBeatmapId={editingBeatmapId}
        t={t}
        closeDialog={closeDialog}
        handleSaveBeatmap={handleSaveBeatmap}
        beatmapSlot={beatmapSlot}
        beatmapPoolId={beatmapPoolId}
        beatmapOsuId={beatmapOsuId}
        setBeatmapOsuId={setBeatmapOsuId}
        setLookup={setLookup}
        setLookupError={setLookupError}
        lookupBusy={lookupBusy}
        handleFetchBeatmap={handleFetchBeatmap}
        lookupError={lookupError}
        lookup={lookup}
        setBeatmapPoolId={setBeatmapPoolId}
        mappoolLabel={mappoolLabel}
        bundle={bundle}
        setBeatmapSlot={setBeatmapSlot}
        beatmapTb={beatmapTb}
        setBeatmapTb={setBeatmapTb}
      />

      <LocalMatchDialog
        dialog={dialog}
        editingMatchId={editingMatchId}
        t={t}
        closeDialog={closeDialog}
        handleSaveMatch={handleSaveMatch}
        matchPoolId={matchPoolId}
        matchFormat={matchFormat}
        redTeamId={redTeamId}
        blueTeamId={blueTeamId}
        matchName={matchName}
        setMatchName={setMatchName}
        bundle={bundle}
        setMatchPoolId={setMatchPoolId}
        mappoolLabel={mappoolLabel}
        setMatchFormat={setMatchFormat}
        setRedTeamId={setRedTeamId}
        teamLabel={teamLabel}
        setBlueTeamId={setBlueTeamId}
      />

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
