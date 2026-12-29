import { updateMappool } from '@osutourney/mappool';
import { createJobRun } from '@osutourney/queue';
import { brackets, divisions, mappools, phases, rounds, type Database } from '@osutourney/database';
import { and, asc, eq, or } from 'drizzle-orm';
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
    private readonly packQueue: QueueLike | undefined,
    private readonly access: BotAccess,
  ) {}

  async mappoolList(guildId?: string) {
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select().from(mappools).where(eq(mappools.edition_id, edition.id));
    if (rows.length === 0) return say((t) => t.empty.mappools);
    return say((t) => rows.map((pool) => `**${pool.name}** · ${t.status(pool.status)} · \`${pool.id}\``).join('\n'));
  }

  async mappoolGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const [pool] = await this.db.select().from(mappools)
      .where(and(eq(mappools.id, id), eq(mappools.edition_id, edition.id))).limit(1);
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
    const rows = await this.db.select({
      round: rounds,
      phaseName: phases.name,
      divisionName: divisions.name,
    }).from(rounds)
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(or(eq(divisions.edition_id, edition.id), eq(phases.edition_id, edition.id)))
      .orderBy(asc(rounds.index));
    if (rows.length === 0) return say((t) => t.empty.rounds);
    return say((t) => rows.map(({ round, phaseName, divisionName }) => {
      const scope = divisionName ?? phaseName ?? t.edition;
      return `**${scope} / ${round.name}** · \`${round.id}\``;
    }).join('\n'));
  }

  async roundGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.access.activeEdition(guildId);
    const [row] = edition ? await this.db.select({ round: rounds }).from(rounds)
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(and(eq(rounds.id, id), or(eq(divisions.edition_id, edition.id), eq(phases.edition_id, edition.id))))
      .limit(1) : [];
    if (!row) return say((t) => t.notFound.round);
    return say((t) => `**${row.round.name}** · ${t.index} ${row.round.index} · \`${row.round.id}\``);
  }

  async bracketList(guildId?: string) {
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select({
      bracket: brackets,
      phaseName: phases.name,
      divisionName: divisions.name,
    }).from(brackets)
      .leftJoin(phases, eq(brackets.phase_id, phases.id))
      .leftJoin(divisions, eq(brackets.division_id, divisions.id))
      .where(or(eq(divisions.edition_id, edition.id), eq(phases.edition_id, edition.id)));
    if (rows.length === 0) return say((t) => t.empty.brackets);
    return say((t) => rows.map(({ bracket, phaseName, divisionName }) => {
      const scope = divisionName ?? phaseName ?? t.edition;
      return `**${bracket.name}** · ${bracket.type} · ${scope} · \`${bracket.id}\``;
    }).join('\n'));
  }

  async bracketGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.access.activeEdition(guildId);
    const [row] = edition ? await this.db.select({ bracket: brackets }).from(brackets)
      .leftJoin(phases, eq(brackets.phase_id, phases.id))
      .leftJoin(divisions, eq(brackets.division_id, divisions.id))
      .where(and(eq(brackets.id, id), or(eq(divisions.edition_id, edition.id), eq(phases.edition_id, edition.id))))
      .limit(1) : [];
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
