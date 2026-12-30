/**
 * What operations needs from the database: its own tables, and the other modules' rows it
 * reports on (it never writes those). `infrastructure/` answers it.
 */
import type { billingActions } from '@osutourney/database/billing';
import type { editions } from '@osutourney/database/edition';
import type { users } from '@osutourney/database/identity';
import type {
  platformMembers,
  platformRequests,
  supportTicketMessages,
  supportTickets,
} from '@osutourney/database/operations';
import type { tournaments } from '@osutourney/database/tournament';

export type MemberRow = typeof platformMembers.$inferSelect;
export type NewMember = typeof platformMembers.$inferInsert;
export type RequestRow = typeof platformRequests.$inferSelect;
export type NewRequest = typeof platformRequests.$inferInsert;
export type TicketRow = typeof supportTickets.$inferSelect;
export type NewTicket = typeof supportTickets.$inferInsert;
export type TicketMessageRow = typeof supportTicketMessages.$inferSelect;
export type NewTicketMessage = typeof supportTicketMessages.$inferInsert;
export type ActionRow = typeof billingActions.$inferSelect;
export type LicenseDirectoryRow = {
  tournament_id: number; name: string; short_name: string;
  credits: number; licensedEditions: number; freeEditions: number;
};
export type TournamentRow = typeof tournaments.$inferSelect;
export type EditionRow = typeof editions.$inferSelect;
export type UserRow = typeof users.$inferSelect;

export type MemberStore = {
  /** With the name and Discord id of each. */
  members(): Promise<Array<{ member: MemberRow; username: string | null; discordId: string | null }>>;
  member(id: number): Promise<MemberRow | undefined>;
  activeMemberOf(userId: number): Promise<MemberRow | undefined>;
  /** Whether there is an active owner besides `id`. */
  hasOtherOwner(id: number): Promise<boolean>;
  /** `'taken'` when the user is already a member. */
  insertMember(values: NewMember): Promise<MemberRow | 'taken' | undefined>;
  updateMember(id: number, patch: Partial<NewMember>): Promise<MemberRow | undefined>;
  deleteMember(id: number): Promise<MemberRow | undefined>;
};

export type RequestStore = {
  /** Newest first. */
  requests(): Promise<RequestRow[]>;
  request(id: number): Promise<RequestRow | undefined>;
  insertRequest(values: NewRequest): Promise<RequestRow | undefined>;
  updateRequest(id: number, patch: Partial<NewRequest>): Promise<RequestRow | undefined>;
  deleteRequest(id: number): Promise<RequestRow[]>;
  /** `undefined` when the request is not pending. */
  decidePending(id: number, patch: Partial<NewRequest>): Promise<RequestRow | undefined>;
};

export type UserFilter = { q?: string; osu?: string };
/** `q` matches names and the guild; `id` the exact id. */
export type TournamentFilter = { q?: string; id?: string };
export type Window = { limit: number; offset: number };

/** Reads over the whole platform. Lists are newest first. */
export type ReportStore = {
  totals(): Promise<{
    tournaments: number; editions: number; pendingRequests: number; activeMembers: number; users: number;
    licensedEditions: number; billingActions: number;
  }>;
  users(): Promise<UserRow[]>;
  countUsers(filter: UserFilter): Promise<number>;
  usersPage(filter: UserFilter, window: Window): Promise<UserRow[]>;
  payments(): Promise<Array<{ action: ActionRow; tournament: { id: number; name: string } | null }>>;
  /** Tournaments with edition credits or licenses, newest first. */
  tournamentLicenses(q: string): Promise<LicenseDirectoryRow[]>;
  findTournaments(filter: TournamentFilter, window: Window): Promise<TournamentRow[]>;
  allTournaments(filter: TournamentFilter): Promise<TournamentRow[]>;
  countTournaments(filter: TournamentFilter): Promise<number>;
  findEditions(q: string, window: Window): Promise<EditionRow[]>;
  countEditions(q: string): Promise<number>;
  /** Users whose name, Discord id or osu! id contain `q`. */
  findUsers(q: string, window: Window): Promise<UserRow[]>;
  countFoundUsers(q: string): Promise<number>;
};

export type OperationsStore = { members: MemberStore; requests: RequestStore; reports: ReportStore };

export type TicketFilter = { guildId: string; status?: string; q?: string };

export type TicketStore = {
  /** The last changed first. */
  tickets(filter: TicketFilter, window: Window): Promise<TicketRow[]>;
  countTickets(filter: TicketFilter): Promise<number>;
  ticket(guildId: string, id: number): Promise<TicketRow | undefined>;
  /** Oldest first. */
  messages(ticketId: number): Promise<TicketMessageRow[]>;
  insertTicket(values: NewTicket): Promise<TicketRow | undefined>;
  insertMessage(values: NewTicketMessage): Promise<TicketMessageRow | undefined>;
  updateTicket(id: number, patch: Partial<NewTicket>): Promise<TicketRow | undefined>;
};
