import { insertTournament, updateTournamentRow } from '@osutourney/tournament';
import { editions, staffMembers, tournaments, users, type Database } from '@osutourney/database';
import { and, desc, eq } from 'drizzle-orm';
import type { DiscordBotActions } from '../actions.js';
import {
  type InteractionOption,
  type DiscordInteraction,
  slashEntityId,
  say,
  required,
  option,
  validStatusTransition,
} from '../bot-support.js';
import type { BotAccess } from './bot-access.js';

/** /tournament, /edition and /staff. */
export class TournamentCommands {
  constructor(
    private readonly db: Database,
    private readonly actions: DiscordBotActions,
    private readonly access: BotAccess,
  ) {}

  async tournamentList(guildId?: string) {
    const rows = guildId
      ? await this.db.select().from(tournaments).where(eq(tournaments.guild_id, guildId))
      : [];
    if (rows.length === 0) return say((t) => t.empty.tournaments);
    return say(() => rows.map((row) => `**${row.name}** (\`${row.id}\`)`).join('\n'));
  }

  async tournamentGet(guildId?: string) {
    if (!guildId) return say((t) => t.serverOnly);
    const [row] = await this.db.select().from(tournaments).where(eq(tournaments.guild_id, guildId)).limit(1);
    if (!row) return say((t) => t.notFound.tournament);
    return say((t) => `**${row.name}** · ${row.shortName}${row.active ? ` · ${t.active}` : ''}`);
  }

  async tournamentCreate(input: DiscordInteraction, options?: InteractionOption[]) {
    const user = await this.access.linkedUser(input);
    if (!user) return this.access.linkFirst();
    if (!input.guild_id) return say((t) => t.serverOnly);
    // There is no staff before the first edition: only who runs the server can claim it.
    if (!this.access.isServerAdmin(input)) return say((t) => t.adminOnly);
    const name = String(option(options, 'name') ?? '');
    const shortName = String(option(options, 'short_name') ?? option(options, 'shortName') ?? name.slice(0, 16));
    if (!name) return required('name');
    const [existing] = await this.db.select().from(tournaments).where(eq(tournaments.guild_id, input.guild_id)).limit(1);
    if (existing) return say((t) => t.tournamentExists(existing.name));
    const [row] = await insertTournament(this.db, {
      guild_id: input.guild_id, name, shortName, active: true,
    }).returning();
    await this.access.audit('tournament.create', 'tournament', row?.id, user.id, row);
    return row ? say((t) => t.tournamentCreated(row.name, row.id)) : say((t) => t.notFound.tournament);
  }

