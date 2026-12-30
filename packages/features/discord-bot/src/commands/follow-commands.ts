import type { DiscordBotSources } from '../infrastructure/sources.js';
import type { FollowService } from '@osutourney/community';
import { followTargetSchema, type FollowTarget } from '@osutourney/contracts/community';


import { type DiscordInteraction, type InteractionOption, option, required, say, slashEntityId } from '../bot-support.js';
import type { BotAccess } from './bot-access.js';

/** What a member wants to hear about; the worker sends the news by DM. */
export class FollowCommands {
  constructor(
    private readonly sources: DiscordBotSources,
    private readonly access: BotAccess,
    private readonly follows: FollowService,
  ) {}

  async team(input: DiscordInteraction, options?: InteractionOption[]) {
    const name = String(option(options, 'name') ?? '').trim();
    if (!name) return required('name');
    const edition = await this.access.activeEdition(input.guild_id);
    if (!edition) return say((t) => t.noEdition);
    const teams = await this.sources.editionTeams(edition.id);
    const team = teams.find((row) => row.name.toLowerCase() === name.toLowerCase());
    if (!team) return say((t) => t.notFound.team);
    return this.add(input, { type: 'team', id: team.id }, team.name);
  }

  async player(input: DiscordInteraction, options?: InteractionOption[]) {
    const discordId = String(option(options, 'user') ?? '');
    if (!discordId) return required('user');
    const player = await this.sources.userByDiscordId(discordId);
    if (!player) return say((t) => t.notFound.player);
    return this.add(input, { type: 'player', id: player.id }, player.username);
  }

  async match(input: DiscordInteraction, options?: InteractionOption[]) {
    const id = slashEntityId(option(options, 'id'));
    if (id == null) return required('id');
    const match = await this.access.ownMatch(input.guild_id, id);
    if (!match) return say((t) => t.notFound.match);
    return this.add(input, { type: 'match', id }, `#${id}`);
  }

  async list(input: DiscordInteraction) {
    const user = await this.access.linkedUser(input);
    if (!user) return this.access.linkFirst();
    const followed = await this.follows.list(user.id);
    if (!followed.length) return say((t) => t.followNone);
    const ids = (type: FollowTarget['type']) => followed.filter((row) => row.type === type).map((row) => row.id);
    const [teamRows, playerRows] = await Promise.all([
      this.sources.teams(ids('team')), this.sources.users(ids('player')),
    ]);
    const names = new Map<string, string>([
      ...teamRows.map((row) => [`team:${row.id}`, row.name] as const),
      ...playerRows.map((row) => [`player:${row.id}`, row.username] as const),
    ]);
    return say(() => followed.map((row) =>
      `\`${row.type} ${row.id}\` ${names.get(`${row.type}:${row.id}`) ?? ''}`.trim()).join('\n'));
  }

  async stop(input: DiscordInteraction, options?: InteractionOption[]) {
    const user = await this.access.linkedUser(input);
    if (!user) return this.access.linkFirst();
    const target = followTargetSchema.safeParse({ type: option(options, 'type'), id: option(options, 'id') });
    if (!target.success) return required('type, id');
    await this.follows.unfollow(user.id, target.data);
    return say((t) => t.followStopped);
  }

  private async add(input: DiscordInteraction, target: FollowTarget, name: string) {
    const user = await this.access.linkedUser(input);
    if (!user) return this.access.linkFirst();
    await this.follows.follow(user.id, target);
    return say((t) => t.followAdded(name));
  }
}
