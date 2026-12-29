import { activeDraftStep } from '@osutourney/contracts/node-draft';
import { timerSecondsForDraftStep } from '@osutourney/contracts/referee-rules-facts';
import { Panel } from '@osutourney/ui';
import { type RefereeRemoteClient, type RemoteBeatmap } from '../../lib/remote-api';
import { DraftHelperBar } from './draft-helper-bar';
import { MappoolPanel } from './mappool-panel';
import { MatchTeamsPanel } from './match-teams-panel';
import { WbdConfirm } from './wbd-confirm';
import type { NodeDraft } from '@osutourney/contracts/node-draft';
import type { RemotePlayer } from '../../lib/remote-api';
import type { RemoteTeam } from '../../lib/remote-api';
import type { ChannelIrcState } from '../../lib/irc-bridge';
import type { QueryClient } from '@tanstack/react-query';
import type { RefereeRulesFacts } from '@osutourney/contracts/referee-rules-facts';

export function WorkspaceDraftBody({
  t,
  draft,
  editionSettings,
  roundSettings,
  lobbySettings,
  redTeamName,
  blueTeamName,
  beatmaps,
  ircChannel,
  sendCommand,
  isQualifier,
  qualifierTeamColumns,
  h2hTeamColumns,
  teams,
  channelState,
  teamsBusy,
  setTeamsBusy,
  remote,
  lobbyId,
  qc,
  autoLoadOnPick,
  setAutoLoadOnPick,
  facts,
  lobbyFinished,
  matchId,
}: {
  t: (key: "appTitle" | "navHome" | "backToHome" | "statusApiOffline" | "statusIrcConnected" | "statusIrcDisconnected" | "signInTitle" | "signInBody" | "signIn" | "signOut" | "homeTitle" | "homeSubtitle" | "homeEmpty" | "openEdition" | "editionMatchesTitle" | "editionMatchesEmpty" | "claimReferee" | "leaveReferee" | "openMatch" | "noMpYet" | "createLobbyBtn" | "creatingLobby" | "configureIrcFirst" | "ircNeededTitle" | "ircNeededBody" | "ircNeededOpen" | "ircModalTitle" | "ircModalBody" | "ircUserLabel" | "ircPassLabel" | "ircSaveKeychain" | "ircConnect" | "ircDisconnect" | "ircClearCreds" | "ircChannelsTitle" | "ircSendPlaceholder" | "ircSend" | "ircTogglePanel" | "lobbyTelemetrySize" | "lobbyTelemetryPlayers" | "lobbyTelemetryTimer" | "lobbyTelemetryNoTimer" | "lobbyTelemetryFormat" | "lobbyTelemetryWinCond" | "lobbyTelemetryMods" | "timerSecondsLabel" | "startSecondsLabel" | "lobbyRoomActions" | "btnStartTimer" | "btnAbortTimer" | "btnSettings" | "btnStartMatch" | "btnAbortMatch" | "btnLock" | "btnUnlock" | "btnCloseLobby" | "teamsTitle" | "teamRed" | "teamBlue" | "invitePlayer" | "inviteTeam" | "inviteAll" | "addTeam" | "addTeamPlaceholder" | "removeTeam" | "noTeams" | "playerInLobby" | "playerReady" | "playerNotReady" | "playerNoMap" | "playerOffline" | "playerSlot" | "noRosterPlayers" | "mappoolTitle" | "mappoolStatusHint" | "mappoolEmpty" | "autoLoadOnPick" | "actionProtect" | "actionBan" | "actionPick" | "actionLoadMp" | "actionCopyMap" | "actionCopyId" | "actionCopyMods" | "activeSideLabel" | "sheetTitle" | "rulesTitle" | "ruleBestOf" | "ruleTeamSize" | "ruleScoreMode" | "ruleBans" | "ruleProtects" | "ruleProtectOrder" | "ruleBanOrder" | "ruleFirstPick" | "ruleRollOutcome" | "orderAbba" | "orderAbab" | "orderWinnerFirst" | "orderLoserFirst" | "orderFixed" | "firstPickRoll" | "firstPickRed" | "firstPickBlue" | "rollWinnerChooses" | "rollWinnerChoosesBans" | "rollWinnerChoosesProtects" | "rollWinnerFirstPick" | "rollWinnerFirstBan" | "rollWinnerFirstProtectBan" | "ruleDoublePick" | "ruleDoubleBan" | "ruleSameModPick" | "ruleSameModBan" | "ruleWarmups" | "ruleBlindProtects" | "ruleTierBan" | "ruleLineupTiers" | "rollHigherSeedChooses" | "ruleTimeouts" | "ruleFreemod" | "ruleTimerProtect" | "ruleTimerBan" | "ruleTimerPick" | "unlimited" | "yes" | "no" | "helperTitle" | "helperIdle" | "helperTimer" | "helperAbortTimer" | "helperSetRules" | "helperInviteRed" | "helperInviteBlue" | "helperInviteStreamer" | "helperCopyState" | "stateTitle" | "stateSendChat" | "stateSent" | "rundownRoll" | "whoStarts" | "whoWonRoll" | "rollWinner" | "startsSide" | "firstProtectBan" | "firstBan" | "starterSelected" | "pickStarterHint" | "pickStarterHintBanOnly" | "pickRollWinnerHint" | "choosePrompt" | "choiceFirstPick" | "choiceFirstBan" | "choiceFirstProtectBan" | "rundownProtects" | "rundownBans" | "rundownPicks" | "pickSlot" | "pickPending" | "playWins" | "draftStart" | "draftUndo" | "draftSkipTurn" | "draftSkipConfirmTitle" | "draftSkipConfirmBody" | "goToDraft" | "saveScore" | "copyResults" | "copied" | "importScores" | "lockScores" | "closeAndAdvance" | "endMatch" | "endMatchConfirmTitle" | "endMatchConfirmBody" | "abortMatchConfirmTitle" | "abortMatchConfirmBody" | "closeLobbyConfirmTitle" | "closeLobbyConfirmBody" | "closeAdvanceConfirmTitle" | "closeAdvanceConfirmBody" | "confirmAction" | "flowTitle" | "flowSetup" | "flowDraft" | "flowScores" | "flowFinish" | "workspaceEmpty" | "broadcastTitle" | "broadcastHint" | "streamTitle" | "announcement" | "startingSoon" | "startingSoonNoRoster" | "resultsTitle" | "resultsWinner" | "resultsMpLink" | "resultsInformative" | "resultsPickedBy" | "wbdTitle" | "wbdAction" | "wbdConfirmTitle" | "wbdConfirm" | "statusProtected" | "statusBanned" | "statusPicked" | "manualScore" | "manualScoreTitle" | "manualScoreBody" | "manualScoreNoBeatmap" | "manualScoreAutoWinner" | "manualScoreFailed" | "cancel" | "save" | "mapIndex" | "scorePlaceholder" | "accPlaceholder" | "comboPlaceholder" | "statusNotFoundTitle" | "statusNotFoundBody" | "statusErrorTitle" | "statusErrorBody" | "statusGoHome" | "statusTryAgain" | "statusRef" | "bootLoading" | "updateAvailableTitle" | "updateAvailableBody" | "updateForcedTitle" | "updateForcedBody" | "updateForcedNoPackage" | "updateCurrentVersion" | "updateNow" | "updateLater" | "draftQuickPick" | "draftNoMaps" | "matchIndexBadge" | "localSectionTitle" | "localSectionSubtitle" | "localEmpty" | "localCreate" | "localImport" | "localExport" | "localDelete" | "localDeleteConfirm" | "localBadge" | "localFilterSource" | "localFilterAll" | "localFilterLocal" | "localFilterRemote" | "localEditEdition" | "localEdit" | "localEditTeam" | "localEditMember" | "localEditMappool" | "localEditBeatmap" | "localEditMatch" | "localTabMatches" | "localTabMappools" | "localTabTeams" | "localFetchBeatmap" | "localFetchingBeatmap" | "localFetchBeatmapFailed" | "localBeatmapPreview" | "localPreview" | "localCopyId" | "localCopied" | "localNoCover" | "localTournamentName" | "localEditionName" | "localAbbreviation" | "localOpenHub" | "localHubTitle" | "localHubBack" | "localTeamsTitle" | "localTeamName" | "localAddTeam" | "localMembers" | "localMemberName" | "localOsuId" | "localDiscordId" | "localDiscordUsername" | "localAddMember" | "localNoMembers" | "localUnassignedMembers" | "copyDiscordMention" | "localMappoolsTitle" | "localMappoolName" | "localAddMappool" | "localBeatmaps" | "localSlot" | "localOsuBeatmapId" | "localAddBeatmap" | "localMatchesTitle" | "localCreateMatch" | "localMatchName" | "localMatchFormat" | "localFormatTeamMatch" | "localFormatQualifier" | "localFormatPlayAll" | "localPickMappool" | "localPickRed" | "localPickBlue" | "localNoMappool" | "localNoTeams" | "localMatchOpen" | "localMatchDetail" | "localMatchClosed" | "localDetailTitle" | "localDetailDraft" | "localDetailScore" | "localDetailNone" | "localImportFailed" | "localImportOk" | "localImportConfirmTitle" | "localImportConfirmBody" | "localImportConfirmReplace" | "localImportConfirm" | "localSave" | "localRemove" | "localRemoveConfirmTitle" | "localRemoveBeatmapConfirm" | "localRemoveMappoolConfirm" | "localRemoveTeamConfirm" | "localRemovePlayerConfirm" | "localTiebreaker" | "localTiebreakerLong" | "localMemberTeam" | "localDiscordSection" | "localOsuBeatmapIdHint" | "ircShowPassword" | "ircPassHint" | "rulesMore") => string;
  draft: NodeDraft | null;
  editionSettings: Record<string, unknown>;
  roundSettings: Record<string, unknown>;
  lobbySettings: Record<string, unknown>;
  redTeamName: string;
  blueTeamName: string;
  beatmaps: RemoteBeatmap[];
  ircChannel: string | null;
  sendCommand: (channel: string, command: string) => Promise<void>;
  isQualifier: boolean;
  qualifierTeamColumns: { id: string; name: string; side: "red" | "blue" | null; roster: RemotePlayer[]; canRemove: boolean; }[];
  h2hTeamColumns: ({ id: string; name: string; side: "red"; roster: RemotePlayer[]; canRemove: boolean; } | { id: string; name: string; side: "blue"; roster: RemotePlayer[]; canRemove: boolean; })[];
  teams: RemoteTeam[];
  channelState: ChannelIrcState | undefined;
  teamsBusy: boolean;
  setTeamsBusy: React.Dispatch<React.SetStateAction<boolean>>;
  remote: RefereeRemoteClient;
  lobbyId: string;
  qc: QueryClient;
  autoLoadOnPick: boolean;
  setAutoLoadOnPick: React.Dispatch<React.SetStateAction<boolean>>;
  facts: RefereeRulesFacts;
  lobbyFinished: boolean;
  matchId: string | number | null | undefined;
}) {
  return (
    <>
      <DraftHelperBar
        t={t}
        draft={draft}
        rules={{ ...editionSettings, ...roundSettings, ...lobbySettings }}
        redTeamName={redTeamName}
        blueTeamName={blueTeamName}
        beatmaps={beatmaps}
        ircChannel={ircChannel}
        onSendCommand={sendCommand}
      />

      <MatchTeamsPanel
        t={t}
        teams={isQualifier ? qualifierTeamColumns : h2hTeamColumns}
        allEditionTeams={teams}
        slots={channelState?.slots ?? []}
        ircChannel={ircChannel}
        qualifier={isQualifier}
        busy={teamsBusy}
        onSendCommand={sendCommand}
        onAddTeam={
          isQualifier
            ? async (teamId) => {
                setTeamsBusy(true)
                try {
                  await remote.addLobbyTeam(lobbyId, teamId)
                  void qc.invalidateQueries({ queryKey: ["ref-lobby", lobbyId] })
                } finally {
                  setTeamsBusy(false)
                }
              }
            : undefined
        }
        onRemoveTeam={
          isQualifier
            ? async (teamId) => {
                setTeamsBusy(true)
                try {
                  await remote.removeLobbyTeam(lobbyId, teamId)
                  void qc.invalidateQueries({ queryKey: ["ref-lobby", lobbyId] })
                } finally {
                  setTeamsBusy(false)
                }
              }
            : undefined
        }
      />

      <MappoolPanel
        t={t}
        beatmaps={beatmaps}
        draft={draft}
        redTeamName={redTeamName}
        blueTeamName={blueTeamName}
        ircChannel={ircChannel}
        autoLoadOnPick={autoLoadOnPick}
        onAutoLoadOnPickChange={setAutoLoadOnPick}
        pickTimerSeconds={timerSecondsForDraftStep(
          activeDraftStep(draft)?.type,
          facts.timers,
          facts.timers.pickSec ?? 90,
        )}
        onSendCommand={sendCommand}
      />

      {!lobbyFinished ? (
        <Panel>
          <Panel.Body>
            <WbdConfirm
              t={t}
              redTeamName={redTeamName}
              blueTeamName={blueTeamName}
              onConfirm={async (winner) => {
                const loserSide = winner === "home" ? "away" : "home"
                await remote.forfeitLobby(lobbyId, { side: loserSide })
                void qc.invalidateQueries({ queryKey: ["ref-lobby", lobbyId] })
                if (matchId != null) {
                  void qc.invalidateQueries({ queryKey: ["ref-match", String(matchId)] })
                }
              }}
            />
          </Panel.Body>
        </Panel>
      ) : null}
    </>
  );
}
