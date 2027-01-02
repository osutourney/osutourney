import type { ReactNode } from 'react';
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
  notices,
  facts,
  lobbySettings,
  roundSettings,
  editionSettings,
  ircChannel,
  sendSetRules,
  banchoLobbyName,
  channelState,
  sendCommand,
  clock,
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
  /** The bot notices of the match; null where it has none. */
  notices: ReactNode;
  facts: RefereeRulesFacts;
  lobbySettings: Record<string, unknown>;
  roundSettings: Record<string, unknown>;
  editionSettings: Record<string, unknown>;
  ircChannel: string | null;
  sendSetRules: (channel: string) => Promise<void>;
  banchoLobbyName: string;
  channelState: ChannelIrcState | undefined;
  sendCommand: (channel: string, command: string) => Promise<void>;
  clock: ReactNode;
}) {
  return {
    broadcast: (
      <>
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
        />
        {notices}
      </>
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
          clock={clock}
          onSendCommand={sendCommand}
        />
    ),
  }
}
