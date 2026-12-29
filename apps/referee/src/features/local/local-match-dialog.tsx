import {
  Input,
  PropField,
  PropGrid,
  Segmented,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@osutourney/ui';
import type { LocalMatchFormat } from '../../lib/local/schema';
import type { HubDialog } from './local-hub-types';
import { LocalFormDialog } from './local-form-dialog';

export function LocalMatchDialog({
  dialog,
  editingMatchId,
  t,
  closeDialog,
  handleSaveMatch,
  matchPoolId,
  matchFormat,
  redTeamId,
  blueTeamId,
  matchName,
  setMatchName,
  bundle,
  setMatchPoolId,
  mappoolLabel,
  setMatchFormat,
  setRedTeamId,
  teamLabel,
  setBlueTeamId,
}: {
  dialog: HubDialog;
  editingMatchId: string | null;
  t: (key: "appTitle" | "navHome" | "backToHome" | "statusApiOffline" | "statusIrcConnected" | "statusIrcDisconnected" | "signInTitle" | "signInBody" | "signIn" | "signOut" | "homeTitle" | "homeSubtitle" | "homeEmpty" | "openEdition" | "editionMatchesTitle" | "editionMatchesEmpty" | "claimReferee" | "leaveReferee" | "openMatch" | "noMpYet" | "createLobbyBtn" | "creatingLobby" | "configureIrcFirst" | "ircNeededTitle" | "ircNeededBody" | "ircNeededOpen" | "ircModalTitle" | "ircModalBody" | "ircUserLabel" | "ircPassLabel" | "ircSaveKeychain" | "ircConnect" | "ircDisconnect" | "ircClearCreds" | "ircChannelsTitle" | "ircSendPlaceholder" | "ircSend" | "ircTogglePanel" | "lobbyTelemetrySize" | "lobbyTelemetryPlayers" | "lobbyTelemetryTimer" | "lobbyTelemetryNoTimer" | "lobbyTelemetryFormat" | "lobbyTelemetryWinCond" | "lobbyTelemetryMods" | "timerSecondsLabel" | "startSecondsLabel" | "lobbyRoomActions" | "btnStartTimer" | "btnAbortTimer" | "btnSettings" | "btnStartMatch" | "btnAbortMatch" | "btnLock" | "btnUnlock" | "btnCloseLobby" | "teamsTitle" | "teamRed" | "teamBlue" | "invitePlayer" | "inviteTeam" | "inviteAll" | "addTeam" | "addTeamPlaceholder" | "removeTeam" | "noTeams" | "playerInLobby" | "playerReady" | "playerNotReady" | "playerNoMap" | "playerOffline" | "playerSlot" | "noRosterPlayers" | "mappoolTitle" | "mappoolStatusHint" | "mappoolEmpty" | "autoLoadOnPick" | "actionProtect" | "actionBan" | "actionPick" | "actionLoadMp" | "actionCopyMap" | "actionCopyId" | "actionCopyMods" | "activeSideLabel" | "sheetTitle" | "rulesTitle" | "ruleBestOf" | "ruleTeamSize" | "ruleScoreMode" | "ruleBans" | "ruleProtects" | "ruleProtectOrder" | "ruleBanOrder" | "ruleFirstPick" | "ruleRollOutcome" | "orderAbba" | "orderAbab" | "orderWinnerFirst" | "orderLoserFirst" | "orderFixed" | "firstPickRoll" | "firstPickRed" | "firstPickBlue" | "rollWinnerChooses" | "rollWinnerChoosesBans" | "rollWinnerChoosesProtects" | "rollWinnerFirstPick" | "rollWinnerFirstBan" | "rollWinnerFirstProtectBan" | "ruleDoublePick" | "ruleDoubleBan" | "ruleSameModPick" | "ruleSameModBan" | "ruleWarmups" | "ruleBlindProtects" | "ruleTierBan" | "ruleLineupTiers" | "rollHigherSeedChooses" | "ruleTimeouts" | "ruleFreemod" | "ruleTimerProtect" | "ruleTimerBan" | "ruleTimerPick" | "unlimited" | "yes" | "no" | "helperTitle" | "helperIdle" | "helperTimer" | "helperAbortTimer" | "helperSetRules" | "helperInviteRed" | "helperInviteBlue" | "helperInviteStreamer" | "helperCopyState" | "stateTitle" | "stateSendChat" | "stateSent" | "rundownRoll" | "whoStarts" | "whoWonRoll" | "rollWinner" | "startsSide" | "firstProtectBan" | "firstBan" | "starterSelected" | "pickStarterHint" | "pickStarterHintBanOnly" | "pickRollWinnerHint" | "choosePrompt" | "choiceFirstPick" | "choiceFirstBan" | "choiceFirstProtectBan" | "rundownProtects" | "rundownBans" | "rundownPicks" | "pickSlot" | "pickPending" | "playWins" | "draftStart" | "draftUndo" | "draftSkipTurn" | "draftSkipConfirmTitle" | "draftSkipConfirmBody" | "goToDraft" | "saveScore" | "copyResults" | "copied" | "importScores" | "lockScores" | "closeAndAdvance" | "endMatch" | "endMatchConfirmTitle" | "endMatchConfirmBody" | "abortMatchConfirmTitle" | "abortMatchConfirmBody" | "closeLobbyConfirmTitle" | "closeLobbyConfirmBody" | "closeAdvanceConfirmTitle" | "closeAdvanceConfirmBody" | "confirmAction" | "flowTitle" | "flowSetup" | "flowDraft" | "flowScores" | "flowFinish" | "workspaceEmpty" | "broadcastTitle" | "broadcastHint" | "streamTitle" | "announcement" | "startingSoon" | "startingSoonNoRoster" | "resultsTitle" | "resultsWinner" | "resultsMpLink" | "resultsInformative" | "resultsPickedBy" | "wbdTitle" | "wbdAction" | "wbdConfirmTitle" | "wbdConfirm" | "statusProtected" | "statusBanned" | "statusPicked" | "manualScore" | "manualScoreTitle" | "manualScoreBody" | "manualScoreNoBeatmap" | "manualScoreAutoWinner" | "manualScoreFailed" | "cancel" | "save" | "mapIndex" | "scorePlaceholder" | "accPlaceholder" | "comboPlaceholder" | "statusNotFoundTitle" | "statusNotFoundBody" | "statusErrorTitle" | "statusErrorBody" | "statusGoHome" | "statusTryAgain" | "statusRef" | "bootLoading" | "updateAvailableTitle" | "updateAvailableBody" | "updateForcedTitle" | "updateForcedBody" | "updateForcedNoPackage" | "updateCurrentVersion" | "updateNow" | "updateLater" | "draftQuickPick" | "draftNoMaps" | "matchIndexBadge" | "localSectionTitle" | "localSectionSubtitle" | "localEmpty" | "localCreate" | "localImport" | "localExport" | "localDelete" | "localDeleteConfirm" | "localBadge" | "localFilterSource" | "localFilterAll" | "localFilterLocal" | "localFilterRemote" | "localEditEdition" | "localEdit" | "localEditTeam" | "localEditMember" | "localEditMappool" | "localEditBeatmap" | "localEditMatch" | "localTabMatches" | "localTabMappools" | "localTabTeams" | "localFetchBeatmap" | "localFetchingBeatmap" | "localFetchBeatmapFailed" | "localBeatmapPreview" | "localPreview" | "localCopyId" | "localCopied" | "localNoCover" | "localTournamentName" | "localEditionName" | "localAbbreviation" | "localOpenHub" | "localHubTitle" | "localHubBack" | "localTeamsTitle" | "localTeamName" | "localAddTeam" | "localMembers" | "localMemberName" | "localOsuId" | "localDiscordId" | "localDiscordUsername" | "localAddMember" | "localNoMembers" | "localUnassignedMembers" | "copyDiscordMention" | "localMappoolsTitle" | "localMappoolName" | "localAddMappool" | "localBeatmaps" | "localSlot" | "localOsuBeatmapId" | "localAddBeatmap" | "localMatchesTitle" | "localCreateMatch" | "localMatchName" | "localMatchFormat" | "localFormatTeamMatch" | "localFormatQualifier" | "localFormatPlayAll" | "localPickMappool" | "localPickRed" | "localPickBlue" | "localNoMappool" | "localNoTeams" | "localMatchOpen" | "localMatchDetail" | "localMatchClosed" | "localDetailTitle" | "localDetailDraft" | "localDetailScore" | "localDetailNone" | "localImportFailed" | "localImportOk" | "localImportConfirmTitle" | "localImportConfirmBody" | "localImportConfirmReplace" | "localImportConfirm" | "localSave" | "localRemove" | "localRemoveConfirmTitle" | "localRemoveBeatmapConfirm" | "localRemoveMappoolConfirm" | "localRemoveTeamConfirm" | "localRemovePlayerConfirm" | "localTiebreaker" | "localTiebreakerLong" | "localMemberTeam" | "localDiscordSection" | "localOsuBeatmapIdHint" | "ircShowPassword" | "ircPassHint" | "rulesMore") => string;
  closeDialog: () => void;
  handleSaveMatch: () => void;
  matchPoolId: string;
  matchFormat: "team_match" | "qualifier" | "play_all";
  redTeamId: string;
  blueTeamId: string;
  matchName: string;
  setMatchName: React.Dispatch<React.SetStateAction<string>>;
  bundle: { kind: "osutourney.referee.local"; version: 1; tournament: { id: string; name: string; createdAt: string; updatedAt: string; abbreviation?: string | undefined; }; edition: { id: string; name: string; createdAt: string; updatedAt: string; tournamentId: string; matchRules: { format: "team_match" | "qualifier" | "play_all"; draft: { bansPerTeam: number; protectsPerTeam: number; bestOf: number; firstTo: number; firstPick: "roll" | "red" | "blue"; protectOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; banOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; doublePick?: boolean | undefined; doubleBan?: boolean | undefined; maxSameModPickStreak?: number | undefined; maxSameModBanStreak?: number | undefined; tiebreaker?: boolean | undefined; playersPerSide?: number | undefined; }; teamSize?: number | undefined; }; }; teams: { id: string; name: string; captainId: string | null; logoUrl: string | null; seed: number | null; }[]; players: { id: string; teamId: string | null; username: string; osuId: string | null; osuUsername: string | null; discordId: string | null; discordUsername: string | null; isReserve?: boolean | undefined; }[]; mappools: { id: string; name: string; beatmaps: { id: string; slot: string; tiebreaker?: boolean | undefined; length?: number | undefined; version?: string | undefined; osuBeatmapId?: string | number | undefined; beatmapSetId?: string | number | undefined; mod?: string | undefined; title?: string | undefined; artist?: string | undefined; mapper?: string | undefined; sr?: number | undefined; bpm?: number | undefined; cs?: number | undefined; ar?: number | undefined; od?: number | undefined; hp?: number | undefined; maxCombo?: number | undefined; coverUrl?: string | undefined; songUrl?: string | undefined; unbannable?: boolean | undefined; unprotectable?: boolean | undefined; }[]; }[]; matches: { id: string; name: string; format: "team_match" | "qualifier" | "play_all"; status: "open" | "closed" | "forfeit"; createdAt: string; updatedAt: string; homeTeamId?: string | null | undefined; awayTeamId?: string | null | undefined; mappoolId?: string | null | undefined; rules?: { format: "team_match" | "qualifier" | "play_all"; draft: { bansPerTeam: number; protectsPerTeam: number; bestOf: number; firstTo: number; firstPick: "roll" | "red" | "blue"; protectOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; banOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; doublePick?: boolean | undefined; doubleBan?: boolean | undefined; maxSameModPickStreak?: number | undefined; maxSameModBanStreak?: number | undefined; tiebreaker?: boolean | undefined; playersPerSide?: number | undefined; }; teamSize?: number | undefined; } | undefined; result?: Record<string, unknown> | undefined; closedAt?: string | null | undefined; }[]; lobbies: { id: string; name: string; status: "open" | "closed" | "forfeit"; matchId: string; teamIds: string[]; settings: Record<string, unknown>; mappoolId?: string | null | undefined; draft?: unknown; closedAt?: string | null | undefined; externalId?: string | null | undefined; redTeamId?: string | null | undefined; blueTeamId?: string | null | undefined; refereeUserId?: string | number | null | undefined; }[]; };
  setMatchPoolId: React.Dispatch<React.SetStateAction<string>>;
  mappoolLabel: (id: string) => string | undefined;
  setMatchFormat: React.Dispatch<React.SetStateAction<"team_match" | "qualifier" | "play_all">>;
  setRedTeamId: React.Dispatch<React.SetStateAction<string>>;
  teamLabel: (id: string) => string | undefined;
  setBlueTeamId: React.Dispatch<React.SetStateAction<string>>;
}) {
  return (
    <LocalFormDialog
      open={dialog === "match"}
      title={editingMatchId ? t("localEditMatch") : t("localCreateMatch")}
      onClose={closeDialog}
      onSubmit={handleSaveMatch}
      canSubmit={Boolean(
        matchPoolId &&
          (matchFormat !== "team_match" || (redTeamId && blueTeamId && redTeamId !== blueTeamId)),
      )}
      cancelLabel={t("cancel")}
      submitLabel={editingMatchId ? t("localSave") : t("localCreateMatch")}
    >
      <PropGrid columns={2}>
        <PropField label={t("localMatchName")} htmlFor="local-match-name">
          <Input id="local-match-name" value={matchName} onChange={(e) => setMatchName(e.target.value)} />
        </PropField>
        <PropField label={t("localPickMappool")} htmlFor="local-match-pool" note={!bundle.mappools.length ? t("localNoMappool") : undefined}>
          <Select value={matchPoolId || null} onValueChange={(v) => setMatchPoolId(v ?? "")}>
              <SelectTrigger id="local-match-pool">
                <SelectValue placeholder={t("localPickMappool")}>{mappoolLabel(matchPoolId)}</SelectValue>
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
        <PropField label={t("localMatchFormat")} span="full">
          <Segmented
            block
            aria-label={t("localMatchFormat")}
            value={matchFormat}
            onValueChange={(next: LocalMatchFormat) => setMatchFormat(next)}
            options={[
              { value: "team_match", label: t("localFormatTeamMatch") },
              { value: "qualifier", label: t("localFormatQualifier") },
              { value: "play_all", label: t("localFormatPlayAll") },
            ]}
          />
        </PropField>
        {matchFormat === "team_match" ? (
          <>
            <PropField label={t("localPickRed")} htmlFor="local-match-red" className="ref-local-side ref-local-side--red">
              <Select value={redTeamId || null} onValueChange={(v) => setRedTeamId(v ?? "")}>
              <SelectTrigger id="local-match-red">
                <SelectValue placeholder={t("localPickRed")}>{teamLabel(redTeamId)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {bundle.teams.map((team) => (
                  <SelectItem key={team.id} value={team.id}>
                    {team.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            </PropField>
            <PropField
              label={t("localPickBlue")}
              htmlFor="local-match-blue"
              className="ref-local-side ref-local-side--blue"
              note={bundle.teams.length < 2 ? t("localNoTeams") : undefined}
            >
              <Select value={blueTeamId || null} onValueChange={(v) => setBlueTeamId(v ?? "")}>
              <SelectTrigger id="local-match-blue">
                <SelectValue placeholder={t("localPickBlue")}>{teamLabel(blueTeamId)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {bundle.teams.map((team) => (
                  <SelectItem key={team.id} value={team.id}>
                    {team.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            </PropField>
          </>
        ) : null}
      </PropGrid>
    </LocalFormDialog>
  );
}
