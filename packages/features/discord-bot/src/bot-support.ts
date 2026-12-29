import { isEntitlementActive } from '@osutourney/billing';
import { parseEntityId } from '@osutourney/contracts/ids';
import { discordTimestamp } from '@osutourney/contracts/tournament-language';
import { canTransitionEditionStatus, type EditionStatus } from '@osutourney/edition';
import { type Reply } from './replies.js';
import { listCatalogCommandPaths } from './bot-commands.catalog.js';

export const guildHasActiveDonation = isEntitlementActive;

export type InteractionOption = { name: string; value?: string | number | boolean; options?: InteractionOption[] };

export type DiscordInteraction = {
  type: number;
  /** With `token`, where a late answer is sent. */
  application_id?: string;
  token?: string;
  guild_id?: string;
  /** `permissions` of the member in the server, signed by Discord with the rest. */
  member?: { user?: { id?: string }; permissions?: string };
  user?: { id?: string };
  data?: { name?: string; options?: InteractionOption[] };
  /** Language of the Discord client of the member, such as `es-ES`. */
  locale?: string;
};

export function slashEntityId(value: string | number | boolean | undefined): number | null {
  return typeof value === 'boolean' ? null : parseEntityId(value);
}

export type QueueLike = { add(name: string, data: unknown, options?: { jobId?: string }): Promise<{ id?: string }> };

/** Discord rejects the whole answer past this length. */
export const MESSAGE_MAX = 2000;

export function fitMessage(content: string): string {
  if (content.length <= MESSAGE_MAX) return content;
  const lines = content.split('\n');
  const kept: string[] = [];
  let length = 0;
  for (const line of lines) {
    if (length + line.length + 1 > MESSAGE_MAX - 32) break;
    kept.push(line);
    length += line.length + 1;
  }
  return kept.length > 0 ? `${kept.join('\n')}\n… (+${lines.length - kept.length})` : `${content.slice(0, MESSAGE_MAX - 1)}…`;
}

export const message = (content: string) => ({
  type: 4,
  // Names come from players: they must not ping anyone.
  data: { content: fitMessage(content), flags: 64, allowed_mentions: { parse: [] as string[] } },
});

/** The language is chosen when the command ends: see `languageOf`. */
export const say = (reply: Reply): Reply => reply;

export const required = (...names: string[]) => say((t) => t.required(...names));

export const when = (date: Date | null) => (date ? ` · ${discordTimestamp(date)}` : '');

export const option = (options: InteractionOption[] | undefined, name: string) =>
  options?.find((entry) => entry.name === name)?.value;

/** Paths with real handlers in DiscordBotService.handleInteraction. */
export const implementedBotCommandPaths = [
  'help', 'bot.ping', 'bot.about', 'verify', 'account.me', 'account.unlink',
  'tournament.list', 'tournament.get', 'tournament.create', 'tournament.update',
  'edition.list', 'edition.get', 'edition.set-status', 'edition.create', 'edition.open', 'edition.close',
  'follow.team', 'follow.player', 'follow.match', 'follow.list', 'follow.stop',
  'team.list', 'team.get', 'team.create', 'team.invite',
  'player.list', 'player.get', 'player.register',
  'staff.list', 'staff.add', 'staff.remove',
  'round.list', 'round.get',
  'mappool.list', 'mappool.get', 'mappool.publish', 'mappool.generate-pack',
  'bracket.list', 'bracket.get',
  'bracket-node.get', 'bracket-node.advance',
  'lobby.list', 'lobby.show', 'lobby.create', 'lobby.schedule', 'lobby.lock-scores',
  'lobby.set-referee', 'lobby.claim-referee', 'lobby.leave-referee', 'lobby.set-osu-lobby',
  'lobby.import-scores',
  'match.list', 'match.show', 'match.forfeit',
  'schedule.list', 'schedule.propose-lobby', 'schedule.join-lobby', 'schedule.switch-lobby',
  'schedule.request', 'schedule.confirm',
  'roster.list',
] as const;

export function listMissingBotCommandHandlers(implemented: readonly string[] = implementedBotCommandPaths) {
  const have = new Set<string>(implemented);
  return listCatalogCommandPaths().filter((path) => !have.has(path));
}

export function validStatusTransition(from: string, to: string) {
  return canTransitionEditionStatus(from as EditionStatus, to as EditionStatus);
}
