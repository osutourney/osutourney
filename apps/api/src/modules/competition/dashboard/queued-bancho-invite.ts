import { enqueueIrcCommand } from '@osutourney/bancho-bot';
import type { BanchoInvitePort } from '@osutourney/competition';
import type { Queue } from 'bullmq';

/** Competition invites a player by queueing the order for whoever holds the IRC connection. */
export function createQueuedBanchoInvitePort(
  ircQueue: Queue,
  lobbyId: number,
): BanchoInvitePort {
  return {
    async invitePlayer(lobbyExternalId, osuId) {
      const job = await enqueueIrcCommand(ircQueue, {
        type: 'invite_player',
        lobby_id: lobbyId,
        payload: { externalId: lobbyExternalId, osuId },
      });
      return { invited: true, stub: false, detail: 'queued_irc', event_id: job.event_id };
    },
  };
}
