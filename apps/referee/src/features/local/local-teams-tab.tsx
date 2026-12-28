import { Button, EmptyState, IconButton, Panel, Stack, TabsContent, Text } from '@osutourney/ui';
import { IconPencil, IconPlus } from '@tabler/icons-react';

export function LocalTeamsTab({
  t,
  openMatch,
  bundle,
  formatLabel,
  openExisting,
  setDetailMatchId,
}: {
  t: (key: "appTitle" | "navHome" | "backToHome" | "statusApiOffline" | "statusIrcConnected" | "statusIrcDisconnected" | "signInTitle" | "signInBody" | "signIn" | "signOut" | "homeTitle" | "homeSubtitle" | "homeEmpty" | "openEdition" | "editionMatchesTitle" | "editionMatchesEmpty" | "claimReferee" | "leaveReferee" | "openMatch" | "noMpYet" | "createLobbyBtn" | "creatingLobby" | "configureIrcFirst" | "ircNeededTitle" | "ircNeededBody" | "ircNeededOpen" | "ircModalTitle" | "ircModalBody" | "ircUserLabel" | "ircPassLabel" | "ircSaveKeychain" | "ircConnect" | "ircDisconnect" | "ircClearCreds" | "ircChannelsTitle" | "ircSendPlaceholder" | "ircSend" | "ircTogglePanel" | "lobbyTelemetrySize" | "lobbyTelemetryPlayers" | "lobbyTelemetryTimer" | "lobbyTelemetryNoTimer" | "lobbyTelemetryFormat" | "lobbyTelemetryWinCond" | "lobbyTelemetryMods" | "timerSecondsLabel" | "startSecondsLabel" | "lobbyRoomActions" | "btnStartTimer" | "btnAbortTimer" | "btnSettings" | "btnStartMatch" | "btnAbortMatch" | "btnLock" | "btnUnlock" | "btnCloseLobby" | "teamsTitle" | "teamRed" | "teamBlue" | "invitePlayer" | "inviteTeam" | "inviteAll" | "addTeam" | "addTeamPlaceholder" | "removeTeam" | "noTeams" | "playerInLobby" | "playerReady" | "playerNotReady" | "playerNoMap" | "playerOffline" | "playerSlot" | "noRosterPlayers" | "mappoolTitle" | "mappoolStatusHint" | "mappoolEmpty" | "autoLoadOnPick" | "actionProtect" | "actionBan" | "actionPick" | "actionLoadMp" | "actionCopyMap" | "actionCopyId" | "actionCopyMods" | "activeSideLabel" | "sheetTitle" | "rulesTitle" | "ruleBestOf" | "ruleTeamSize" | "ruleScoreMode" | "ruleBans" | "ruleProtects" | "ruleProtectOrder" | "ruleBanOrder" | "ruleFirstPick" | "ruleRollOutcome" | "orderAbba" | "orderAbab" | "orderWinnerFirst" | "orderLoserFirst" | "orderFixed" | "firstPickRoll" | "firstPickRed" | "firstPickBlue" | "rollWinnerChooses" | "rollWinnerChoosesBans" | "rollWinnerChoosesProtects" | "rollWinnerFirstPick" | "rollWinnerFirstBan" | "rollWinnerFirstProtectBan" | "ruleDoublePick" | "ruleDoubleBan" | "ruleSameModPick" | "ruleSameModBan" | "ruleWarmups" | "ruleBlindProtects" | "ruleTierBan" | "ruleLineupTiers" | "rollHigherSeedChooses" | "ruleTimeouts" | "ruleFreemod" | "ruleTimerProtect" | "ruleTimerBan" | "ruleTimerPick" | "unlimited" | "yes" | "no" | "helperTitle" | "helperIdle" | "helperTimer" | "helperAbortTimer" | "helperSetRules" | "helperInviteRed" | "helperInviteBlue" | "helperInviteStreamer" | "helperCopyState" | "stateTitle" | "stateSendChat" | "stateSent" | "rundownRoll" | "whoStarts" | "whoWonRoll" | "rollWinner" | "startsSide" | "firstProtectBan" | "firstBan" | "starterSelected" | "pickStarterHint" | "pickStarterHintBanOnly" | "pickRollWinnerHint" | "choosePrompt" | "choiceFirstPick" | "choiceFirstBan" | "choiceFirstProtectBan" | "rundownProtects" | "rundownBans" | "rundownPicks" | "pickSlot" | "pickPending" | "playWins" | "draftStart" | "draftUndo" | "draftSkipTurn" | "draftSkipConfirmTitle" | "draftSkipConfirmBody" | "goToDraft" | "saveScore" | "copyResults" | "copied" | "importScores" | "lockScores" | "closeAndAdvance" | "endMatch" | "endMatchConfirmTitle" | "endMatchConfirmBody" | "abortMatchConfirmTitle" | "abortMatchConfirmBody" | "closeLobbyConfirmTitle" | "closeLobbyConfirmBody" | "closeAdvanceConfirmTitle" | "closeAdvanceConfirmBody" | "confirmAction" | "flowTitle" | "flowSetup" | "flowDraft" | "flowScores" | "flowFinish" | "workspaceEmpty" | "broadcastTitle" | "broadcastHint" | "streamTitle" | "announcement" | "startingSoon" | "startingSoonNoRoster" | "resultsTitle" | "resultsWinner" | "resultsMpLink" | "resultsInformative" | "resultsPickedBy" | "wbdTitle" | "wbdAction" | "wbdConfirmTitle" | "wbdConfirm" | "statusProtected" | "statusBanned" | "statusPicked" | "manualScore" | "manualScoreTitle" | "manualScoreBody" | "manualScoreNoBeatmap" | "manualScoreAutoWinner" | "manualScoreFailed" | "cancel" | "save" | "mapIndex" | "scorePlaceholder" | "accPlaceholder" | "comboPlaceholder" | "statusNotFoundTitle" | "statusNotFoundBody" | "statusErrorTitle" | "statusErrorBody" | "statusGoHome" | "statusTryAgain" | "statusRef" | "bootLoading" | "updateAvailableTitle" | "updateAvailableBody" | "updateForcedTitle" | "updateForcedBody" | "updateForcedNoPackage" | "updateCurrentVersion" | "updateNow" | "updateLater" | "draftQuickPick" | "draftNoMaps" | "matchIndexBadge" | "localSectionTitle" | "localSectionSubtitle" | "localEmpty" | "localCreate" | "localImport" | "localExport" | "localDelete" | "localDeleteConfirm" | "localBadge" | "localFilterSource" | "localFilterAll" | "localFilterLocal" | "localFilterRemote" | "localEditEdition" | "localEdit" | "localEditTeam" | "localEditMember" | "localEditMappool" | "localEditBeatmap" | "localEditMatch" | "localTabMatches" | "localTabMappools" | "localTabTeams" | "localFetchBeatmap" | "localFetchingBeatmap" | "localFetchBeatmapFailed" | "localBeatmapPreview" | "localPreview" | "localCopyId" | "localCopied" | "localNoCover" | "localTournamentName" | "localEditionName" | "localAbbreviation" | "localOpenHub" | "localHubTitle" | "localHubBack" | "localTeamsTitle" | "localTeamName" | "localAddTeam" | "localMembers" | "localMemberName" | "localOsuId" | "localDiscordId" | "localDiscordUsername" | "localAddMember" | "localNoMembers" | "localUnassignedMembers" | "copyDiscordMention" | "localMappoolsTitle" | "localMappoolName" | "localAddMappool" | "localBeatmaps" | "localSlot" | "localOsuBeatmapId" | "localAddBeatmap" | "localMatchesTitle" | "localCreateMatch" | "localMatchName" | "localMatchFormat" | "localFormatTeamMatch" | "localFormatQualifier" | "localFormatPlayAll" | "localPickMappool" | "localPickRed" | "localPickBlue" | "localNoMappool" | "localNoTeams" | "localMatchOpen" | "localMatchDetail" | "localMatchClosed" | "localDetailTitle" | "localDetailDraft" | "localDetailScore" | "localDetailNone" | "localImportFailed" | "localImportOk" | "localImportConfirmTitle" | "localImportConfirmBody" | "localImportConfirmReplace" | "localImportConfirm" | "localSave" | "localRemove" | "localRemoveConfirmTitle" | "localRemoveBeatmapConfirm" | "localRemoveMappoolConfirm" | "localRemoveTeamConfirm" | "localRemovePlayerConfirm" | "localTiebreaker" | "localTiebreakerLong" | "localMemberTeam" | "localDiscordSection" | "localOsuBeatmapIdHint" | "ircShowPassword" | "ircPassHint" | "rulesMore") => string;
  openMatch: (match?: { id: string; name: string; format: "team_match" | "qualifier" | "play_all"; status: "open" | "closed" | "forfeit"; createdAt: string; updatedAt: string; homeTeamId?: string | null | undefined; awayTeamId?: string | null | undefined; mappoolId?: string | null | undefined; rules?: { format: "team_match" | "qualifier" | "play_all"; draft: { bansPerTeam: number; protectsPerTeam: number; bestOf: number; firstTo: number; firstPick: "roll" | "red" | "blue"; protectOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; banOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; doublePick?: boolean | undefined; doubleBan?: boolean | undefined; maxSameModPickStreak?: number | undefined; maxSameModBanStreak?: number | undefined; tiebreaker?: boolean | undefined; playersPerSide?: number | undefined; }; teamSize?: number | undefined; } | undefined; result?: Record<string, unknown> | undefined; closedAt?: string | null | undefined; } | undefined) => void;
  bundle: { kind: "osutourney.referee.local"; version: 1; tournament: { id: string; name: string; createdAt: string; updatedAt: string; abbreviation?: string | undefined; }; edition: { id: string; name: string; createdAt: string; updatedAt: string; tournamentId: string; matchRules: { format: "team_match" | "qualifier" | "play_all"; draft: { bansPerTeam: number; protectsPerTeam: number; bestOf: number; firstTo: number; firstPick: "roll" | "red" | "blue"; protectOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; banOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; doublePick?: boolean | undefined; doubleBan?: boolean | undefined; maxSameModPickStreak?: number | undefined; maxSameModBanStreak?: number | undefined; tiebreaker?: boolean | undefined; playersPerSide?: number | undefined; }; teamSize?: number | undefined; }; }; teams: { id: string; name: string; captainId: string | null; logoUrl: string | null; seed: number | null; }[]; players: { id: string; teamId: string | null; username: string; osuId: string | null; osuUsername: string | null; discordId: string | null; discordUsername: string | null; isReserve?: boolean | undefined; }[]; mappools: { id: string; name: string; beatmaps: { id: string; slot: string; tiebreaker?: boolean | undefined; length?: number | undefined; version?: string | undefined; osuBeatmapId?: string | number | undefined; beatmapSetId?: string | number | undefined; mod?: string | undefined; title?: string | undefined; artist?: string | undefined; mapper?: string | undefined; sr?: number | undefined; bpm?: number | undefined; cs?: number | undefined; ar?: number | undefined; od?: number | undefined; hp?: number | undefined; maxCombo?: number | undefined; coverUrl?: string | undefined; songUrl?: string | undefined; unbannable?: boolean | undefined; unprotectable?: boolean | undefined; }[]; }[]; matches: { id: string; name: string; format: "team_match" | "qualifier" | "play_all"; status: "open" | "closed" | "forfeit"; createdAt: string; updatedAt: string; homeTeamId?: string | null | undefined; awayTeamId?: string | null | undefined; mappoolId?: string | null | undefined; rules?: { format: "team_match" | "qualifier" | "play_all"; draft: { bansPerTeam: number; protectsPerTeam: number; bestOf: number; firstTo: number; firstPick: "roll" | "red" | "blue"; protectOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; banOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; doublePick?: boolean | undefined; doubleBan?: boolean | undefined; maxSameModPickStreak?: number | undefined; maxSameModBanStreak?: number | undefined; tiebreaker?: boolean | undefined; playersPerSide?: number | undefined; }; teamSize?: number | undefined; } | undefined; result?: Record<string, unknown> | undefined; closedAt?: string | null | undefined; }[]; lobbies: { id: string; name: string; status: "open" | "closed" | "forfeit"; matchId: string; teamIds: string[]; settings: Record<string, unknown>; mappoolId?: string | null | undefined; draft?: unknown; closedAt?: string | null | undefined; externalId?: string | null | undefined; redTeamId?: string | null | undefined; blueTeamId?: string | null | undefined; refereeUserId?: string | number | null | undefined; }[]; };
  formatLabel: (format: "team_match" | "qualifier" | "play_all") => string;
  openExisting: (match: { id: string; name: string; format: "team_match" | "qualifier" | "play_all"; status: "open" | "closed" | "forfeit"; createdAt: string; updatedAt: string; homeTeamId?: string | null | undefined; awayTeamId?: string | null | undefined; mappoolId?: string | null | undefined; rules?: { format: "team_match" | "qualifier" | "play_all"; draft: { bansPerTeam: number; protectsPerTeam: number; bestOf: number; firstTo: number; firstPick: "roll" | "red" | "blue"; protectOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; banOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; doublePick?: boolean | undefined; doubleBan?: boolean | undefined; maxSameModPickStreak?: number | undefined; maxSameModBanStreak?: number | undefined; tiebreaker?: boolean | undefined; playersPerSide?: number | undefined; }; teamSize?: number | undefined; } | undefined; result?: Record<string, unknown> | undefined; closedAt?: string | null | undefined; }) => void;
  setDetailMatchId: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  return (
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
                        <IconButton
                          type="button"
                          variant="ghost"
                          aria-label={t("localEdit")}
                          title={t("localEdit")}
                          onClick={() => openMatch(match)}
                        >
                          <IconPencil size={16} />
                        </IconButton>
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
  );
}
