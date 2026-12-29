import { FollowService } from '@osutourney/community';
import { followTargetSchema, type FollowTarget } from '@osutourney/contracts/community';
import { matches, teams, users, type Database } from '@osutourney/database';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { type DiscordInteraction, type InteractionOption, option, required, say, slashEntityId } from '../bot-support.js';
import type { BotAccess } from './bot-access.js';

/** What a member wants to hear about; the worker sends the news by DM. */
export class FollowCommands {
  private readonly follows: FollowService;

  constructor(private readonly db: Database, private readonly access: BotAccess) {
    this.follows = new FollowService(access.dbPair());
  }

  async team(input: DiscordInteraction, options?: InteractionOption[]) {
    const name = String(option(options, 'name') ?? '').trim();
    if (!name) return required('name');
    const edition = await this.access.activeEdition(input.guild_id);
    if (!edition) return say((t) => t.noEdition);
    const [team] = await this.db.select({ id: teams.id, name: teams.name }).from(teams)
      .where(and(eq(teams.edition_id, edition.id), sql`lower(${teams.name}) = ${name.toLowerCase()}`)).limit(1);
    if (!team) return say((t) => t.notFound.team);
    return this.add(input, { type: 'team', id: team.id }, team.name);
  }

  async player(input: DiscordInteraction, options?: InteractionOption[]) {
    const discordId = String(option(options, 'user') ?? '');
    if (!discordId) return required('user');
    const [player] = await this.db.select({ id: users.id, name: users.username }).from(users)
      .where(eq(users.discordId, discordId)).limit(1);
    if (!player) return say((t) => t.notFound.player);
    return this.add(input, { type: 'player', id: player.id }, player.name);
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
      ids('team').length
        ? this.db.select({ id: teams.id, name: teams.name }).from(teams).where(inArray(teams.id, ids('team'))) : [],
      ids('player').length
        ? this.db.select({ id: users.id, name: users.username }).from(users).where(inArray(users.id, ids('player'))) : [],
      ids('match').length
        ? this.db.select({ id: matches.id }).from(matches).where(inArray(matches.id, ids('match'))) : [],
    ]);
    const names = new Map<string, string>([
      ...teamRows.map((row) => [`team:${row.id}`, row.name] as const),
      ...playerRows.map((row) => [`player:${row.id}`, row.name] as const),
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
