import { activeDraftStep } from '@osutourney/rules/node-draft';
import { timerSecondsForDraftStep } from '@osutourney/rules/referee-rules-facts';
import { Panel } from '@osutourney/ui';
import { type RefereeRemoteClient, type RemoteBeatmap } from '../../lib/remote-api';
import { DraftHelperBar } from './draft-helper-bar';
import { MappoolPanel } from './mappool-panel';
import { MatchTeamsPanel } from './match-teams-panel';
import { WbdConfirm } from './wbd-confirm';
import type { MatchFlowStep } from './match-flow-step';
import type { NodeDraft } from '@osutourney/rules/node-draft';
import type { RemotePlayer } from '../../lib/remote-api';
import type { RemoteTeam } from '../../lib/remote-api';
import type { ChannelIrcState } from '../../lib/irc-bridge';
import type { QueryClient } from '@tanstack/react-query';
import type { RefereeRulesFacts } from '@osutourney/rules/referee-rules-facts';
import type { RefereeMessageKey } from "../../lib/i18n"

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
  step,
  skipDraft,
}: {
  t: (key: RefereeMessageKey) => string;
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
  step: MatchFlowStep;
  skipDraft: boolean;
}) {
  return (
    <>
      {step === "draft" ? (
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

      ) : null}

      {step === "setup" ? (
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

      ) : null}

      {step === "draft" || (step === "setup" && skipDraft) ? (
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

      ) : null}

      {step === "finish" && !lobbyFinished ? (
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
                void qc.invalidateQueries({ queryKey: ["ref-match", lobbyId] })
              }}
            />
          </Panel.Body>
        </Panel>
      ) : null}
    </>
  );
}
