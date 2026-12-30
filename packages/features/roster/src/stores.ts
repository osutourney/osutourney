/**
 * What roster needs from its own tables. The rules depend on this; `infrastructure/` answers it.
 * A `transaction` or `lock` method runs the callback with the writes of one transaction.
 */
import type { jobRuns } from '@osutourney/database/jobs';
import type {
  players,
  screenings,
  staffMembers,
  teamDraftPicks,
  teamDrafts,
  teamInvites,
  teams,
} from '@osutourney/database/roster';
import type { ScreeningAppealMessage } from '@osutourney/contracts/screening-appeal';

export type PlayerRow = typeof players.$inferSelect;
export type NewPlayer = typeof players.$inferInsert;
export type TeamRow = typeof teams.$inferSelect;
export type NewTeam = typeof teams.$inferInsert;
export type StaffRow = typeof staffMembers.$inferSelect;
export type NewStaff = typeof staffMembers.$inferInsert;
export type InviteRow = typeof teamInvites.$inferSelect;
export type NewInvite = typeof teamInvites.$inferInsert;
export type ScreeningRow = typeof screenings.$inferSelect;
export type NewScreening = typeof screenings.$inferInsert;
export type JobRunRow = typeof jobRuns.$inferSelect;
export type DraftRow = typeof teamDrafts.$inferSelect;
export type NewDraft = typeof teamDrafts.$inferInsert;
export type NewDraftPick = typeof teamDraftPicks.$inferInsert;

export type TeamTx = {
  /** Locks the team row until the transaction ends. */
  lockTeam(teamId: number): Promise<{ edition_id: number | null } | undefined>;
  /** Tiers of the members of a team, leaving one player out. */
  otherTiers(teamId: number, playerId: number): Promise<Array<string | null>>;
  lockPlayer(playerId: number): Promise<{ team_id: number | null } | undefined>;
  updatePlayer(id: number, patch: Partial<NewPlayer>): Promise<PlayerRow | undefined>;
};

export type TeamStore = {
  team(id: number): Promise<TeamRow | undefined>;
  teamsOfEdition(editionId: number): Promise<Array<Omit<TeamRow, 'shortName'>>>;
  insertTeam(values: NewTeam): Promise<TeamRow | undefined>;
  updateTeam(id: number, values: Partial<NewTeam>): Promise<TeamRow | undefined>;
  deleteTeam(id: number): Promise<void>;
  teamSize(teamId: number): Promise<number>;
  player(id: number): Promise<PlayerRow | undefined>;
  playerOf(editionId: number, userId: number): Promise<PlayerRow | undefined>;
  /** In the order they registered. */
  playerEntries(editionId: number, withoutTeam: boolean): Promise<PlayerRow[]>;
  /** By id. */
  playersOfEdition(editionId: number): Promise<PlayerRow[]>;
  playersInTeam(teamId: number): Promise<PlayerRow[]>;
  playersInTeams(teamIds: number[]): Promise<PlayerRow[]>;
  /** Accepted players without a team, best rank first. */
  freeAccepted(editionId: number): Promise<PlayerRow[]>;
  /** `undefined` when the user is already registered in the edition. */
  insertPlayer(values: NewPlayer): Promise<PlayerRow | undefined>;
  updatePlayer(id: number, patch: Partial<NewPlayer>): Promise<PlayerRow | undefined>;
  /** All or none. */
  updatePlayers(changes: Array<{ id: number; patch: Partial<NewPlayer> }>): Promise<void>;
  transaction<T>(work: (tx: TeamTx) => Promise<T>): Promise<T>;
  /** Runs `work` holding the edition's balancing lock; `locked: false` when someone else has it. */
  withBalanceLock<T>(editionId: number, work: () => Promise<T>): Promise<{ locked: false } | { locked: true; value: T }>;
};

export type StaffTx = {
  activeMembers(editionId: number): Promise<Array<{ id: number; roles: unknown }>>;
  update(id: number, patch: Partial<NewStaff>): Promise<StaffRow | undefined>;
};

export type StaffStore = {
  member(id: number): Promise<StaffRow | undefined>;
  memberOf(editionId: number, userId: number): Promise<StaffRow | undefined>;
  activeMemberOf(editionId: number, userId: number): Promise<StaffRow | undefined>;
  /** In the order they joined. */
  members(editionId: number): Promise<StaffRow[]>;
  insert(values: NewStaff): Promise<StaffRow | undefined>;
  update(id: number, patch: Partial<NewStaff>): Promise<StaffRow | undefined>;
  remove(id: number): Promise<void>;
  /** Runs `work` while nobody else changes the hosts of the edition. */
  withHostLock<T>(editionId: number, work: (tx: StaffTx) => Promise<T>): Promise<T>;
};

export type PendingInvite = {
  id: number; user_id: number; invited_by: InviteRow['invited_by']; team_id: number;
  teamName: string; teamLogoUrl: string | null; captain_id: number | null;
};

