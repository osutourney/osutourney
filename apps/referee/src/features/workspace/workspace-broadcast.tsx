import { activeDraftStep, type DraftSide } from '@osutourney/contracts/node-draft';
import { mpLinkFor, type ResultsLabels } from '@osutourney/contracts/referee-helpers';
import { timerSecondsForDraftStep } from '@osutourney/contracts/referee-rules-facts';
import { BroadcastStrip } from './broadcast-strip';
import { LobbyControlsBar } from './lobby-controls-bar';
import { RefereeRulesPanel } from './referee-rules-panel';
import type { NodeDraft } from '@osutourney/contracts/node-draft';
import type { RefereeRulesFacts } from '@osutourney/contracts/referee-rules-facts';
import type { ChannelIrcState } from '../../lib/irc-bridge';

export function WorkspaceBroadcast({
  t,
  tournamentLabel,
  stageLabel,
  redTeamName,
  blueTeamName,
  homeSeed,
  awaySeed,
  meta,
  when,
  inviteHint,
  broadcastTemplates,
  draft,
  teamOf,
  slotOf,
  mpId,
  resultsLabels,
  facts,
  lobbySettings,
  roundSettings,
  editionSettings,
  ircChannel,
  sendSetRules,
  banchoLobbyName,
  channelState,
  sendCommand,
}: {
  t: (key: "appTitle" | "navHome" | "backToHome" | "statusApiOffline" | "statusIrcConnected" | "statusIrcDisconnected" | "signInTitle" | "signInBody" | "signIn" | "signOut" | "homeTitle" | "homeSubtitle" | "homeEmpty" | "openEdition" | "editionMatchesTitle" | "editionMatchesEmpty" | "claimReferee" | "leaveReferee" | "openMatch" | "noMpYet" | "createLobbyBtn" | "creatingLobby" | "configureIrcFirst" | "ircNeededTitle" | "ircNeededBody" | "ircNeededOpen" | "ircModalTitle" | "ircModalBody" | "ircUserLabel" | "ircPassLabel" | "ircSaveKeychain" | "ircConnect" | "ircDisconnect" | "ircClearCreds" | "ircChannelsTitle" | "ircSendPlaceholder" | "ircSend" | "ircTogglePanel" | "lobbyTelemetrySize" | "lobbyTelemetryPlayers" | "lobbyTelemetryTimer" | "lobbyTelemetryNoTimer" | "lobbyTelemetryFormat" | "lobbyTelemetryWinCond" | "lobbyTelemetryMods" | "timerSecondsLabel" | "startSecondsLabel" | "lobbyRoomActions" | "btnStartTimer" | "btnAbortTimer" | "btnSettings" | "btnStartMatch" | "btnAbortMatch" | "btnLock" | "btnUnlock" | "btnCloseLobby" | "teamsTitle" | "teamRed" | "teamBlue" | "invitePlayer" | "inviteTeam" | "inviteAll" | "addTeam" | "addTeamPlaceholder" | "removeTeam" | "noTeams" | "playerInLobby" | "playerReady" | "playerNotReady" | "playerNoMap" | "playerOffline" | "playerSlot" | "noRosterPlayers" | "mappoolTitle" | "mappoolStatusHint" | "mappoolEmpty" | "autoLoadOnPick" | "actionProtect" | "actionBan" | "actionPick" | "actionLoadMp" | "actionCopyMap" | "actionCopyId" | "actionCopyMods" | "activeSideLabel" | "sheetTitle" | "rulesTitle" | "ruleBestOf" | "ruleTeamSize" | "ruleScoreMode" | "ruleBans" | "ruleProtects" | "ruleProtectOrder" | "ruleBanOrder" | "ruleFirstPick" | "ruleRollOutcome" | "orderAbba" | "orderAbab" | "orderWinnerFirst" | "orderLoserFirst" | "orderFixed" | "firstPickRoll" | "firstPickRed" | "firstPickBlue" | "rollWinnerChooses" | "rollWinnerChoosesBans" | "rollWinnerChoosesProtects" | "rollWinnerFirstPick" | "rollWinnerFirstBan" | "rollWinnerFirstProtectBan" | "ruleDoublePick" | "ruleDoubleBan" | "ruleSameModPick" | "ruleSameModBan" | "ruleWarmups" | "ruleBlindProtects" | "ruleTierBan" | "ruleLineupTiers" | "rollHigherSeedChooses" | "ruleTimeouts" | "ruleFreemod" | "ruleTimerProtect" | "ruleTimerBan" | "ruleTimerPick" | "unlimited" | "yes" | "no" | "helperTitle" | "helperIdle" | "helperTimer" | "helperAbortTimer" | "helperSetRules" | "helperInviteRed" | "helperInviteBlue" | "helperInviteStreamer" | "helperCopyState" | "stateTitle" | "stateSendChat" | "stateSent" | "rundownRoll" | "whoStarts" | "whoWonRoll" | "rollWinner" | "startsSide" | "firstProtectBan" | "firstBan" | "starterSelected" | "pickStarterHint" | "pickStarterHintBanOnly" | "pickRollWinnerHint" | "choosePrompt" | "choiceFirstPick" | "choiceFirstBan" | "choiceFirstProtectBan" | "rundownProtects" | "rundownBans" | "rundownPicks" | "pickSlot" | "pickPending" | "playWins" | "draftStart" | "draftUndo" | "draftSkipTurn" | "draftSkipConfirmTitle" | "draftSkipConfirmBody" | "goToDraft" | "saveScore" | "copyResults" | "copied" | "importScores" | "lockScores" | "closeAndAdvance" | "endMatch" | "endMatchConfirmTitle" | "endMatchConfirmBody" | "abortMatchConfirmTitle" | "abortMatchConfirmBody" | "closeLobbyConfirmTitle" | "closeLobbyConfirmBody" | "closeAdvanceConfirmTitle" | "closeAdvanceConfirmBody" | "confirmAction" | "flowTitle" | "flowSetup" | "flowDraft" | "flowScores" | "flowFinish" | "workspaceEmpty" | "broadcastTitle" | "broadcastHint" | "streamTitle" | "announcement" | "startingSoon" | "startingSoonNoRoster" | "resultsTitle" | "resultsWinner" | "resultsMpLink" | "resultsInformative" | "resultsPickedBy" | "wbdTitle" | "wbdAction" | "wbdConfirmTitle" | "wbdConfirm" | "statusProtected" | "statusBanned" | "statusPicked" | "manualScore" | "manualScoreTitle" | "manualScoreBody" | "manualScoreNoBeatmap" | "manualScoreAutoWinner" | "manualScoreFailed" | "cancel" | "save" | "mapIndex" | "scorePlaceholder" | "accPlaceholder" | "comboPlaceholder" | "statusNotFoundTitle" | "statusNotFoundBody" | "statusErrorTitle" | "statusErrorBody" | "statusGoHome" | "statusTryAgain" | "statusRef" | "bootLoading" | "updateAvailableTitle" | "updateAvailableBody" | "updateForcedTitle" | "updateForcedBody" | "updateForcedNoPackage" | "updateCurrentVersion" | "updateNow" | "updateLater" | "draftQuickPick" | "draftNoMaps" | "matchIndexBadge" | "localSectionTitle" | "localSectionSubtitle" | "localEmpty" | "localCreate" | "localImport" | "localExport" | "localDelete" | "localDeleteConfirm" | "localBadge" | "localFilterSource" | "localFilterAll" | "localFilterLocal" | "localFilterRemote" | "localEditEdition" | "localEdit" | "localEditTeam" | "localEditMember" | "localEditMappool" | "localEditBeatmap" | "localEditMatch" | "localTabMatches" | "localTabMappools" | "localTabTeams" | "localFetchBeatmap" | "localFetchingBeatmap" | "localFetchBeatmapFailed" | "localBeatmapPreview" | "localPreview" | "localCopyId" | "localCopied" | "localNoCover" | "localTournamentName" | "localEditionName" | "localAbbreviation" | "localOpenHub" | "localHubTitle" | "localHubBack" | "localTeamsTitle" | "localTeamName" | "localAddTeam" | "localMembers" | "localMemberName" | "localOsuId" | "localDiscordId" | "localDiscordUsername" | "localAddMember" | "localNoMembers" | "localUnassignedMembers" | "copyDiscordMention" | "localMappoolsTitle" | "localMappoolName" | "localAddMappool" | "localBeatmaps" | "localSlot" | "localOsuBeatmapId" | "localAddBeatmap" | "localMatchesTitle" | "localCreateMatch" | "localMatchName" | "localMatchFormat" | "localFormatTeamMatch" | "localFormatQualifier" | "localFormatPlayAll" | "localPickMappool" | "localPickRed" | "localPickBlue" | "localNoMappool" | "localNoTeams" | "localMatchOpen" | "localMatchDetail" | "localMatchClosed" | "localDetailTitle" | "localDetailDraft" | "localDetailScore" | "localDetailNone" | "localImportFailed" | "localImportOk" | "localImportConfirmTitle" | "localImportConfirmBody" | "localImportConfirmReplace" | "localImportConfirm" | "localSave" | "localRemove" | "localRemoveConfirmTitle" | "localRemoveBeatmapConfirm" | "localRemoveMappoolConfirm" | "localRemoveTeamConfirm" | "localRemovePlayerConfirm" | "localTiebreaker" | "localTiebreakerLong" | "localMemberTeam" | "localDiscordSection" | "localOsuBeatmapIdHint" | "ircShowPassword" | "ircPassHint" | "rulesMore") => string;
  tournamentLabel: string;
  stageLabel: string;
  redTeamName: string;
  blueTeamName: string;
  homeSeed: number | null;
  awaySeed: number | null;
  meta: { eventLabel?: string | null | undefined; streamUrl?: string | null | undefined; vodUrl?: string | null | undefined; broadcast?: { streamTitle?: string | undefined; announcement?: string | undefined; startingSoon?: string | undefined; } | undefined; hidden?: boolean | undefined; };
  when: string | undefined;
  inviteHint: string | undefined;
  broadcastTemplates: { streamTitle?: string | undefined; announcement?: string | undefined; startingSoon?: string | undefined; };
  draft: NodeDraft | null;
  teamOf: (side: DraftSide) => string;
  slotOf: (entry: { side?: DraftSide | undefined; slot?: string | null | undefined; beatmap_id?: number | null | undefined; }) => string;
  mpId: string | null;
  resultsLabels: ResultsLabels;
  facts: RefereeRulesFacts;
  lobbySettings: Record<string, unknown>;
  roundSettings: Record<string, unknown>;
  editionSettings: Record<string, unknown>;
  ircChannel: string | null;
  sendSetRules: (channel: string) => Promise<void>;
  banchoLobbyName: string;
  channelState: ChannelIrcState | undefined;
  sendCommand: (channel: string, command: string) => Promise<void>;
}) {
  return (
    <div className="ref-match-layout__span">
      <BroadcastStrip
        t={t}
        stream={{
          tournament: tournamentLabel,
          stage: stageLabel || undefined,
          home: redTeamName,
          away: blueTeamName,
          homeSeed,
          awaySeed,
          eventLabel: meta.eventLabel ?? undefined,
          streamUrl: meta.streamUrl ?? undefined,
          when,
          inviteHint,
          templates: broadcastTemplates,
        }}
        results={{
          home: redTeamName,
          away: blueTeamName,
          homeScore: draft?.score.red ?? 0,
          awayScore: draft?.score.blue ?? 0,
          winner:
            (draft?.score.red ?? 0) === (draft?.score.blue ?? 0)
              ? undefined
              : (draft?.score.red ?? 0) > (draft?.score.blue ?? 0)
                ? redTeamName
                : blueTeamName,
          protects: draft?.protects.map((e) => ({
            team: teamOf(e.side ?? "red"),
            map: slotOf(e),
          })),
          bans: draft?.bans.map((e) => ({
            team: teamOf(e.side ?? "red"),
            map: slotOf(e),
          })),
          maps: draft?.picks.map((e) => ({
            slot: slotOf(e),
            pickedBy: teamOf(e.side ?? "red"),
          })),
          mpLink: mpId ? mpLinkFor(mpId) : undefined,
        }}
        labels={resultsLabels}
        showResults={facts.format !== "qualifier"}
      />
      <RefereeRulesPanel
        t={t}
        draft={draft}
        lobbySettings={lobbySettings}
        roundSettings={roundSettings}
        editionSettings={editionSettings}
        setRulesDisabled={!ircChannel}
        onSetRules={async () => {
          if (!ircChannel) return
          await sendSetRules(ircChannel)
        }}
      />
      <LobbyControlsBar
        t={t}
        lobbyName={banchoLobbyName}
        ircChannel={ircChannel}
        channelState={channelState}
        preferredTimerSec={timerSecondsForDraftStep(
          activeDraftStep(draft)?.type,
          facts.timers,
          90,
        )}
        onSendCommand={sendCommand}
      />
    </div>
  );
}