  async tournamentUpdate(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'manageAll');
    if (denied) return denied;
    if (!input.guild_id) return say((t) => t.serverOnly);
    // A server can have several: the one of the edition the permission was checked on.
    const edition = await this.access.activeEdition(input.guild_id);
    const [row] = edition
      ? await this.db.select().from(tournaments).where(eq(tournaments.id, edition.tournament_id)).limit(1)
      : [];
    if (!row) return say((t) => t.notFound.tournament);
    const name = option(options, 'name');
    const shortName = option(options, 'short_name') ?? option(options, 'shortName');
    const [updated] = await updateTournamentRow(this.db, row.id, {
      ...(typeof name === 'string' ? { name } : {}),
      ...(typeof shortName === 'string' ? { shortName } : {}),
    }).returning();
    const user = await this.access.linkedUser(input);
    await this.access.audit('tournament.update', 'tournament', row.id, user?.id, updated);
    return say((t) => t.updated(updated?.name ?? row.name));
  }

  async staffList(guildId?: string) {
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select({ staff: staffMembers, user: users }).from(staffMembers)
      .innerJoin(users, eq(staffMembers.user_id, users.id))
      .where(and(eq(staffMembers.edition_id, edition.id), eq(staffMembers.active, true)));
    if (rows.length === 0) return say((t) => t.empty.staff);
    return say(() => rows.map(({ staff, user }) => {
      const roles = Array.isArray(staff.roles) ? staff.roles.join(', ') : 'staff';
      return `**${user.username}** · ${roles}`;
    }).join('\n'));
  }

  async staffAdd(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'manageAll');
    if (denied) return denied;
    const edition = await this.access.activeEdition(input.guild_id);
    const actor = await this.access.linkedUser(input);
    if (!edition || !actor) return say((t) => t.noEdition);
    const userId = slashEntityId(option(options, 'user_id'));
    const role = String(option(options, 'role') ?? '');
    if (userId == null || !role) return required('user_id', 'role');
    // Adding a role keeps the ones the person already has.
    const [current] = await this.db.select().from(staffMembers)
      .where(and(eq(staffMembers.edition_id, edition.id), eq(staffMembers.user_id, userId), eq(staffMembers.active, true)));
    const roles = [...new Set([...(Array.isArray(current?.roles) ? current.roles.map(String) : []), role])];
    await this.actions.setStaff(edition.id, userId, { roles, active: true }, actor.id);
    return say((t) => t.staffAdded(userId, role));
  }

  async staffRemove(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'manageAll');
    if (denied) return denied;
    const edition = await this.access.activeEdition(input.guild_id);
    const actor = await this.access.linkedUser(input);
    if (!edition || !actor) return say((t) => t.noEdition);
    const userId = slashEntityId(option(options, 'user_id'));
    if (userId == null) return required('user_id');
    await this.actions.setStaff(edition.id, userId, { active: false }, actor.id);
    return say((t) => t.staffRemoved(userId));
  }

  async editionList(guildId?: string) {
    if (!guildId) return say((t) => t.serverOnly);
    const rows = await this.db.select({ edition: editions })
      .from(tournaments)
      .innerJoin(editions, eq(editions.tournament_id, tournaments.id))
      .where(eq(tournaments.guild_id, guildId))
      .orderBy(desc(editions.index));
    if (rows.length === 0) return say((t) => t.empty.editions);
    return say((t) => rows.map(({ edition }) => `#${edition.index} **${edition.name}** (${t.editionStatus(edition.status)})`).join('\n'));
  }

  async editionGet(guildId: string | undefined, id: number | null) {
    const edition = id && guildId
      ? (await this.db.select({ edition: editions }).from(editions)
        .innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
        .where(and(eq(editions.id, id), eq(tournaments.guild_id, guildId))).limit(1))[0]?.edition
      : await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.notFound.edition);
    return say((t) => `**${edition.name}** · ${t.editionStatus(edition.status)} · ${edition.gamemode}`);
  }

  async editionCreate(input: DiscordInteraction, options?: InteractionOption[]) {
    if (!input.guild_id) return say((t) => t.serverOnly);
    // The first edition has no staff yet.
    if (!this.access.isServerAdmin(input)) {
      const denied = await this.access.requirePermission(input, 'manageAll');
      if (denied) return denied;
    }
    const [tournament] = await this.db.select().from(tournaments)
      .where(eq(tournaments.guild_id, input.guild_id)).limit(1);
    if (!tournament) return say((t) => t.createTournamentFirst);
    const name = String(option(options, 'name') ?? '');
    if (!name) return required('name');
    const user = await this.access.linkedUser(input);
    const edition = await this.actions.createEdition(tournament.id, name, user?.id);
    return say((t) => (edition ? t.editionCreated(edition.name, edition.id) : t.notFound.edition));
  }

  /** `open` starts the registration and `close` moves to the next stage, one at a time as in the web. */
  async editionLifecycle(input: DiscordInteraction, action: 'open' | 'close') {
    const edition = await this.access.activeEdition(input.guild_id);
    if (!edition) return say((t) => t.noEdition);
    const next: Record<string, string | undefined> = action === 'open'
      ? { draft: 'registration' }
      : { registration: 'screening', active: 'completed' };
    const status = next[edition.status];
    if (!status) return say((t) => (action === 'open' ? t.cannotOpen : t.cannotClose)(t.editionStatus(edition.status)));
    return this.setEditionStatus(input, [{ name: 'status', value: status }]);
  }

  async setEditionStatus(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'manageAll');
    if (denied) return denied;
    const edition = await this.access.activeEdition(input.guild_id);
    const status = String(option(options, 'status') ?? '');
    if (!edition) return say((t) => t.noEdition);
    if (!status) return required('status');
    if (!validStatusTransition(edition.status, status)) return say((t) => t.invalidTransition(t.editionStatus(edition.status), t.editionStatus(status)));
    await this.actions.setEditionStatus(edition.id, status);
    return say((t) => t.editionStatusSet(edition.name, t.editionStatus(status)));
  }
}
