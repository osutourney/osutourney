import type { DiscordBotSources } from '../infrastructure/sources.js';
import { mergeLobbySettingsRow } from '@osutourney/competition';
import { isDiscordAdminPermissions } from '../guild-service.js';
import { appendAuditLog } from '@osutourney/audit';
import { type TournamentLanguage } from '@osutourney/contracts/tournament-language';
import { type Database } from '@osutourney/database';

import type { BotCapability, DiscordBotActions } from '../actions.js';
import { guildHasActiveDonation, type DiscordInteraction, say } from '../bot-support.js';

/** Who is asking, on which edition, and whether they may. */
export class BotAccess {
  constructor(
    private readonly db: Database,
    private readonly actions: DiscordBotActions,
    private readonly sources: DiscordBotSources,
    private readonly verifyUrl: (language: TournamentLanguage) => string = () => '/settings',
  ) {}

  linkFirst() {
    return say((t) => t.linkFirst(this.verifyUrl(t.language)));
  }

  async activeEdition(guildId?: string) {
    if (!guildId) return undefined;
    return (await this.sources.guildEditions(guildId))[0];
  }

  async linkedUser(input: DiscordInteraction) {
    const discordId = input.member?.user?.id ?? input.user?.id;
    if (!discordId) return undefined;
    return this.sources.userByDiscordId(discordId);
  }

  async requireDonor(guildId?: string) {
    if (!guildId) return say((t) => t.serverOnly);
    if (!guildHasActiveDonation(await this.sources.entitlement(guildId))) {
      return say((t) => t.packNeedsDonation);
    }
    return null;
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
    return this.ofEdition(guildId, await this.sources.lobby(id));
  }

  async ownMappool(guildId: string | undefined, id: number) {
    return this.ofEdition(guildId, await this.sources.mappool(id));
  }

  async ownNode(guildId: string | undefined, id: number) {
    const edition = await this.activeEdition(guildId);
    const node = edition ? await this.sources.bracketNode(id) : undefined;
    if (!edition || !node) return undefined;
    const brackets = await this.sources.editionBrackets(edition.id);
    return brackets.some(({ bracket }) => bracket.id === node.bracket_id) ? node : undefined;
  }

  async ownMatch(guildId: string | undefined, id: number) {
    return this.ofEdition(guildId, await this.sources.match(id));
  }

  private async ofEdition<T extends { edition_id: number }>(guildId: string | undefined, row: T | undefined) {
    const edition = await this.activeEdition(guildId);
    return edition && row?.edition_id === edition.id ? row : undefined;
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
