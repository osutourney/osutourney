import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  EmptyState,
  Stack,
  Tabs,
  TabsList,
  TabsTrigger,
  Text,
} from '@osutourney/ui';
import { IconArrowLeft, IconPencil } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import type { RefereeMessageKey } from "../../lib/i18n"
import {
  removeLocalBeatmap,
  removeLocalMappool,
  removeLocalPlayer,
  removeLocalTeam,
} from "../../lib/local/crud"
import { toRemoteLobby } from "../../lib/local/mappers"
import type {
  LocalEditionBundle,
  LocalMatch,
  LocalMatchFormat,
} from "../../lib/local/schema"
import type {
  RefereeRemoteClient,
  RemoteLobby,
  StaffEdition,
} from "../../lib/remote-api"
import { ConfirmActionDialog } from "../workspace/confirm-action-dialog"
import { LocalMatchDetail } from "./local-match-detail"
import type { PendingRemove, HubDialog } from './local-hub-types';
import { formatMessageKey, pendingRemoveMessageKey } from './local-hub-logic';
import { LocalTeamsTab } from './local-teams-tab';
import { LocalMappoolsTab } from './local-mappools-tab';
import { LocalMatchesTab } from './local-matches-tab';
import { LocalTeamDialog } from './local-team-dialog';
import { LocalBeatmapDialog } from './local-beatmap-dialog';
import { LocalMatchDialog } from './local-match-dialog';
import { LocalMappoolDialog, LocalRenameDialog, LocalTeamNameDialog } from './local-name-dialogs';
import { useLocalBeatmapForm } from './use-local-beatmap-form';
import { useLocalBundle } from './use-local-bundle';
import { useLocalMatchForm } from './use-local-match-form';
import { useLocalMemberForm } from './use-local-member-form';
import { useLocalNameForms } from './use-local-name-forms';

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
  const bundle = useLocalBundle(editionId)
  const [tab, setTab] = useState<HubTab>("matches")
  const [dialog, setDialog] = useState<HubDialog>(null)
  const [detailMatchId, setDetailMatchId] = useState<string | null>(null)
  const [pendingRemove, setPendingRemove] = useState<PendingRemove | null>(null)

  const lobbyByMatch = useMemo(() => {
    const map = new Map<string, LocalEditionBundle["lobbies"][number]>()
    for (const lobby of bundle?.lobbies ?? []) map.set(lobby.matchId, lobby)
    return map
  }, [bundle])

  const formInput = { editionId, bundle, setDialog, closeDialog }
  const nameForms = useLocalNameForms(formInput)
  const memberForm = useLocalMemberForm(formInput)
  const beatmapForm = useLocalBeatmapForm({ ...formInput, t, remote })
  const matchForm = useLocalMatchForm({ ...formInput, lobbyByMatch, onOpenMatch })

  const { memberTeamId, setMemberTeamId } = memberForm
  const { beatmapPoolId, setBeatmapPoolId } = beatmapForm
  const { matchPoolId, setMatchPoolId } = matchForm

  // Preselect the first team and mappool once there is one.
  useEffect(() => {
    if (!bundle) return
    if (!memberTeamId && bundle.teams[0]) setMemberTeamId(bundle.teams[0].id)
    if (!beatmapPoolId && bundle.mappools[0]) setBeatmapPoolId(bundle.mappools[0].id)
    if (!matchPoolId && bundle.mappools[0]) setMatchPoolId(bundle.mappools[0].id)
  }, [bundle, memberTeamId, beatmapPoolId, matchPoolId])

  const teamLabel = (id: string) => bundle?.teams.find((team) => team.id === id)?.name
  const mappoolLabel = (id: string) => bundle?.mappools.find((pool) => pool.id === id)?.name
  const formatLabel = (format: LocalMatchFormat) => t(formatMessageKey(format))

  function closeDialog() {
    setDialog(null)
    nameForms.reset()
    memberForm.reset()
    beatmapForm.reset()
    matchForm.reset()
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
        <Button type="button" size="sm" variant="outline" onClick={nameForms.openRename}>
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
          openMatch={matchForm.openMatch}
          bundle={bundle}
          formatLabel={formatLabel}
          openExisting={openExisting}
          setDetailMatchId={setDetailMatchId}
        />

        <LocalMappoolsTab
          bundle={bundle}
          openBeatmap={beatmapForm.openBeatmap}
          t={t}
          openMappool={nameForms.openMappool}
          setPendingRemove={setPendingRemove}
        />

        <LocalMatchesTab
          openTeam={nameForms.openTeam}
          t={t}
          bundle={bundle}
          openMember={memberForm.openMember}
          setPendingRemove={setPendingRemove}
        />
      </Tabs>

      <LocalRenameDialog t={t} dialog={dialog} closeDialog={closeDialog} forms={nameForms} />

      <LocalTeamNameDialog t={t} dialog={dialog} closeDialog={closeDialog} forms={nameForms} />

      <LocalTeamDialog
        dialog={dialog}
        editingPlayerId={memberForm.editingPlayerId}
        t={t}
        closeDialog={closeDialog}
        handleSaveMember={memberForm.handleSaveMember}
        memberName={memberForm.memberName}
        memberTeamId={memberForm.memberTeamId}
        setMemberName={memberForm.setMemberName}
        memberOsuId={memberForm.memberOsuId}
        setMemberOsuId={memberForm.setMemberOsuId}
        setMemberTeamId={memberForm.setMemberTeamId}
        teamLabel={teamLabel}
        bundle={bundle}
        memberDiscordId={memberForm.memberDiscordId}
        memberDiscordUsername={memberForm.memberDiscordUsername}
        setMemberDiscordId={memberForm.setMemberDiscordId}
        setMemberDiscordUsername={memberForm.setMemberDiscordUsername}
      />

      <LocalMappoolDialog t={t} dialog={dialog} closeDialog={closeDialog} forms={nameForms} />

      <LocalBeatmapDialog
        dialog={dialog}
        editingBeatmapId={beatmapForm.editingBeatmapId}
        t={t}
        closeDialog={closeDialog}
        handleSaveBeatmap={beatmapForm.handleSaveBeatmap}
        beatmapSlot={beatmapForm.beatmapSlot}
        beatmapPoolId={beatmapForm.beatmapPoolId}
        beatmapOsuId={beatmapForm.beatmapOsuId}
        setBeatmapOsuId={beatmapForm.setBeatmapOsuId}
        setLookup={beatmapForm.setLookup}
        setLookupError={beatmapForm.setLookupError}
        lookupBusy={beatmapForm.lookupBusy}
        handleFetchBeatmap={beatmapForm.handleFetchBeatmap}
        lookupError={beatmapForm.lookupError}
        lookup={beatmapForm.lookup}
        setBeatmapPoolId={beatmapForm.setBeatmapPoolId}
        mappoolLabel={mappoolLabel}
        bundle={bundle}
        setBeatmapSlot={beatmapForm.setBeatmapSlot}
        beatmapTb={beatmapForm.beatmapTb}
        setBeatmapTb={beatmapForm.setBeatmapTb}
      />

      <LocalMatchDialog
        dialog={dialog}
        editingMatchId={matchForm.editingMatchId}
        t={t}
        closeDialog={closeDialog}
        handleSaveMatch={matchForm.handleSaveMatch}
        matchPoolId={matchForm.matchPoolId}
        matchFormat={matchForm.matchFormat}
        redTeamId={matchForm.redTeamId}
        blueTeamId={matchForm.blueTeamId}
        matchName={matchForm.matchName}
        setMatchName={matchForm.setMatchName}
        bundle={bundle}
        setMatchPoolId={matchForm.setMatchPoolId}
        mappoolLabel={mappoolLabel}
        setMatchFormat={matchForm.setMatchFormat}
        setRedTeamId={matchForm.setRedTeamId}
        teamLabel={teamLabel}
        setBlueTeamId={matchForm.setBlueTeamId}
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
        body={pendingRemove ? t(pendingRemoveMessageKey(pendingRemove)) : ""}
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
