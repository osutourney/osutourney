import { usersById, type SourceEdition } from './sources.js';
import type { RosterSources } from './sources.js';
import type { AuditRecorder } from '@osutourney/audit';
import { normalizeTeamFormationMode } from '@osutourney/contracts/dashboard';
import { rosterCap } from '@osutourney/contracts/roster-draft';
import { eligibilityRank, readRosterRules } from '@osutourney/contracts/roster-rules';
import {
  TEAM_DRAFT_MIN_CAPTAINS,
  teamDraftSeatsSchema,
  teamDraftSettingsSchema,
  type SaveTeamDraftDto,
  type TeamDraftBlock,
  type TeamDraftCaptainDto,
  TeamDraftPickDto,
  type TeamDraftPlayer,
  type TeamDraftSeats,
  type TeamDraftSettings,
  type TeamDraftStatus,
  type TeamDraftSummary,
  type TeamDraftView,
} from '@osutourney/contracts/team-draft';
import { isUniqueViolation, players, teamDraftPicks, teamDrafts, teams, users, type DbPair } from '@osutourney/database';
import { and, asc, desc, eq, inArray, isNull, lte, ne, or } from 'drizzle-orm';
import { bestFirst, draftSequence, pickBlocks, shuffled, timeoutPick } from './domain/team-draft.js';
import { RosterError } from './roster-service.js';

/** Asks for the end of a turn to be checked at that time. */
export type TurnScheduler = (draft_id: number, endsAt: Date) => Promise<void>;

/** Shortest turn after a pause: enough to come back and choose. */
const MIN_RESUME_MS = 15_000;

type DraftRow = typeof teamDrafts.$inferSelect;
type Tx = Parameters<Parameters<DbPair['dbWrite']['transaction']>[0]>[0];
type Reader = DbPair['dbRead'] | Tx;
type Person = TeamDraftPlayer & { team_id: number | null; free: boolean };
type DraftPick = { number: number; seat: number; player_id: number | null; auto: boolean };

type DraftState = {
  draft: DraftRow;
  settings: TeamDraftSettings;
  seats: TeamDraftSeats;
  edition: Pick<SourceEdition, 'teamSize' | 'teamRoster' | 'teamFormationMode' | 'settings' | 'status'>;
  people: Map<number, Person>;
  picks: DraftPick[];
  sequence: number[];
};

