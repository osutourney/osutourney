import type { RosterSources } from './sources.js';
import type { AuditRecorder } from '@osutourney/audit';
import { completeTeams, rosterCap, snakeOrder } from '@osutourney/contracts/roster-draft';
import { readRosterRules, teamComposition, type RosterRules } from '@osutourney/contracts/roster-rules';
import { editions, players, teams, type DbPair } from '@osutourney/database';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { bestFirst } from './domain/team-draft.js';
import { nextAutoTeamName, RosterError, type RosterOverride } from './roster-support.js';
import type { RosterTeams } from './roster-teams.js';

/** Moves players between teams and builds teams out of free agents. */
export class TeamBalancing {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly teams: RosterTeams,
    private readonly sources: RosterSources,
  ) {}

  /** Go repairRoster replace: swap outgoing (on team) with incoming (teamless). */
  async repairRoster(input: {
    team_id: number;
    outgoing_player_id: number;
    incoming_player_id: number;
  }) {
    const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, input.team_id)).limit(1);
    if (!team) throw new RosterError('Team not found', 'NOT_FOUND');
    const [outgoing] = await this.db.dbRead.select().from(players).where(eq(players.id, input.outgoing_player_id)).limit(1);
    const [incoming] = await this.db.dbRead.select().from(players).where(eq(players.id, input.incoming_player_id)).limit(1);
    if (!outgoing || !incoming) throw new RosterError('Player not found', 'NOT_FOUND');
    if (outgoing.team_id !== team.id) throw new RosterError('Outgoing player is not on this team', 'INVALID_STATE');
    if (incoming.team_id) throw new RosterError('Incoming player already has a team', 'INVALID_STATE');
    if (outgoing.edition_id !== team.edition_id || incoming.edition_id !== team.edition_id) {
      throw new RosterError('Player and team belong to different editions', 'EDITION_MISMATCH');
    }
    await this.teams.releaseFromTeam(outgoing.id);
    // A swap keeps the size, also on a team that staff let grow past the cap.
    const updatedIncoming = await this.teams.assignToTeam(incoming.id, team.id, outgoing.isReserve, {
      force: true,
      reason: `Replaces player ${outgoing.id}`,
    });
    await this.audit({
      action: 'roster.repair',
      entityType: 'team',
      entityId: String(team.id),
      after: { outgoing_player_id: outgoing.id, incoming_player_id: incoming.id },
    });
    return { ok: true, team, outgoing, incoming: updatedIncoming };
  }

  /** Go rostersTransfer — accepted player to target team. */
  async transferRoster(input: {
    player_id: number;
    to_team_id: number;
    as_reserve?: boolean;
  } & RosterOverride) {
    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, input.player_id)).limit(1);
    if (!player) throw new RosterError('Player not found', 'NOT_FOUND');
    if (player.status !== 'accepted' && player.status !== 'registered') {
      throw new RosterError('Player must be accepted to transfer', 'INVALID_STATE');
    }
    return this.teams.assignToTeam(input.player_id, input.to_team_id, input.as_reserve ?? false, input);
  }

  /**
   * Snake-draft free agents, best rank first, into auto teams. Open spots of existing teams
   * are filled together with the new teams, and whoever is left becomes a reserve. With tiers,
   * every team gets its share of each one.
   */
  async balanceFreeAgents(edition_id: number, includeExistingTeams = false) {
    // Two runs at once would each create the teams. The second one is refused, not queued:
    // waiting while the first one needs more connections could exhaust the pool.
    return this.db.dbWrite.transaction(async (tx) => {
      const [lock] = await tx.execute<{ locked: boolean }>(
        sql`select pg_try_advisory_xact_lock(hashtext('team-balance'), ${edition_id}::int) as locked`,
      );
      if (!lock?.locked) throw new RosterError('Teams are already being balanced', 'CONFLICT');
      return this.balanceLocked(edition_id, includeExistingTeams);
    });
  }

  private async balanceLocked(edition_id: number, includeExistingTeams: boolean) {
    const edition = await this.sources.edition(edition_id);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    const teamSize = Math.max(1, edition.teamSize);
    const cap = rosterCap(edition);

    const pool = await this.db.dbRead.select().from(players).where(and(
      eq(players.edition_id, edition_id),
      eq(players.status, 'accepted'),
      isNull(players.team_id),
    )).orderBy(sql`${players.rank} asc nulls last`, asc(players.createdAt), asc(players.id));

    let teamRows = await this.teams.listTeamsByEdition(edition_id);
    const allTeamNames = teamRows.map((t) => String(t.name ?? ''));
    if (!includeExistingTeams) teamRows = teamRows.filter((t) => t.source === 'auto');

    let playersAssigned = 0;
    let teamsCreated = 0;

    const deal = async (targets: { id: number; open: number }[], isReserve: boolean) => {
      for (const index of snakeOrder(targets.map((target) => target.open), pool.length)) {
        await this.teams.assignToTeam(pool.shift()!.id, targets[index]!.id, isReserve);
        playersAssigned += 1;
      }
    };

    const members = teamRows.length
      ? await this.db.dbRead.select().from(players).where(inArray(players.team_id, teamRows.map((team) => team.id)))
      : [];
    const sizes = new Map(teamRows.map((team) => [team.id, { starters: 0, total: 0 }]));
    for (const member of members) {
      const size = sizes.get(member.team_id!);
      if (!size) continue;
      size.total += 1;
      if (!member.isReserve) size.starters += 1;
    }

    const rules = readRosterRules(edition.settings);
    if (rules?.tiers.length) {
      const dealt = await this.dealByTier({
        edition_id, cap, rules, pool, members,
        teamIds: teamRows.map((team) => team.id),
        newTeamName: (created) => nextAutoTeamName(allTeamNames, created),
      });
      return this.recordBalance(edition_id, dealt);
    }

    // Emptiest teams first; with too few players, complete some teams instead of none.
    const targets: { id: number; open: number }[] = [];
    let available = pool.length;
    for (const [id, size] of [...sizes].sort(([, a], [, b]) => a.starters - b.starters)) {
      const open = Math.min(teamSize - size.starters, cap - size.total, available);
      if (open <= 0) continue;
      targets.push({ id, open });
      size.total += open;
      available -= open;
    }
    for (; available >= teamSize; available -= teamSize) {
      const name = nextAutoTeamName(allTeamNames, teamsCreated);
      teamsCreated += 1;
      const team = await this.teams.createTeam({ edition_id, name, source: 'auto', status: 'active' });
      targets.push({ id: team.id, open: teamSize });
      sizes.set(team.id, { starters: teamSize, total: teamSize });
    }
    await deal(targets, false);
    await deal([...sizes].map(([id, size]) => ({ id, open: cap - size.total })), true);

    return this.recordBalance(edition_id, { teamsCreated, playersAssigned, remaining: pool.length });
  }

  /**
   * One snake per tier, best value first: existing teams get what they lack, then as many
   * complete teams as the scarcest tier allows. Players left over stay free.
   */
  private async dealByTier(input: {
    edition_id: number;
    cap: number;
    rules: RosterRules;
    pool: Array<typeof players.$inferSelect>;
    members: Array<typeof players.$inferSelect>;
    teamIds: number[];
    newTeamName: (created: number) => string;
  }) {
    const { rules, cap } = input;
    const free = new Map(rules.tiers.map((tier) => [
      tier.name,
      input.pool.filter((player) => player.tier === tier.name).sort(bestFirst(rules)),
    ]));
    const targets = input.teamIds.map((id) => {
      const roster = input.members.filter((member) => member.team_id === id);
      return { id, room: cap - roster.length, tiers: teamComposition(rules, roster.map((member) => member.tier)) };
    });
    // Without a maximum, a tier gives each team its minimum.
    const share = (tier: { min: number; max: number | null }) => tier.max ?? tier.min;
    const spare = rules.tiers.map((tier) => ({
      name: tier.name,
      perTeam: share(tier.perTeam),
      free: Math.max(0, free.get(tier.name)!.length - targets.reduce((sum, target) => {
        const slot = target.tiers.find((entry) => entry.name === tier.name)!;
        return sum + Math.max(0, share(slot) - slot.count);
      }, 0)),
    }));
    const teamsCreated = completeTeams(spare);
    for (let created = 0; created < teamsCreated; created += 1) {
      const team = await this.teams.createTeam({
        edition_id: input.edition_id, name: input.newTeamName(created), source: 'auto', status: 'active',
      });
      targets.push({ id: team.id, room: cap, tiers: teamComposition(rules, []) });
    }
    let playersAssigned = 0;
    for (const [turn, tier] of rules.tiers.entries()) {
      const list = free.get(tier.name)!;
      // Alternating the first team keeps one from getting the best player of every tier.
      const order = turn % 2 === 0 ? targets : [...targets].reverse();
      const open = order.map((target) => {
        const slot = target.tiers.find((entry) => entry.name === tier.name)!;
        return Math.min(target.room, Math.max(0, share(slot) - slot.count));
      });
      for (const index of snakeOrder(open, list.length)) {
        await this.teams.assignToTeam(list.shift()!.id, order[index]!.id, false);
        order[index]!.room -= 1;
        playersAssigned += 1;
      }
    }
    return { teamsCreated, playersAssigned, remaining: input.pool.length - playersAssigned };
  }

  private async recordBalance(
    edition_id: number,
    { teamsCreated, playersAssigned, remaining }: { teamsCreated: number; playersAssigned: number; remaining: number },
  ) {
    const result = {
      teams_created: teamsCreated,
      players_assigned: playersAssigned,
      remaining,
      teamsCreated,
      playersAssigned,
      edition_id,
    };
    await this.audit({
      action: 'team.balance_free_agents',
      entityType: 'edition',
      entityId: String(edition_id),
      after: result,
      metadata: { edition_id },
    });
    return result;
  }
}
