/** Where each message of the bot goes by itself, as a channel key of the Discord setup. */
import type { MessageType } from '@osutourney/contracts/message-templates';

const OWN: Partial<Record<MessageType, string>> = {
  match_results: 'results',
  match_live: 'results',
  match_ping: 'match_pings',
  stream_started: 'streams',
};

export const messageChannel = (type: MessageType) => OWN[type] ?? 'announcements';
