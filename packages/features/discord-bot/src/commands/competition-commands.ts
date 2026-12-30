import type { DiscordBotSources } from '../infrastructure/sources.js';
import { updateMappool } from '@osutourney/mappool';
import { createJobRun } from '@osutourney/jobs';
import { type Database } from '@osutourney/database';

import type { DiscordBotActions } from '../actions.js';
import {
  type InteractionOption,
  type DiscordInteraction,
  slashEntityId,
  type QueueLike,
  say,
  required,
  option,
} from '../bot-support.js';
import type { BotAccess } from './bot-access.js';

/** Mappools, rounds and brackets. */
export class CompetitionCommands {
  constructor(
    private readonly db: Database,
    private readonly actions: DiscordBotActions,
    private readonly sources: DiscordBotSources,
    private readonly packQueue: QueueLike | undefined,
    private readonly access: BotAccess,
  ) {}

  async mappoolList(guildId?: string) {
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.sources.editionPools(edition.id);
    if (rows.length === 0) return say((t) => t.empty.mappools);
    return say((t) => rows.map((pool) => `**${pool.name}** · ${t.status(pool.status)} · \`${pool.id}\``).join('\n'));
  }

  async mappoolGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const pool = await this.access.ownMappool(guildId, id);
    if (!pool) return say((t) => t.notFound.mappool);
    return say((t) => `**${pool.name}** · ${t.status(pool.status)}${pool.published && pool.status !== 'published' ? ` · ${t.published}` : ''}`);
  }

  async mappoolPublish(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'modifyMappools');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    if (id == null) return required('id');
    if (!await this.access.ownMappool(input.guild_id, id)) return say((t) => t.notFound.mappool);
    const [pool] = await updateMappool(this.db, id, { status: 'published', published: true }).returning();
    const user = await this.access.linkedUser(input);
    await this.access.audit('mappool.publish', 'mappool', pool?.id, user?.id, pool);
    return say((t) => (pool ? t.mappoolPublished(pool.name) : t.notFound.mappool));
  }

  async mappoolGeneratePack(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'modifyMappools');
    if (denied) return denied;
    if (!this.packQueue) return say((t) => t.packUnavailable);
    const donorDenied = await this.access.requireDonor(input.guild_id);
    if (donorDenied) return donorDenied;
    const mappoolId = slashEntityId(option(options, 'id'));
    if (!mappoolId) return required('id');
    if (!await this.access.ownMappool(input.guild_id, mappoolId)) return say((t) => t.notFound.mappool);
    const event_id = crypto.randomUUID();
    const [run] = await createJobRun(this.db, {
      jobName: 'mappool.generate-pack', status: 'queued', input: { event_id, mappool_id: mappoolId },
    });
    if (!run) return say((t) => t.jobFailed);
    await this.packQueue.add('generate-pack', {
      event_id, mappool_id: mappoolId, job_run_id: run.id,
    }, { jobId: event_id });
    await this.access.audit('mappool.generate_pack.enqueue', 'mappool', mappoolId, undefined, { event_id });
    return say((t) => t.packQueued(mappoolId));
  }

  async roundList(guildId?: string) {
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.sources.editionRounds(edition.id);
    if (rows.length === 0) return say((t) => t.empty.rounds);
    return say((t) => rows.map(({ round, scope }) => `**${scope ?? t.edition} / ${round.name}** · \`${round.id}\``).join('\n'));
  }

  async roundGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.access.activeEdition(guildId);
    const rows = edition ? await this.sources.editionRounds(edition.id) : [];
    const row = rows.find(({ round }) => round.id === id);
    if (!row) return say((t) => t.notFound.round);
    return say((t) => `**${row.round.name}** · ${t.index} ${row.round.index} · \`${row.round.id}\``);
  }

  async bracketList(guildId?: string) {
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.sources.editionBrackets(edition.id);
    if (rows.length === 0) return say((t) => t.empty.brackets);
    return say((t) => rows.map(({ bracket, scope }) =>
      `**${bracket.name}** · ${bracket.type} · ${scope ?? t.edition} · \`${bracket.id}\``).join('\n'));
  }

  async bracketGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.access.activeEdition(guildId);
    const rows = edition ? await this.sources.editionBrackets(edition.id) : [];
    const row = rows.find(({ bracket }) => bracket.id === id);
    if (!row) return say((t) => t.notFound.bracket);
    return say(() => `**${row.bracket.name}** · ${row.bracket.type} · \`${row.bracket.id}\``);
  }

  async bracketNodeGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const node = await this.access.ownNode(guildId, id);
    if (!node) return say((t) => t.notFound.node);
    const state = node.state as Record<string, unknown>;
    return say((t) =>
      `${t.node} \`${node.id}\` · ${t.index} ${node.index}`
      + `${state.home_team_id ? ` · ${t.home} ${state.home_team_id}` : ''}`
      + `${state.away_team_id ? ` · ${t.away} ${state.away_team_id}` : ''}`
      + `${state.winner_team_id ? ` · ${t.winner} ${state.winner_team_id}` : ''}`,
    );
  }

  async bracketNodeAdvance(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'modifyBracketNodes');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const winner = slashEntityId(option(options, 'winner_team_id'));
    if (id == null || winner == null) return required('id', 'winner_team_id');
    const user = await this.access.linkedUser(input);
    if (!user || !await this.access.ownNode(input.guild_id, id)) return say((t) => t.notFound.node);
    await this.actions.advanceNode(id, winner, user.id);
    return say((t) => t.nodeAdvanced(id, winner));
  }
}