export type InviteStore = {
  invite(id: number): Promise<InviteRow | undefined>;
  between(teamId: number, userId: number): Promise<InviteRow | undefined>;
  insert(values: NewInvite): Promise<InviteRow | undefined>;
  update(id: number, values: Partial<NewInvite>): Promise<InviteRow | undefined>;
  /** Invites still open that the user received or that reach a team they lead. */
  pendingFor(editionId: number, userId: number): Promise<PendingInvite[]>;
  ofTeam(teamId: number): Promise<InviteRow[]>;
};

export type ScreeningTx = {
  /** Sends an accepted or rejected player back to registered. */
  releasePlayer(playerId: number): Promise<void>;
  update(id: number, values: Partial<NewScreening>): Promise<ScreeningRow | undefined>;
  addPending(editionId: number, playerId: number): Promise<void>;
  /** `false` when the player is no longer just registered. */
  acceptRegistered(playerId: number): Promise<boolean>;
  /** `false` when someone already decided the screening. */
  approvePending(editionId: number, playerId: number, result: Record<string, unknown>): Promise<boolean>;
};

/** Writes to an appeal; `undefined` when `onlyPending` and it was decided meanwhile. */
export type AppealChange = {
  patch: Partial<NewScreening>;
  onlyPending?: boolean;
  /** Marks the appeal as pending unless it already has a status. */
  openAppeal?: boolean;
  /** Appended to the conversation without overwriting a simultaneous message. */
  message?: ScreeningAppealMessage;
};

export type ScreeningStore = {
  screening(id: number): Promise<ScreeningRow | undefined>;
  ofPlayer(editionId: number, playerId: number): Promise<ScreeningRow | undefined>;
  ownedBy(editionId: number, userId: number): Promise<ScreeningRow | undefined>;
  list(editionId: number): Promise<ScreeningRow[]>;
  appeals(editionId: number): Promise<ScreeningRow[]>;
  insert(values: NewScreening): Promise<ScreeningRow | undefined>;
  update(id: number, values: Partial<NewScreening>): Promise<ScreeningRow | undefined>;
  changeAppeal(id: number, change: AppealChange): Promise<ScreeningRow | undefined>;
  transaction<T>(work: (tx: ScreeningTx) => Promise<T>): Promise<T>;
};

export type JobStore = {
  create(values: typeof jobRuns.$inferInsert): Promise<JobRunRow | undefined>;
  update(id: number, values: Partial<typeof jobRuns.$inferInsert>): Promise<JobRunRow | undefined>;
  find(id: number): Promise<JobRunRow | undefined>;
};

export type DraftPick = { number: number; seat: number; player_id: number | null; auto: boolean };
export type DraftCandidate = Pick<
  PlayerRow, 'id' | 'user_id' | 'country' | 'rank' | 'bws' | 'rating' | 'tier' | 'team_id' | 'status'
>;

export type DraftReader = {
  /** `true` when the reads come from the primary. */
  fresh: boolean;
  draft(editionId: number, id: number, lock?: boolean): Promise<DraftRow | undefined>;
  picks(draftId: number): Promise<DraftPick[]>;
  /** Players the draft can offer, plus the ones already in it. */
  candidates(draft: Pick<DraftRow, 'edition_id' | 'division_id'>, involved: number[]): Promise<DraftCandidate[]>;
};

export type DraftTx = DraftReader & {
  save(id: number, patch: Partial<DraftRow>): Promise<DraftRow | undefined>;
  addPick(pick: NewDraftPick): Promise<void>;
  removePicks(draftId: number, numbers: number[]): Promise<void>;
  insertTeam(values: NewTeam): Promise<TeamRow | undefined>;
  /** Puts in the team the players that still have none, and returns their ids. */
  joinFreePlayers(playerIds: number[], values: Partial<NewPlayer>): Promise<number[]>;
};

export type DraftStore = {
  replica: DraftReader;
  primary: DraftReader;
  list(editionId: number, includeSetup: boolean): Promise<Array<Pick<DraftRow, 'id' | 'name' | 'status' | 'division_id'>>>;
  insert(values: NewDraft): Promise<DraftRow | undefined>;
  /** Only while the draft has not started. */
  updateSetup(editionId: number, id: number, values: Partial<NewDraft>): Promise<DraftRow | undefined>;
  /** Only while it has not finished. */
  removeUnfinished(editionId: number, id: number): Promise<DraftRow | undefined>;
  editionOf(id: number): Promise<number | undefined>;
  overdue(now: Date): Promise<number[]>;
  transaction<T>(work: (tx: DraftTx) => Promise<T>): Promise<T>;
  /** Whether a write was refused because it repeats something unique, like a second open draft. */
  isDuplicate(error: unknown): boolean;
};

/** Where the rows that name a roster resource belong. */
export type LookupStore = {
  editionOf(kind: 'player' | 'team' | 'staffMember' | 'screening' | 'invite', id: number): Promise<number | null>;
  playerScope(id: number): Promise<{ country: string | null; divisionId: number | null } | undefined>;
  teamDivision(id: number): Promise<number | null>;
  /** Editions where the user is active staff. */
  staffEditionsOf(userId: number): Promise<number[]>;
};

export type RosterStore = {
  teams: TeamStore;
  staff: StaffStore;
  invites: InviteStore;
  screenings: ScreeningStore;
  jobs: JobStore;
  drafts: DraftStore;
  lookup: LookupStore;
};
