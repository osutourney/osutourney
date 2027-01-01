/** Single orders for a Bancho room, with or without a referee in it. */
import type { BanchoIrcClient, MatchReferee } from '@osutourney/autoreferee';
import type { AuditWriter } from '@osutourney/audit';
import type { BanchoAffinityStore } from '@osutourney/bancho-bot';
import { appendLobbyMpId, type CompetitionRepository } from '@osutourney/competition';
import type { BanchoIrcCommand } from '@osutourney/contracts/competition';
import { readLobbySettings } from '@osutourney/contracts/lobby-settings';

function channelFromExternalId(externalId: string): string {
  return externalId.startsWith('#') ? externalId : `#mp_${externalId}`;
}

function channelFromLobby(lobby: Record<string, unknown> | undefined): string | undefined {
  if (!lobby) return undefined;
  if (typeof lobby.externalId === 'string' && lobby.externalId) {
    return channelFromExternalId(lobby.externalId);
  }
  const settings = readLobbySettings(lobby.settings);
  if (typeof settings.osuLobbyId === 'string') return `#mp_${settings.osuLobbyId}`;
  return undefined;
}

export type RoomCommandDeps = {
  repo: CompetitionRepository;
  audit: AuditWriter;
  affinity: BanchoAffinityStore;
  clientFor(accountKey: string | undefined, lobbyId: number): Promise<BanchoIrcClient>;
  liveMatch(lobbyId: number): MatchReferee | undefined;
  release(lobbyId: number, accountKey: string | undefined): Promise<void>;
};

export async function runRoomCommand(deps: RoomCommandDeps, command: BanchoIrcCommand): Promise<Record<string, unknown>> {
  const irc = await deps.clientFor(command.accountKey, command.lobby_id);
  const lobby = await deps.repo.getLobby(command.lobby_id);
  const requestedChannel = () => {
    if (typeof command.payload.channel === 'string') return command.payload.channel;
    if (typeof command.payload.externalId === 'string') return channelFromExternalId(command.payload.externalId);
    return channelFromLobby(lobby as Record<string, unknown> | undefined);
  };
  const channel = requestedChannel();

  switch (command.type) {
    case 'invite_player': {
      if (!channel) throw new Error('Lobby has no Bancho channel');
      const target = String(command.payload.osuId ?? command.payload.username ?? '');
      if (!target) throw new Error('invite target required');
      await irc.invitePlayer(channel, target);
      return { ok: true, channel, target };
    }
    case 'addref': {
      if (!channel) throw new Error('Lobby has no Bancho channel');
      const target = String(command.payload.osuId ?? command.payload.username ?? '');
      if (!target) throw new Error('addref target required');
      await irc.addref(channel, target);
      return { ok: true, channel, target };
    }
    case 'announce': {
      if (!channel) return { skipped: true, reason: 'no_channel' };
      await irc.sendMessage(channel, String(command.payload.message ?? ''));
      return { ok: true, channel };
    }
    case 'close_lobby': {
      if (!channel) return { skipped: true, reason: 'no_channel' };
      const liveMatch = deps.liveMatch(command.lobby_id);
      if (liveMatch) await liveMatch.close();
      else await irc.closeLobby(channel);
      await deps.release(command.lobby_id, command.accountKey);
      return { ok: true, channel };
    }
    case 'inspect_ready': {
      if (!channel) throw new Error('Lobby has no Bancho channel');
      const inspected = await irc.inspectLobbyReady(channel);
      return { ok: true, channel, ...inspected };
    }
    case 'set_map': {
      if (!channel) throw new Error('Lobby has no Bancho channel');
      await irc.setMap(
        channel,
        String(command.payload.beatmap_id ?? ''),
        Array.isArray(command.payload.mods) ? command.payload.mods.map(String) : undefined,
        typeof command.payload.mode === 'number' ? command.payload.mode : undefined,
      );
      return { ok: true, channel };
    }
    case 'start_match': {
      if (!channel) throw new Error('Lobby has no Bancho channel');
      await irc.startMatch(channel);
      return { ok: true, channel };
    }
    case 'create_lobby': {
      // Auto-ref path uses MatchReferee.start(); keep for ops smoke only.
      const created = await irc.createMultiLobby(String(command.payload.name ?? `OT ${String(command.lobby_id).slice(0, 8)}`));
      await appendLobbyMpId(deps.repo, deps.audit, command.lobby_id, created.mpId);
      await deps.affinity.bindMp(created.mpId, command.lobby_id);
      return { ok: true, ...created };
    }
    default:
      return { skipped: true, reason: `unsupported_irc_command:${command.type}` };
  }
}
