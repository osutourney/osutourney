import { mergeLobbySettingsRow } from '@osutourney/competition';
import { isDiscordAdminPermissions } from '../guild-service.js';
import { appendAuditLog } from '@osutourney/audit';
import { type TournamentLanguage } from '@osutourney/contracts/tournament-language';
import {
  bracketNodes,
  brackets,
  divisions,
  editions,
  entitlements,
  lobbies,
  mappools,
  matches,
  phases,
  tournaments,
  users,
  type Database,
} from '@osutourney/database';
import { and, desc, eq, or } from 'drizzle-orm';
import type { BotCapability, DiscordBotActions } from '../actions.js';
import { guildHasActiveDonation, type DiscordInteraction, say } from '../bot-support.js';

/** Who is asking, on which edition, and whether they may. */
export class BotAccess {
  constructor(
    private readonly db: Database,
    private readonly actions: DiscordBotActions,
    private readonly verifyUrl: (language: TournamentLanguage) => string = () => '/settings',
  ) {}

  linkFirst() {
    return say((t) => t.linkFirst(this.verifyUrl(t.language)));
  }

  async activeEdition(guildId?: string) {
    if (!guildId) return undefined;
    const [row] = await this.db.select({ edition: editions })
      .from(tournaments)
      .innerJoin(editions, eq(editions.tournament_id, tournaments.id))
      .where(eq(tournaments.guild_id, guildId))
      .orderBy(desc(editions.index))
      .limit(1);
    return row?.edition;
  }

  async linkedUser(input: DiscordInteraction) {
    const discordId = input.member?.user?.id ?? input.user?.id;
    if (!discordId) return undefined;
    return (await this.db.select().from(users).where(eq(users.discordId, discordId)).limit(1))[0];
  }

  async requireDonor(guildId?: string) {
    if (!guildId) return say((t) => t.serverOnly);
    const [row] = await this.db
      .select()
      .from(entitlements)
      .where(eq(entitlements.guild_id, guildId))
      .limit(1);
    if (!guildHasActiveDonation(row)) {
      return say((t) => t.packNeedsDonation);
    }
    return null;
  }

  dbPair() {
    return { dbRead: this.db, dbWrite: this.db };
  }

  /** Undefined when the member may run the command in the current edition of the server. */
  async requirePermission(input: DiscordInteraction, capability: BotCapability) {
    const edition = await this.activeEdition(input.guild_id);
    const user = await this.linkedUser(input);
    if (!edition || !user) return say((t) => t.needsEditionAndAccount);
    if (this.isServerAdmin(input) || await this.actions.hasCapability(edition.id, user.id, capability)) return undefined;
    return say((t) => t.noPermission);
  }

  isServerAdmin(input: DiscordInteraction) {
    return isDiscordAdminPermissions(input.member?.permissions ?? '0');
  }

  /** The lobby, only when it belongs to the current edition of the server. */
  /** Writes only these keys: the autoreferee and the dashboard save theirs in the same settings. */
  async mergeLobbySettings(id: number, values: Record<string, unknown>, columns: { externalId?: string } = {}) {
    const [row] = await mergeLobbySettingsRow(this.db, id, values, columns).returning();
    return row;
  }

  async ownLobby(guildId: string | undefined, id: number) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return undefined;
    return (await this.db.select().from(lobbies)
      .where(and(eq(lobbies.id, id), eq(lobbies.edition_id, edition.id))).limit(1))[0];
  }

  async ownMappool(guildId: string | undefined, id: number) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return undefined;
    return (await this.db.select().from(mappools)
      .where(and(eq(mappools.id, id), eq(mappools.edition_id, edition.id))).limit(1))[0];
  }

  async ownNode(guildId: string | undefined, id: number) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return undefined;
    const [row] = await this.db.select({ node: bracketNodes }).from(bracketNodes)
      .innerJoin(brackets, eq(bracketNodes.bracket_id, brackets.id))
      .leftJoin(divisions, eq(brackets.division_id, divisions.id))
      .leftJoin(phases, eq(brackets.phase_id, phases.id))
      .where(and(eq(bracketNodes.id, id), or(eq(divisions.edition_id, edition.id), eq(phases.edition_id, edition.id))))
      .limit(1);
    return row?.node;
  }

  async ownMatch(guildId: string | undefined, id: number) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return undefined;
    return (await this.db.select().from(matches)
      .where(and(eq(matches.id, id), eq(matches.edition_id, edition.id))).limit(1))[0];
  }

  audit(
    action: string,
    entityType: string,
    entityId: number | string | undefined,
    actor_id: number | undefined,
    after: unknown,
    metadata: Record<string, unknown> = {},
  ) {
    return appendAuditLog(this.db, {
      action,
      entityType,
      entityId: entityId == null ? null : String(entityId),
      actor_id: actor_id ?? null,
      after,
      metadata,
    });
  }
}
