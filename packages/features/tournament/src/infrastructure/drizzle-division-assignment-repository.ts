import { updatePlayer, updatePlayersOfTeam, updateTeam } from '@osutourney/roster';
import { transitionEditionStatus } from '@osutourney/edition';
import { and, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  bracketNodes,
  brackets,
  divisions,
  editions,
  matches,
  players,
  screenings,
  teams,
  tournaments,
  type Database,
} from '@osutourney/database';
import { buildEditionBrandingSnapshot, withBrandingSnapshot } from '@osutourney/contracts/branding';
import type {
  DivisionAssignmentPlan,
  DivisionPoolEntry,
  DivisionPoolEntryType,
} from '@osutourney/contracts/divisions';
import type {
  DivisionAssignmentRepository,
  DivisionEdition,
} from '../application/division-assignment.js';
import { normalizeDivisionStatus } from '../domain/division-assignment.js';
import type {
  BracketMatchRecord,
  BracketNodeRecord,
  BracketWinnerRecord,
  DivisionRecord,
} from '../domain/division-assignment.js';

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function numericActor(actorId: string | undefined): number | null {
  if (!actorId) return null;
  const parsed = Number(actorId);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export class DrizzleDivisionAssignmentRepository implements DivisionAssignmentRepository {
  constructor(private readonly dbRead: Database, private readonly dbWrite: Database) {}

  async getEdition(editionId: number): Promise<DivisionEdition | undefined> {
    const [row] = await this.dbRead.select({
      id: editions.id,
      status: editions.status,
      settings: editions.settings,
    }).from(editions).where(eq(editions.id, editionId)).limit(1);
    if (!row) return undefined;
    const settings = isObject(row.settings) ? row.settings : {};
    return {
      id: row.id,
      status: row.status,
      eligibilityDefaults: isObject(settings.eligibility) ? settings.eligibility : {},
    };
  }

  async listDivisions(editionId: number): Promise<DivisionRecord[]> {
    return this.dbRead.select().from(divisions)
      .where(eq(divisions.edition_id, editionId))
      .orderBy(divisions.id) as Promise<DivisionRecord[]>;
  }

  async listPool(
    editionId: number,
    type?: DivisionPoolEntryType,
    unassignedOnly = true,
  ): Promise<DivisionPoolEntry[]> {
    if (type === 'team') return this.listTeamPool(editionId, unassignedOnly);
    if (type === 'player') return this.listPlayerPool(editionId, unassignedOnly);
    return [...await this.listPlayerPool(editionId, unassignedOnly), ...await this.listTeamPool(editionId, unassignedOnly)];
  }

  private async listPlayerPool(editionId: number, unassignedOnly: boolean): Promise<DivisionPoolEntry[]> {
    const rows = await this.dbRead.select({ player: players, screening: screenings })
      .from(players)
      .leftJoin(screenings, and(
        eq(screenings.player_id, players.id),
        eq(screenings.edition_id, players.edition_id),
      ))
      .where(unassignedOnly
        ? and(eq(players.edition_id, editionId), isNull(players.division_id))
        : eq(players.edition_id, editionId));
    return rows.map(({ player, screening }) => {
      const profile = isObject(player.profile) ? player.profile : {};
      const performanceValue = profile.performance ?? profile.performancePoints ?? player.rank;
      const performance = typeof performanceValue === 'number' ? performanceValue : null;
      const screened = screening != null && screening.status !== 'pending';
      const accepted = screening?.status === 'approved' || player.status === 'accepted';
      return {
        type: 'player' as const,
        id: player.id,
        name: String(profile.username ?? profile.name ?? `Player ${player.id}`),
        rank: player.rank ?? null,
        performance,
        country: player.country ?? null,
        status: player.status ?? null,
        division_id: player.division_id ?? null,
        screened,
        accepted,
        teamId: player.team_id ?? null,
        profile,
      };
    });
  }

  private async listTeamPool(editionId: number, unassignedOnly: boolean): Promise<DivisionPoolEntry[]> {
    const teamRows = await this.dbRead.select().from(teams)
      .where(unassignedOnly
        ? and(eq(teams.edition_id, editionId), isNull(teams.division_id))
        : eq(teams.edition_id, editionId));
    if (!teamRows.length) return [];
    const teamIds = teamRows.map((team) => team.id);
    const playerRows = await this.dbRead.select().from(players)
      .where(and(eq(players.edition_id, editionId), inArray(players.team_id, teamIds)));
    const screeningRows = await this.dbRead.select().from(screenings)
      .where(eq(screenings.edition_id, editionId));
    const screeningByPlayer = new Map(screeningRows.map((row) => [row.player_id, row]));
    const membersByTeam = new Map<number, typeof playerRows>();
    for (const player of playerRows) {
      if (player.team_id == null) continue;
      const members = membersByTeam.get(player.team_id) ?? [];
      members.push(player);
      membersByTeam.set(player.team_id, members);
    }
    return teamRows.map((team) => {
      // A rejected member does not play, so the rest of the team decides.
      const members = (membersByTeam.get(team.id) ?? []).filter((player) =>
        screeningByPlayer.get(player.id)?.status !== 'rejected' && player.status !== 'rejected');
      const screened = members.some((player) => {
        const screening = screeningByPlayer.get(player.id);
        return screening != null && screening.status !== 'pending';
      });
      const accepted = members.length > 0 && members.every((player) => {
        const screening = screeningByPlayer.get(player.id);
        return screening?.status === 'approved' || player.status === 'accepted';
      });
      const settings = isObject(team.settings) ? team.settings : {};
      const performanceValue = settings.performance ?? team.averageRank;
      return {
        type: 'team' as const,
        id: team.id,
        name: team.name,
        rank: team.averageRank ?? null,
        performance: typeof performanceValue === 'number' ? performanceValue : null,
        country: Array.isArray(team.countries) && typeof team.countries[0] === 'string'
          ? team.countries[0]
          : null,
        status: team.status ?? null,
        division_id: team.division_id ?? null,
        screened,
        accepted,
        teamId: team.id,
        profile: settings,
      };
    });
  }

  async isDivisionTeam(editionId: number, divisionId: number, teamId: number): Promise<boolean> {
    const [row] = await this.dbRead.select({ id: teams.id }).from(teams).where(and(
      eq(teams.id, teamId), eq(teams.edition_id, editionId), eq(teams.division_id, divisionId),
    )).limit(1);
    return row != null;
  }

  async countAssigned(divisionId: number, type?: DivisionPoolEntryType): Promise<number> {
    const table = type === 'player' ? players : teams;
    const [row] = await this.dbRead.select({ count: sql<number>`count(*)::int` })
      .from(table).where(eq(table.division_id, divisionId));
    return Number(row?.count ?? 0);
  }

  async allDivisionsCompleted(editionId: number): Promise<boolean> {
    const rows = await this.dbRead.select({ status: divisions.status })
      .from(divisions)
      .where(eq(divisions.edition_id, editionId));
    return rows.length > 0
      && rows.every((row) => normalizeDivisionStatus(row.status) === 'completed');
  }

  async assign(params: {
    type: DivisionPoolEntryType;
    entryId: number;
    plan: DivisionAssignmentPlan;
    actorId?: string;
  }): Promise<void> {
    const values = {
      division_id: params.plan.division_id,
      division_assigned_by: numericActor(params.actorId),
      division_assigned_at: new Date(),
      division_assignment_reason: params.plan.reasons.filter(Boolean).join('; ') || null,
      division_assignment_source: params.plan.mode,
      updatedAt: new Date(),
    };
    if (params.type === 'player') {
      await updatePlayer(this.dbWrite, params.entryId, values);
      return;
    }
    // The players of a team play in its division.
    await this.dbWrite.transaction(async (tx) => {
      await updateTeam(tx, params.entryId, values);
      await updatePlayersOfTeam(tx, params.entryId, values);
    });
  }

  async listBracketData(divisionId: number): Promise<{
    brackets: BracketWinnerRecord[];
    nodes: BracketNodeRecord[];
    matches: BracketMatchRecord[];
  }> {
    const bracketRows = await this.dbRead.select().from(brackets)
      .where(eq(brackets.division_id, divisionId));
    const bracketIds = bracketRows.map((bracket) => bracket.id);
    const nodeRows = bracketIds.length
      ? await this.dbRead.select().from(bracketNodes).where(inArray(bracketNodes.bracket_id, bracketIds))
      : [];
    const nodes = nodeRows as BracketNodeRecord[];
    const nodeIds = nodes.map((node) => node.id);
    const matchRows = nodeIds.length
      ? await this.dbRead.select().from(matches).where(inArray(matches.bracket_node_id, nodeIds))
      : [];
    return {
      brackets: bracketRows.map((bracket) => ({
        id: bracket.id,
        name: bracket.name,
        type: bracket.type,
        division_id: bracket.division_id ?? null,
        state: isObject(bracket.state) ? bracket.state : null,
      })),
      nodes,
      matches: matchRows as BracketMatchRecord[],
    };
  }

  async setDivisionStatus(
    divisionId: number,
    status: 'running' | 'completed',
    at: Date,
  ): Promise<void> {
    await this.dbWrite.update(divisions).set({
      status,
      ...(status === 'running' ? { startedAt: at } : { completedAt: at }),
      updatedAt: at,
    }).where(eq(divisions.id, divisionId));
  }

  async setWinnerPrefill(
    divisionId: number,
    winnerTeamId: number,
    source: 'bracket' | 'manual',
  ): Promise<void> {
    await this.dbWrite.update(divisions).set({
      winnerTeamId,
      winnerSource: source,
      winnerConfirmedAt: null,
      winnerConfirmedBy: null,
      updatedAt: new Date(),
    }).where(eq(divisions.id, divisionId));
  }

  async confirmWinner(
    divisionId: number,
    winnerTeamId: number,
    actorId: string | undefined,
    at: Date,
  ): Promise<void> {
    await this.dbWrite.update(divisions).set({
      winnerTeamId,
      winnerConfirmedAt: at,
      winnerConfirmedBy: numericActor(actorId),
      updatedAt: at,
    }).where(eq(divisions.id, divisionId));
  }

  async countPendingScreeningAppeals(editionId: number): Promise<number> {
    const [row] = await this.dbWrite.select({ total: count() }).from(screenings)
      .where(and(eq(screenings.edition_id, editionId), eq(screenings.appealStatus, 'pending')));
    return row?.total ?? 0;
  }

  /** A finished edition keeps the look it had, also when it closes with its last division. */
  private async completedBranding(editionId: number) {
    const [row] = await this.dbRead.select({ status: editions.status, settings: editions.settings, tournament: tournaments })
      .from(editions).innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
      .where(eq(editions.id, editionId)).limit(1);
    if (!row || row.status === 'completed') return {};
    const snapshot = buildEditionBrandingSnapshot(row.tournament);
    return {
      colors: snapshot.colors,
      settings: withBrandingSnapshot(isObject(row.settings) ? row.settings : {}, snapshot),
    };
  }

  async setEditionStatus(editionId: number, status: string): Promise<void> {
    await transitionEditionStatus(
      this.dbWrite, editionId, status, status === 'completed' ? await this.completedBranding(editionId) : {},
    );
  }
}

/** Callers get the port, never the class. */
export function createDivisionAssignmentRepository(...args: ConstructorParameters<typeof DrizzleDivisionAssignmentRepository>): DivisionAssignmentRepository {
  return new DrizzleDivisionAssignmentRepository(...args);
}
