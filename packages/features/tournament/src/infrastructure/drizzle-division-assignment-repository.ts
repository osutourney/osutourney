import { eq } from 'drizzle-orm';
import type { Database } from '@osutourney/database';
import { divisions, tournaments } from '@osutourney/database/tournament';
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
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function numericActor(actorId: string | undefined): number | null {
  if (!actorId) return null;
  const parsed = Number(actorId);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

type Values = Record<string, unknown>;
type Row = Record<string, unknown> & { id: number };

/** What assigning divisions asks the modules that own editions, rosters and matches. */
export type AssignmentSources = {
  edition(editionId: number): Promise<{ id: number; status: string; settings: unknown; tournament_id: number } | undefined>;
  /** `unassignedOnly` leaves out who already has a division. */
  players(editionId: number, unassignedOnly: boolean): Promise<Array<Row & {
    rank: number | null; profile: unknown; status: string; country: string | null;
    division_id: number | null; team_id: number | null;
  }>>;
  playersOfTeams(editionId: number, teamIds: number[]): ReturnType<AssignmentSources['players']>;
  teams(editionId: number, unassignedOnly: boolean): Promise<Array<Row & {
    name: string; settings: unknown; averageRank: number | null; countries: unknown;
    status: string; division_id: number | null;
  }>>;
  screenings(editionId: number): Promise<Array<{ player_id: number; status: string }>>;
  isDivisionTeam(editionId: number, divisionId: number, teamId: number): Promise<boolean>;
  countAssigned(divisionId: number, type: DivisionPoolEntryType): Promise<number>;
  countPendingAppeals(editionId: number): Promise<number>;
  bracketData(divisionId: number): Promise<{
    brackets: Array<{ id: number; name: string; type: string; division_id: number | null; state: unknown }>;
    nodes: BracketNodeRecord[];
    matches: BracketMatchRecord[];
  }>;
  assignPlayer(playerId: number, values: Values): Promise<void>;
  /** The players of a team play in its division. */
  assignTeam(teamId: number, values: Values): Promise<void>;
  setEditionStatus(editionId: number, status: string, extra: Values): Promise<void>;
};

export class DrizzleDivisionAssignmentRepository implements DivisionAssignmentRepository {
  constructor(
    private readonly dbRead: Database,
    private readonly dbWrite: Database,
    private readonly sources: AssignmentSources,
  ) {}

  async getEdition(editionId: number): Promise<DivisionEdition | undefined> {
    const row = await this.sources.edition(editionId);
    if (!row) return undefined;
    const { eligibility } = readEditionSettings(row.settings);
    return {
      id: row.id,
      status: row.status,
      eligibilityDefaults: eligibility ?? {},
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
    const found = await this.sources.players(editionId, unassignedOnly);
    const screeningByPlayer = new Map((await this.sources.screenings(editionId)).map((row) => [row.player_id, row]));
    const rows = found.map((player) => ({ player, screening: screeningByPlayer.get(player.id) }));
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
    const teamRows = await this.sources.teams(editionId, unassignedOnly);
    if (!teamRows.length) return [];
    const playerRows = await this.sources.playersOfTeams(editionId, teamRows.map((team) => team.id));
    const screeningRows = await this.sources.screenings(editionId);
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

  isDivisionTeam(editionId: number, divisionId: number, teamId: number): Promise<boolean> {
    return this.sources.isDivisionTeam(editionId, divisionId, teamId);
  }

  countAssigned(divisionId: number, type?: DivisionPoolEntryType): Promise<number> {
    return this.sources.countAssigned(divisionId, type === 'player' ? 'player' : 'team');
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
    if (params.type === 'player') await this.sources.assignPlayer(params.entryId, values);
    else await this.sources.assignTeam(params.entryId, values);
  }

  async listBracketData(divisionId: number): Promise<{
    brackets: BracketWinnerRecord[];
    nodes: BracketNodeRecord[];
    matches: BracketMatchRecord[];
  }> {
    const data = await this.sources.bracketData(divisionId);
    return {
      ...data,
      brackets: data.brackets.map((bracket) => ({
        id: bracket.id,
        name: bracket.name,
        type: bracket.type,
        division_id: bracket.division_id ?? null,
        state: isObject(bracket.state) ? bracket.state : null,
      })),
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

  countPendingScreeningAppeals(editionId: number): Promise<number> {
    return this.sources.countPendingAppeals(editionId);
  }

  /** A finished edition keeps the look it had, also when it closes with its last division. */
  private async completedBranding(editionId: number) {
    const edition = await this.sources.edition(editionId);
    if (!edition || edition.status === 'completed') return {};
    const [tournament] = await this.dbRead.select().from(tournaments)
      .where(eq(tournaments.id, edition.tournament_id)).limit(1);
    if (!tournament) return {};
    const snapshot = buildEditionBrandingSnapshot(tournament);
    return {
      colors: snapshot.colors,
      settings: withBrandingSnapshot(edition.settings, snapshot),
    };
  }

  async setEditionStatus(editionId: number, status: string): Promise<void> {
    await this.sources.setEditionStatus(
      editionId, status, status === 'completed' ? await this.completedBranding(editionId) : {},
    );
  }
}

/** Callers get the port, never the class. */
export function createDivisionAssignmentRepository(...args: ConstructorParameters<typeof DrizzleDivisionAssignmentRepository>): DivisionAssignmentRepository {
  return new DrizzleDivisionAssignmentRepository(...args);
}
