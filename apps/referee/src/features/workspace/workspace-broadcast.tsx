import { activeDraftStep, type DraftSide } from '@osutourney/rules/node-draft';
import { mpLinkFor, type ResultsLabels } from '@osutourney/rules/referee-helpers';
import { timerSecondsForDraftStep } from '@osutourney/rules/referee-rules-facts';
import { BroadcastStrip } from './broadcast-strip';
import { LobbyControlsBar } from './lobby-controls-bar';
import { RefereeRulesPanel } from './referee-rules-panel';
import type { NodeDraft } from '@osutourney/rules/node-draft';
import type { RefereeRulesFacts } from '@osutourney/rules/referee-rules-facts';
import type { ChannelIrcState } from '../../lib/irc-bridge';
import type { RefereeMessageKey } from "../../lib/i18n"

/** The three pieces around the sheet; each step shows the ones it needs. */
export function workspaceBroadcastParts({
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
  t: (key: RefereeMessageKey) => string;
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
  return {
    broadcast: (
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
    ),
    rules: (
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
    ),
    controls: (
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
    ),
  }
}
