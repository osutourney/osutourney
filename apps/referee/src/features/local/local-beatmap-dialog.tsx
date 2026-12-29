import {
  Button,
  Input,
  PropField,
  PropGrid,
  PropSwitch,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SlotChip,
  Text,
} from '@osutourney/ui';
import { IconSearch } from '@tabler/icons-react';
import type { OsuBeatmapLookup } from '../../lib/remote-api';
import type { HubDialog } from './local-hub-types';
import { LocalFormDialog } from './local-form-dialog';

export function LocalBeatmapDialog({
  dialog,
  editingBeatmapId,
  t,
  closeDialog,
  handleSaveBeatmap,
  beatmapSlot,
  beatmapPoolId,
  beatmapOsuId,
  setBeatmapOsuId,
  setLookup,
  setLookupError,
  lookupBusy,
  handleFetchBeatmap,
  lookupError,
  lookup,
  setBeatmapPoolId,
  mappoolLabel,
  bundle,
  setBeatmapSlot,
  beatmapTb,
  setBeatmapTb,
}: {
  dialog: HubDialog;
  editingBeatmapId: string | null;
  t: (key: "appTitle" | "navHome" | "backToHome" | "statusApiOffline" | "statusIrcConnected" | "statusIrcDisconnected" | "signInTitle" | "signInBody" | "signIn" | "signOut" | "homeTitle" | "homeSubtitle" | "homeEmpty" | "openEdition" | "editionMatchesTitle" | "editionMatchesEmpty" | "claimReferee" | "leaveReferee" | "openMatch" | "noMpYet" | "createLobbyBtn" | "creatingLobby" | "configureIrcFirst" | "ircNeededTitle" | "ircNeededBody" | "ircNeededOpen" | "ircModalTitle" | "ircModalBody" | "ircUserLabel" | "ircPassLabel" | "ircSaveKeychain" | "ircConnect" | "ircDisconnect" | "ircClearCreds" | "ircChannelsTitle" | "ircSendPlaceholder" | "ircSend" | "ircTogglePanel" | "lobbyTelemetrySize" | "lobbyTelemetryPlayers" | "lobbyTelemetryTimer" | "lobbyTelemetryNoTimer" | "lobbyTelemetryFormat" | "lobbyTelemetryWinCond" | "lobbyTelemetryMods" | "timerSecondsLabel" | "startSecondsLabel" | "lobbyRoomActions" | "btnStartTimer" | "btnAbortTimer" | "btnSettings" | "btnStartMatch" | "btnAbortMatch" | "btnLock" | "btnUnlock" | "btnCloseLobby" | "teamsTitle" | "teamRed" | "teamBlue" | "invitePlayer" | "inviteTeam" | "inviteAll" | "addTeam" | "addTeamPlaceholder" | "removeTeam" | "noTeams" | "playerInLobby" | "playerReady" | "playerNotReady" | "playerNoMap" | "playerOffline" | "playerSlot" | "noRosterPlayers" | "mappoolTitle" | "mappoolStatusHint" | "mappoolEmpty" | "autoLoadOnPick" | "actionProtect" | "actionBan" | "actionPick" | "actionLoadMp" | "actionCopyMap" | "actionCopyId" | "actionCopyMods" | "activeSideLabel" | "sheetTitle" | "rulesTitle" | "ruleBestOf" | "ruleTeamSize" | "ruleScoreMode" | "ruleBans" | "ruleProtects" | "ruleProtectOrder" | "ruleBanOrder" | "ruleFirstPick" | "ruleRollOutcome" | "orderAbba" | "orderAbab" | "orderWinnerFirst" | "orderLoserFirst" | "orderFixed" | "firstPickRoll" | "firstPickRed" | "firstPickBlue" | "rollWinnerChooses" | "rollWinnerChoosesBans" | "rollWinnerChoosesProtects" | "rollWinnerFirstPick" | "rollWinnerFirstBan" | "rollWinnerFirstProtectBan" | "ruleDoublePick" | "ruleDoubleBan" | "ruleSameModPick" | "ruleSameModBan" | "ruleWarmups" | "ruleBlindProtects" | "ruleTierBan" | "ruleLineupTiers" | "rollHigherSeedChooses" | "ruleTimeouts" | "ruleFreemod" | "ruleTimerProtect" | "ruleTimerBan" | "ruleTimerPick" | "unlimited" | "yes" | "no" | "helperTitle" | "helperIdle" | "helperTimer" | "helperAbortTimer" | "helperSetRules" | "helperInviteRed" | "helperInviteBlue" | "helperInviteStreamer" | "helperCopyState" | "stateTitle" | "stateSendChat" | "stateSent" | "rundownRoll" | "whoStarts" | "whoWonRoll" | "rollWinner" | "startsSide" | "firstProtectBan" | "firstBan" | "starterSelected" | "pickStarterHint" | "pickStarterHintBanOnly" | "pickRollWinnerHint" | "choosePrompt" | "choiceFirstPick" | "choiceFirstBan" | "choiceFirstProtectBan" | "rundownProtects" | "rundownBans" | "rundownPicks" | "pickSlot" | "pickPending" | "playWins" | "draftStart" | "draftUndo" | "draftSkipTurn" | "draftSkipConfirmTitle" | "draftSkipConfirmBody" | "goToDraft" | "saveScore" | "copyResults" | "copied" | "importScores" | "lockScores" | "closeAndAdvance" | "endMatch" | "endMatchConfirmTitle" | "endMatchConfirmBody" | "abortMatchConfirmTitle" | "abortMatchConfirmBody" | "closeLobbyConfirmTitle" | "closeLobbyConfirmBody" | "closeAdvanceConfirmTitle" | "closeAdvanceConfirmBody" | "confirmAction" | "flowTitle" | "flowSetup" | "flowDraft" | "flowScores" | "flowFinish" | "workspaceEmpty" | "broadcastTitle" | "broadcastHint" | "streamTitle" | "announcement" | "startingSoon" | "startingSoonNoRoster" | "resultsTitle" | "resultsWinner" | "resultsMpLink" | "resultsInformative" | "resultsPickedBy" | "wbdTitle" | "wbdAction" | "wbdConfirmTitle" | "wbdConfirm" | "statusProtected" | "statusBanned" | "statusPicked" | "manualScore" | "manualScoreTitle" | "manualScoreBody" | "manualScoreNoBeatmap" | "manualScoreAutoWinner" | "manualScoreFailed" | "cancel" | "save" | "mapIndex" | "scorePlaceholder" | "accPlaceholder" | "comboPlaceholder" | "statusNotFoundTitle" | "statusNotFoundBody" | "statusErrorTitle" | "statusErrorBody" | "statusGoHome" | "statusTryAgain" | "statusRef" | "bootLoading" | "updateAvailableTitle" | "updateAvailableBody" | "updateForcedTitle" | "updateForcedBody" | "updateForcedNoPackage" | "updateCurrentVersion" | "updateNow" | "updateLater" | "draftQuickPick" | "draftNoMaps" | "matchIndexBadge" | "localSectionTitle" | "localSectionSubtitle" | "localEmpty" | "localCreate" | "localImport" | "localExport" | "localDelete" | "localDeleteConfirm" | "localBadge" | "localFilterSource" | "localFilterAll" | "localFilterLocal" | "localFilterRemote" | "localEditEdition" | "localEdit" | "localEditTeam" | "localEditMember" | "localEditMappool" | "localEditBeatmap" | "localEditMatch" | "localTabMatches" | "localTabMappools" | "localTabTeams" | "localFetchBeatmap" | "localFetchingBeatmap" | "localFetchBeatmapFailed" | "localBeatmapPreview" | "localPreview" | "localCopyId" | "localCopied" | "localNoCover" | "localTournamentName" | "localEditionName" | "localAbbreviation" | "localOpenHub" | "localHubTitle" | "localHubBack" | "localTeamsTitle" | "localTeamName" | "localAddTeam" | "localMembers" | "localMemberName" | "localOsuId" | "localDiscordId" | "localDiscordUsername" | "localAddMember" | "localNoMembers" | "localUnassignedMembers" | "copyDiscordMention" | "localMappoolsTitle" | "localMappoolName" | "localAddMappool" | "localBeatmaps" | "localSlot" | "localOsuBeatmapId" | "localAddBeatmap" | "localMatchesTitle" | "localCreateMatch" | "localMatchName" | "localMatchFormat" | "localFormatTeamMatch" | "localFormatQualifier" | "localFormatPlayAll" | "localPickMappool" | "localPickRed" | "localPickBlue" | "localNoMappool" | "localNoTeams" | "localMatchOpen" | "localMatchDetail" | "localMatchClosed" | "localDetailTitle" | "localDetailDraft" | "localDetailScore" | "localDetailNone" | "localImportFailed" | "localImportOk" | "localImportConfirmTitle" | "localImportConfirmBody" | "localImportConfirmReplace" | "localImportConfirm" | "localSave" | "localRemove" | "localRemoveConfirmTitle" | "localRemoveBeatmapConfirm" | "localRemoveMappoolConfirm" | "localRemoveTeamConfirm" | "localRemovePlayerConfirm" | "localTiebreaker" | "localTiebreakerLong" | "localMemberTeam" | "localDiscordSection" | "localOsuBeatmapIdHint" | "ircShowPassword" | "ircPassHint" | "rulesMore") => string;
  closeDialog: () => void;
  handleSaveBeatmap: () => void;
  beatmapSlot: string;
  beatmapPoolId: string;
  beatmapOsuId: string;
  setBeatmapOsuId: React.Dispatch<React.SetStateAction<string>>;
  setLookup: React.Dispatch<React.SetStateAction<OsuBeatmapLookup | null>>;
  setLookupError: React.Dispatch<React.SetStateAction<string | null>>;
  lookupBusy: boolean;
  handleFetchBeatmap: () => Promise<void>;
  lookupError: string | null;
  lookup: OsuBeatmapLookup | null;
  setBeatmapPoolId: React.Dispatch<React.SetStateAction<string>>;
  mappoolLabel: (id: string) => string | undefined;
  bundle: { kind: "osutourney.referee.local"; version: 1; tournament: { id: string; name: string; createdAt: string; updatedAt: string; abbreviation?: string | undefined; }; edition: { id: string; name: string; createdAt: string; updatedAt: string; tournamentId: string; matchRules: { format: "team_match" | "qualifier" | "play_all"; draft: { bansPerTeam: number; protectsPerTeam: number; bestOf: number; firstTo: number; firstPick: "roll" | "red" | "blue"; protectOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; banOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; doublePick?: boolean | undefined; doubleBan?: boolean | undefined; maxSameModPickStreak?: number | undefined; maxSameModBanStreak?: number | undefined; tiebreaker?: boolean | undefined; playersPerSide?: number | undefined; }; teamSize?: number | undefined; }; }; teams: { id: string; name: string; captainId: string | null; logoUrl: string | null; seed: number | null; }[]; players: { id: string; teamId: string | null; username: string; osuId: string | null; osuUsername: string | null; discordId: string | null; discordUsername: string | null; isReserve?: boolean | undefined; }[]; mappools: { id: string; name: string; beatmaps: { id: string; slot: string; tiebreaker?: boolean | undefined; length?: number | undefined; version?: string | undefined; osuBeatmapId?: string | number | undefined; beatmapSetId?: string | number | undefined; mod?: string | undefined; title?: string | undefined; artist?: string | undefined; mapper?: string | undefined; sr?: number | undefined; bpm?: number | undefined; cs?: number | undefined; ar?: number | undefined; od?: number | undefined; hp?: number | undefined; maxCombo?: number | undefined; coverUrl?: string | undefined; songUrl?: string | undefined; unbannable?: boolean | undefined; unprotectable?: boolean | undefined; }[]; }[]; matches: { id: string; name: string; format: "team_match" | "qualifier" | "play_all"; status: "open" | "closed" | "forfeit"; createdAt: string; updatedAt: string; homeTeamId?: string | null | undefined; awayTeamId?: string | null | undefined; mappoolId?: string | null | undefined; rules?: { format: "team_match" | "qualifier" | "play_all"; draft: { bansPerTeam: number; protectsPerTeam: number; bestOf: number; firstTo: number; firstPick: "roll" | "red" | "blue"; protectOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; banOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; doublePick?: boolean | undefined; doubleBan?: boolean | undefined; maxSameModPickStreak?: number | undefined; maxSameModBanStreak?: number | undefined; tiebreaker?: boolean | undefined; playersPerSide?: number | undefined; }; teamSize?: number | undefined; } | undefined; result?: Record<string, unknown> | undefined; closedAt?: string | null | undefined; }[]; lobbies: { id: string; name: string; status: "open" | "closed" | "forfeit"; matchId: string; teamIds: string[]; settings: Record<string, unknown>; mappoolId?: string | null | undefined; draft?: unknown; closedAt?: string | null | undefined; externalId?: string | null | undefined; redTeamId?: string | null | undefined; blueTeamId?: string | null | undefined; refereeUserId?: string | number | null | undefined; }[]; };
  setBeatmapSlot: React.Dispatch<React.SetStateAction<string>>;
  beatmapTb: boolean;
  setBeatmapTb: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  return (
    <LocalFormDialog
      open={dialog === "beatmap"}
      className="ref-local-beatmap-dialog"
      title={editingBeatmapId ? t("localEditBeatmap") : t("localAddBeatmap")}
      onClose={closeDialog}
      onSubmit={handleSaveBeatmap}
      canSubmit={Boolean(beatmapSlot.trim() && beatmapPoolId)}
      cancelLabel={t("cancel")}
      submitLabel={t("localSave")}
    >
      <PropField label={t("localOsuBeatmapId")} hint={t("localOsuBeatmapIdHint")} htmlFor="local-beatmap-id">
        <div className="ref-local-inline">
          <Input
            id="local-beatmap-id"
            autoFocus
            inputMode="numeric"
            value={beatmapOsuId}
            onChange={(e) => {
              setBeatmapOsuId(e.target.value)
              setLookup(null)
              setLookupError(null)
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return
              e.preventDefault()
              if (beatmapOsuId.trim() && !lookupBusy) void handleFetchBeatmap()
            }}
          />
          <Button
            type="button"
            variant="secondary"
            disabled={!beatmapOsuId.trim() || lookupBusy}
            loading={lookupBusy}
            onClick={() => void handleFetchBeatmap()}
          >
            <IconSearch size={15} />
            <span>{lookupBusy ? t("localFetchingBeatmap") : t("localFetchBeatmap")}</span>
          </Button>
        </div>
      </PropField>
      {lookupError ? <Text className="ref-local-section__error">{lookupError}</Text> : null}
      {lookup ? (
        <article className="beatmap-card beatmap-card--portal" aria-label={t("localBeatmapPreview")}>
          <div className="beatmap-card__media">
            {lookup.coverUrl ? (
              <img src={lookup.coverUrl} alt="" className="beatmap-card__cover" loading="lazy" />
            ) : (
              <div className="beatmap-card__cover beatmap-card__cover--empty">{t("localNoCover")}</div>
            )}
            {beatmapSlot ? <SlotChip slot={beatmapSlot} className="beatmap-card__slot" /> : null}
          </div>
          <div className="beatmap-card__body">
            <div className="beatmap-card__title">
              <span className="beatmap-card__name">{lookup.title ?? `Beatmap #${lookup.id}`}</span>
              {lookup.difficulty ? <span className="beatmap-card__diff">[{lookup.difficulty}]</span> : null}
            </div>
            <div className="beatmap-card__sub">{[lookup.artist, lookup.mapper].filter(Boolean).join(" · ")}</div>
            <div className="beatmap-card__stats">
              <span className="beatmap-card__stat">
                ★ {lookup.starRating != null ? Number(lookup.starRating).toFixed(2) : "—"}
              </span>
              <span className="beatmap-card__stat">BPM {lookup.bpm != null ? Math.round(lookup.bpm) : "—"}</span>
              <span className="beatmap-card__stat">#{lookup.id}</span>
            </div>
          </div>
        </article>
      ) : null}
      <PropGrid columns={3}>
        <PropField label={t("localPickMappool")} htmlFor="local-beatmap-pool" span={2}>
          <Select value={beatmapPoolId || null} onValueChange={(v) => setBeatmapPoolId(v ?? "")}>
              <SelectTrigger id="local-beatmap-pool">
                <SelectValue placeholder={t("localPickMappool")}>{mappoolLabel(beatmapPoolId)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {bundle.mappools.map((pool) => (
                  <SelectItem key={pool.id} value={pool.id}>
                    {pool.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
        </PropField>
        <PropField label={t("localSlot")} htmlFor="local-beatmap-slot">
          <Input
            id="local-beatmap-slot"
            value={beatmapSlot}
            onChange={(e) => setBeatmapSlot(e.target.value.toUpperCase())}
            placeholder="NM1"
          />
        </PropField>
        <PropSwitch
          span="full"
          label={t("localTiebreakerLong")}
          checked={beatmapTb}
          onCheckedChange={setBeatmapTb}
        />
      </PropGrid>
    </LocalFormDialog>
  );
}