export class TeamDraftService {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly schedule: TurnScheduler,
    private readonly sources: RosterSources,
  ) {}

  async list(edition_id: number, options: { includeSetup?: boolean } = {}): Promise<TeamDraftSummary[]> {
    const rows = await this.db.dbRead.select({
      id: teamDrafts.id, name: teamDrafts.name, status: teamDrafts.status, division_id: teamDrafts.division_id,
    })
      .from(teamDrafts)
      .where(and(eq(teamDrafts.edition_id, edition_id), options.includeSetup ? undefined : ne(teamDrafts.status, 'setup')))
      .orderBy(desc(teamDrafts.id));
    const names = await this.divisionNames(rows.map((row) => row.division_id));
    return rows.map(({ id, name, status, division_id }) => ({
      id, name, status: status as TeamDraftStatus,
      division: division_id == null || !names.has(division_id) ? null : { id: division_id, name: names.get(division_id)! },
    }));
  }

  private async divisionNames(ids: Array<number | null>): Promise<Map<number, string>> {
    const known = [...new Set(ids.flatMap((id) => (id == null ? [] : [id])))];
    if (!known.length) return new Map();
    return new Map((await this.sources.divisions(known)).map((division) => [division.id, division.name]));
  }

  /** The draft as every screen shows it. Without `includeSetup`, one still being prepared is not found. */
  async get(edition_id: number, id: number, options: { includeSetup?: boolean } = {}): Promise<TeamDraftView> {
    const state = await this.load(this.db.dbRead, edition_id, id);
    if (state.draft.status === 'setup' && !options.includeSetup) throw new RosterError('Draft not found', 'NOT_FOUND');
    return this.view(state);
  }

  async create(edition_id: number, input: SaveTeamDraftDto): Promise<TeamDraftView> {
    const values = await this.draftValues(edition_id, input);
    const [created] = await this.db.dbWrite.insert(teamDrafts).values({ edition_id, ...values }).returning();
    if (!created) throw new RosterError('Draft could not be created');
    await this.record('create', created);
    return this.fresh(created);
  }

  async update(edition_id: number, id: number, input: SaveTeamDraftDto): Promise<TeamDraftView> {
    const values = await this.draftValues(edition_id, input);
    const [updated] = await this.db.dbWrite.update(teamDrafts).set({ ...values, updatedAt: new Date() })
      .where(and(eq(teamDrafts.id, id), eq(teamDrafts.edition_id, edition_id), eq(teamDrafts.status, 'setup')))
      .returning();
    if (!updated) throw new RosterError('Only a draft that has not started can be edited', 'INVALID_STATE');
    await this.record('update', updated);
    return this.fresh(updated);
  }

  /** Discards the draft and its picks. A finished one stays: its teams already exist. */
  async remove(edition_id: number, id: number): Promise<{ id: number }> {
    const [removed] = await this.db.dbWrite.delete(teamDrafts)
      .where(and(eq(teamDrafts.id, id), eq(teamDrafts.edition_id, edition_id), ne(teamDrafts.status, 'completed')))
      .returning();
    if (!removed) throw new RosterError('A finished draft cannot be deleted', 'INVALID_STATE');
    await this.record('delete', removed);
    return { id };
  }

  /** Draws the picking order. */
  shuffle(edition_id: number, id: number) {
    return this.change('shuffle', edition_id, id, ['setup'], async (tx, state) => {
      await this.save(tx, state, { seats: shuffled(state.seats) });
    });
  }

  async start(edition_id: number, id: number) {
    try {
      return await this.change('start', edition_id, id, ['setup'], async (tx, state) => {
        this.assertCanStart(state);
        await this.nextTurn(tx, state, { startedAt: new Date() });
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new RosterError('Another draft of this edition is still open', 'DRAFT_OPEN');
    }
  }

  pause(edition_id: number, id: number) {
    return this.change('pause', edition_id, id, ['live'], async (tx, state) => {
      const left = (state.draft.turnEndsAt?.getTime() ?? 0) - Date.now();
      await this.save(tx, state, { status: 'paused', turnEndsAt: null, remainingMs: Math.max(0, left) });
    });
  }

  resume(edition_id: number, id: number) {
    return this.change('resume', edition_id, id, ['paused'], async (tx, state) => {
      const left = Math.max(MIN_RESUME_MS, state.draft.remainingMs ?? 0);
      await this.nextTurn(tx, state, {}, left);
    });
  }

  /** Takes back the last choice and pauses, so staff can sort it out without the clock running. */
  /** A captain disqualified or placed elsewhere mid-draft would block the end of it. */
  replaceCaptain(edition_id: number, id: number, input: TeamDraftCaptainDto) {
    return this.change('captain', edition_id, id, ['live', 'paused', 'review'], async (tx, state) => {
      if (!state.seats[input.seat]) throw new RosterError('Seat not found', 'NOT_FOUND');
      if (this.captain(state, input.seat)?.free) {
        throw new RosterError('That captain can still play', 'INVALID_STATE');
      }
      // The pool only holds players who are free and on no seat or pick of this draft.
      if (!this.pool(state).some((player) => player.id === input.player_id)) {
        throw new RosterError('That player is no longer available', 'PLAYER_TAKEN');
      }
      const seats = state.seats.map((seat, index) => index === input.seat ? { ...seat, player_id: input.player_id } : seat);
      await this.save(tx, state, { seats });
    });
  }

  undo(edition_id: number, id: number) {
    return this.change('undo', edition_id, id, ['live', 'paused', 'review'], async (tx, state) => {
      if (state.picks.length === 0) throw new RosterError('There is nothing to undo', 'INVALID_STATE');
      const last = state.picks.length;
      do state.picks.pop();
      // A turn skipped because nobody could be picked would be skipped again: go further back.
      while (state.picks.length > 0 && this.options(state).length === 0);
      const numbers = Array.from({ length: last - state.picks.length }, (_, index) => state.picks.length + index);
      await tx.delete(teamDraftPicks).where(and(eq(teamDraftPicks.draft_id, id), inArray(teamDraftPicks.number, numbers)));
      await this.save(tx, state, {
        status: 'paused', turnEndsAt: null, remainingMs: state.settings.pickSeconds * 1000,
      });
    });
  }

  /** A captain picks on their turn; staff may pick for whoever is on turn. */
  pick(edition_id: number, id: number, input: TeamDraftPickDto, actor: { user_id: number; staff: boolean }) {
    return this.change('pick', edition_id, id, ['live'], async (tx, state) => {
      const seat = state.sequence[state.picks.length]!;
      const captain = this.captain(state, seat);
      if (!actor.staff && captain?.user_id !== actor.user_id) {
        throw new RosterError('It is not your turn', 'NOT_YOUR_TURN');
      }
      if (!actor.staff && !captain?.free) throw new RosterError('You can no longer be a captain', 'CAPTAIN_TAKEN');
      if (input.number !== state.picks.length) throw new RosterError('That turn is already over', 'TURN_OVER');
      const player = this.pool(state).find((row) => row.id === input.player_id);
      if (!player) throw new RosterError('That player is no longer available', 'PLAYER_TAKEN');
      const block = this.blocks(state).get(player.id);
      if (block) throw new RosterError(BLOCK_MESSAGE[block], block);
      await this.addPick(tx, state, player.id, { auto: false, picked_by: actor.user_id });
      await this.nextTurn(tx, state);
    });
  }

  /** Ends the turn if its time ran out. Safe to call at any moment and more than once. */
  async expireTurn(id: number): Promise<{ expired: boolean }> {
    let expired = false;
    const [draft] = await this.db.dbRead.select({ edition_id: teamDrafts.edition_id })
      .from(teamDrafts).where(eq(teamDrafts.id, id)).limit(1);
    if (!draft) return { expired };
    await this.change('timeout', draft.edition_id, id, null, async (tx, state) => {
      const { status, turnEndsAt } = state.draft;
      if (status !== 'live' || !turnEndsAt || turnEndsAt.getTime() > Date.now()) return false;
      expired = true;
      const player = timeoutPick(state.settings.timeout, this.options(state));
      await this.addPick(tx, state, player?.id ?? null, { auto: true, picked_by: null });
      await this.nextTurn(tx, state);
      return true;
    });
    return { expired };
  }

  /** Turns whose job was lost (Redis restart, worker down). */
  async expireOverdue(): Promise<{ expired: number }> {
    const overdue = await this.db.dbRead.select({ id: teamDrafts.id }).from(teamDrafts)
      .where(and(eq(teamDrafts.status, 'live'), lte(teamDrafts.turnEndsAt, new Date())));
    let expired = 0;
    for (const { id } of overdue) if ((await this.expireTurn(id)).expired) expired += 1;
    return { expired };
  }

  /**
   * Creates the teams, all or none. Seeds go from the lowest average BWS (or rank) up. A picked
   * player who joined another team meanwhile stays there and is listed in `leftOut`.
   */
  async finish(edition_id: number, id: number) {
    const created: Array<typeof teams.$inferSelect> = [];
    const leftOut: string[] = [];
    const placed: number[] = [];
    const view = await this.change('finish', edition_id, id, ['review'], async (tx, state) => {
      const { draft, seats } = state;
      if (['active', 'completed'].includes(state.edition.status)) {
        throw new RosterError('The tournament has already started', 'INVALID_STATE');
      }
      const rules = readRosterRules(state.edition.settings);
      const now = new Date();
      const division = draft.division_id == null ? {} : {
        division_id: draft.division_id, division_assigned_at: now,
        division_assignment_reason: draft.name, division_assignment_source: 'draft',
      };
      const rosters = seats.map((seat, index) => {
        const captain = this.captain(state, index);
        if (!captain?.free) {
          throw new RosterError(`${captain?.username ?? seat.teamName} can no longer be a captain`, 'CAPTAIN_TAKEN');
        }
        const picked = state.picks.flatMap((pick) =>
          pick.seat === index && pick.player_id != null ? state.people.get(pick.player_id) ?? [] : []);
        leftOut.push(...picked.filter((player) => !player.free).map((player) => player.username));
        const members = [captain, ...picked.filter((player) => player.free)];
        const ranks = members.flatMap((player) => eligibilityRank(rules, player) ?? []);
        const average = ranks.length ? Math.round(ranks.reduce((sum, rank) => sum + rank, 0) / ranks.length) : null;
        return { index, captain, members, average, name: seat.teamName || captain.username };
      });
      const bySeed = [...rosters].sort((a, b) => (a.average ?? Infinity) - (b.average ?? Infinity) || a.index - b.index);
      for (const [position, roster] of bySeed.entries()) {
        const [team] = await tx.insert(teams).values({
          edition_id, captain_id: roster.captain.user_id, name: roster.name.slice(0, 96), source: 'draft', status: 'active',
          seed: position + 1, averageRank: roster.average,
          countries: [...new Set(roster.members.flatMap((player) => player.country ?? []))],
          ...division,
        }).returning();
        const ids = roster.members.map((player) => player.id);
        const joined = await tx.update(players).set({ team_id: team!.id, isReserve: false, updatedAt: now, ...division })
          .where(and(inArray(players.id, ids), isNull(players.team_id))).returning({ id: players.id });
        if (joined.length !== ids.length) throw new RosterError('The roster changed while the teams were created', 'TURN_OVER');
        placed.push(...joined.map((player) => player.id));
        created.push(team!);
        seats[roster.index]!.team_id = team!.id;
      }
      await this.save(tx, state, { status: 'completed', seats, completedAt: now, turnEndsAt: null, remainingMs: null });
    });
    for (const team of created) {
      await this.audit({
        action: 'team.create', entityType: 'team', entityId: String(team.id), after: team, metadata: { edition_id, draft_id: id },
      });
    }
    await this.audit({
      action: 'player.assign_draft', entityType: 'team_draft', entityId: String(id),
      after: { player_ids: placed, team_ids: created.map((team) => team.id) }, metadata: { edition_id },
    });
    return { draft: view, team_ids: created.map((team) => team.id), leftOut };
  }

  // ── State ──────────────────────────────────────────────────────────────────────────────

  /** Runs `work` with the draft locked: two captains, or a captain and the clock, never overlap. */
  private async change(
    action: string,
    edition_id: number,
    id: number,
    from: readonly TeamDraftStatus[] | null,
    work: (tx: Tx, state: DraftState) => Promise<unknown>,
  ): Promise<TeamDraftView> {
    const { state, changed } = await this.db.dbWrite.transaction(async (tx) => {
      const state = await this.load(tx, edition_id, id, true);
      if (from && !from.includes(state.draft.status as TeamDraftStatus)) {
        throw new RosterError(`The draft is ${state.draft.status}`, 'INVALID_STATE');
      }
      return { changed: (await work(tx, state)) !== false, state };
    });
    if (changed) {
      const last = state.picks.at(-1);
      await this.record(action, state.draft, action === 'pick' || action === 'timeout' ? last : undefined);
      await this.scheduleTurn(state.draft);
    }
    return this.view(state);
  }

  private async load(db: Reader, edition_id: number, id: number, lock = false): Promise<DraftState> {
    const query = db.select().from(teamDrafts)
      .where(and(eq(teamDrafts.id, id), eq(teamDrafts.edition_id, edition_id))).limit(1);
    const [draft] = await (lock ? query.for('update') : query);
    if (!draft) throw new RosterError('Draft not found', 'NOT_FOUND');
    const edition = await this.sources.edition(edition_id, db !== this.db.dbRead);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    const picks: DraftPick[] = await db.select({
      number: teamDraftPicks.number, seat: teamDraftPicks.seat,
      player_id: teamDraftPicks.player_id, auto: teamDraftPicks.auto,
    }).from(teamDraftPicks).where(eq(teamDraftPicks.draft_id, id)).orderBy(asc(teamDraftPicks.number));
    const settings = teamDraftSettingsSchema.parse(draft.settings);
    const seats = teamDraftSeatsSchema.parse(draft.seats);
    const involved = [...seats.map((seat) => seat.player_id), ...picks.flatMap((pick) => pick.player_id ?? [])];
    return {
      draft, settings, seats, edition, picks,
      people: await this.people(db, draft, involved),
      sequence: draftSequence(settings, seats.length),
    };
  }

  /** Accepted players without a team that this draft can offer, plus the ones already in it. */
  private async people(db: Reader, draft: Pick<DraftRow, 'edition_id' | 'division_id'>, involved: number[]) {
    const free = and(
      eq(players.status, 'accepted'),
      isNull(players.team_id),
      draft.division_id == null
        ? undefined
        : or(isNull(players.division_id), eq(players.division_id, draft.division_id)),
    );
    const entries = await db.select({
      id: players.id, user_id: players.user_id,
      country: players.country, rank: players.rank, bws: players.bws, rating: players.rating, tier: players.tier,
      team_id: players.team_id, status: players.status,
    })
      .from(players)
      .where(and(
        eq(players.edition_id, draft.edition_id),
        involved.length ? or(free, inArray(players.id, involved)) : free,
      ));
    const users = await usersById(this.sources, entries.map((entry) => entry.user_id), db !== this.db.dbRead);
    const rows = entries.flatMap((entry) => {
      const user = users.get(entry.user_id);
      return user ? [{ ...entry, username: user.username, osuId: user.osuId, avatarUrl: user.avatarUrl }] : [];
    });
    return new Map<number, Person>(rows.map(({ status, ...row }) => [
      row.id, { ...row, free: status === 'accepted' && row.team_id == null },
    ]));
  }

  private captain(state: DraftState, seat: number): Person | undefined {
    return state.people.get(state.seats[seat]?.player_id ?? 0);
  }

  /** Players nobody has, the best first. */
  private pool({ seats, picks, people, edition }: DraftState): Person[] {
    const taken = new Set([...seats.map((seat) => seat.player_id), ...picks.map((pick) => pick.player_id)]);
    return [...people.values()].filter((player) => player.free && !taken.has(player.id))
      .sort(bestFirst(readRosterRules(edition.settings)));
  }

  private blocks(state: DraftState, pool = this.pool(state)): Map<number, TeamDraftBlock | null> {
    const number = state.picks.length;
    const seat = state.sequence[number];
    if (seat === undefined) return new Map();
    const members = [
      this.captain(state, seat)?.tier ?? null,
      ...state.picks.filter((pick) => pick.seat === seat && pick.player_id != null)
        .map((pick) => state.people.get(pick.player_id!)?.tier ?? null),
    ];
    const picksAfter = state.sequence.slice(number + 1).filter((other) => other === seat).length;
    return pickBlocks(state.edition, members, picksAfter, pool);
  }

  /** Players the seat on turn can take. */
  private options(state: DraftState): Person[] {
    const pool = this.pool(state);
    const blocks = this.blocks(state, pool);
    return pool.filter((player) => blocks.get(player.id) === null);
  }

  private async addPick(
    tx: Tx, state: DraftState, player_id: number | null, by: { auto: boolean; picked_by: number | null },
  ) {
    const number = state.picks.length;
    const seat = state.sequence[number]!;
    await tx.insert(teamDraftPicks).values({ draft_id: state.draft.id, number, seat, player_id, ...by });
    state.picks.push({ number, seat, player_id, auto: by.auto });
  }

  /** Opens the next turn. Turns without anyone to pick are skipped; with none left, staff review. */
  private async nextTurn(
    tx: Tx, state: DraftState, extra: Partial<DraftRow> = {}, ms = state.settings.pickSeconds * 1000,
  ) {
    while (state.picks.length < state.sequence.length && this.pool(state).length > 0 && this.options(state).length === 0) {
      await this.addPick(tx, state, null, { auto: true, picked_by: null });
    }
    const over = state.picks.length >= state.sequence.length || this.pool(state).length === 0;
    await this.save(tx, state, {
      ...extra,
      status: over ? 'review' : 'live',
      turnEndsAt: over ? null : new Date(Date.now() + ms),
      remainingMs: null,
    });
  }

  private async save(tx: Tx, state: DraftState, patch: Partial<DraftRow>) {
    const [updated] = await tx.update(teamDrafts).set({ ...patch, updatedAt: new Date() })
      .where(eq(teamDrafts.id, state.draft.id)).returning();
    state.draft = updated!;
    state.seats = teamDraftSeatsSchema.parse(updated!.seats);
  }

  private assertCanStart(state: DraftState) {
    const { edition, seats, settings } = state;
    if (['active', 'completed'].includes(edition.status)) {
      throw new RosterError('The tournament has already started', 'INVALID_STATE');
    }
    if (seats.length < TEAM_DRAFT_MIN_CAPTAINS) {
      throw new RosterError(`A draft needs at least ${TEAM_DRAFT_MIN_CAPTAINS} captains`, 'DRAFT_CAPTAINS');
    }
    const lost = seats.findIndex((_, seat) => !this.captain(state, seat)?.free);
    if (lost >= 0) {
      throw new RosterError(`${this.captain(state, lost)?.username ?? `Captain ${lost + 1}`} can no longer be a captain`, 'CAPTAIN_TAKEN');
    }
    if (settings.picksPerTeam + 1 > rosterCap(edition)) {
      throw new RosterError(`A team holds ${rosterCap(edition)} players, captain included`, 'DRAFT_TOO_LONG');
    }
    if (this.pool(state).length === 0) throw new RosterError('There are no free players to pick', 'DRAFT_EMPTY');
  }

  private async draftValues(edition_id: number, { name, division_id, captains, ...settings }: SaveTeamDraftDto) {
    const edition = await this.sources.edition(edition_id);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    if (normalizeTeamFormationMode(edition.teamFormationMode) !== 'staff') {
      throw new RosterError('Players form their own teams in this edition', 'INVALID');
    }
    if (division_id != null) {
      const [division] = await this.sources.divisions([division_id]);
      if (division?.edition_id !== edition_id) throw new RosterError('Division not found', 'NOT_FOUND');
    }
    const people = await this.people(this.db.dbRead, { edition_id, division_id }, []);
    if (captains.some((captain) => !people.has(captain.player_id))) {
      throw new RosterError('Captains must be accepted players without a team', 'CAPTAIN_TAKEN');
    }
    return { name, division_id, settings: teamDraftSettingsSchema.parse(settings), seats: teamDraftSeatsSchema.parse(captains) };
  }

  /** A draft just written: read from the primary, a replica may be behind. */
  private async fresh({ id, edition_id }: DraftRow): Promise<TeamDraftView> {
    return this.view(await this.load(this.db.dbWrite, edition_id, id));
  }

  private async view(state: DraftState): Promise<TeamDraftView> {
    const { draft, settings, seats, picks, sequence } = state;
    const [found] = draft.division_id == null ? [] : await this.sources.divisions([draft.division_id]);
    const division = found ? { id: found.id, name: found.name } : undefined;
    const round = (number: number) => Math.floor(number / Math.max(1, seats.length)) + 1;
    const open = draft.status === 'live' || draft.status === 'paused';
    const pool = this.pool(state);
    const blocks = open ? this.blocks(state, pool) : new Map<number, TeamDraftBlock | null>();
    const now = new Date();
    const left = draft.status === 'paused' ? draft.remainingMs ?? 0 : (draft.turnEndsAt?.getTime() ?? 0) - now.getTime();
    return {
      ...settings,
      id: draft.id,
      edition_id: draft.edition_id,
      name: draft.name,
      status: draft.status as TeamDraftStatus,
      division: division ?? null,
      seats: seats.map((seat, index) => {
        const captain = this.captain(state, index);
        return {
          seat: index,
          teamName: seat.teamName || captain?.username || `#${index + 1}`,
          team_id: seat.team_id,
          captain: captain ? person(captain) : null,
          captainBlocked: !captain?.free,
        };
      }),
      picks: picks.map(({ number, seat, player_id, auto }) => {
        const player = player_id == null ? undefined : state.people.get(player_id);
        return { number, round: round(number), seat, auto, player: player ? person(player) : null };
      }),
      sequence,
      turn: open && sequence[picks.length] !== undefined ? {
        number: picks.length,
        round: round(picks.length),
        seat: sequence[picks.length]!,
        endsAt: draft.turnEndsAt?.toISOString() ?? null,
        remainingSeconds: Math.max(0, Math.ceil(left / 1000)),
      } : null,
      pool: pool.map((player) => ({ ...person(player), block: blocks.get(player.id) ?? null })),
      serverNow: now.toISOString(),
    };
  }

  private async record(action: string, draft: DraftRow, pick?: DraftPick) {
    await this.audit({
      action: `team_draft.${action}`,
      entityType: 'team_draft',
      entityId: String(draft.id),
      after: pick ?? draft,
      metadata: { edition_id: draft.edition_id },
    });
  }

  private async scheduleTurn({ id, status, turnEndsAt }: DraftRow) {
    if (status !== 'live' || !turnEndsAt) return;
    try {
      await this.schedule(id, turnEndsAt);
    } catch (error) {
      // The pick is already saved, and the worker looks for overdue turns on its own.
      console.warn('Draft turn could not be scheduled', error);
    }
  }
}

const BLOCK_MESSAGE: Record<TeamDraftBlock, string> = {
  TEAM_FULL: 'The team is full',
  TIER_FULL: 'The team already has every player of that tier',
  TIER_NEEDED: 'The picks left are for the tiers the team still needs',
};

function person({ team_id: _team, free: _free, ...player }: Person): TeamDraftPlayer {
  return player;
}
