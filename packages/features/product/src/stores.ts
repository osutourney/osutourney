/**
 * What product needs from its own tables. The rules depend on this; `infrastructure/` answers it.
 * A `rewrite` or `transaction` method runs the callback with the writes of one transaction.
 */
import type { emitDomainEvent } from '@osutourney/audit';
import type { lobbies, rounds } from '@osutourney/database/competition';
import type { mappools } from '@osutourney/database/mappool';
import type { scheduleRequests, teamSheets, teamWorkspaces, userAvailabilities } from '@osutourney/database/product';
import type { teams } from '@osutourney/database/roster';
import type { Handle } from './sources.js';

/** Rows of other modules' tables that the rules of product are handed. */
export type LobbyRow = typeof lobbies.$inferSelect;
export type RoundRow = typeof rounds.$inferSelect;
export type MappoolRow = typeof mappools.$inferSelect;
export type TeamRow = typeof teams.$inferSelect;
export type SheetRow = typeof teamSheets.$inferSelect;
export type NewSheet = typeof teamSheets.$inferInsert;
export type WorkspaceRow = typeof teamWorkspaces.$inferSelect;
export type NewWorkspace = typeof teamWorkspaces.$inferInsert;
export type AvailabilityRow = typeof userAvailabilities.$inferSelect;
export type NewAvailability = typeof userAvailabilities.$inferInsert;
export type ScheduleRequestRow = typeof scheduleRequests.$inferSelect;
export type NewScheduleRequest = typeof scheduleRequests.$inferInsert;
export type DomainEventInput = Parameters<typeof emitDomainEvent>[1];

/** The row as it was and as it was left, both read under the same lock. */
export type Rewrite<Row> = { before: Row; updated: Row | undefined };

export type TeamSheetStore = {
  sheet(id: number): Promise<SheetRow | undefined>;
  named(teamId: number, name: string): Promise<SheetRow | undefined>;
  teamOf(id: number): Promise<{ team_id: number } | undefined>;
  ofTeam(teamId: number): Promise<SheetRow[]>;
  ofTeams(teamIds: number[]): Promise<SheetRow[]>;
  insert(values: NewSheet): Promise<SheetRow | undefined>;
  /** Locks the sheet, then writes what `change` makes of it. `undefined` when there is none. */
  rewrite(id: number, change: (before: SheetRow) => Partial<NewSheet>): Promise<Rewrite<SheetRow> | undefined>;
};

export type TeamWorkspaceStore = {
  workspace(id: number): Promise<WorkspaceRow | undefined>;
  ofTeam(teamId: number): Promise<WorkspaceRow | undefined>;
  settingsOfTeam(teamId: number): Promise<{ settings: unknown } | undefined>;
  teamOf(id: number): Promise<{ team_id: number } | undefined>;
  byJoinToken(token: string): Promise<WorkspaceRow | undefined>;
  /** Oldest change first. */
  all(): Promise<WorkspaceRow[]>;
  insert(values: NewWorkspace): Promise<WorkspaceRow | undefined>;
  /** Locks the workspace, then writes what `change` makes of it. `undefined` when there is none. */
  rewrite(
    id: number, change: (before: WorkspaceRow) => Partial<NewWorkspace>,
  ): Promise<Rewrite<WorkspaceRow> | undefined>;
};

export type AvailabilityStore = {
  availability(id: number): Promise<AvailabilityRow | undefined>;
  /** Of one edition, or the global ones with `null`; by start. */
  of(userId: number, editionId: number | null): Promise<AvailabilityRow[]>;
  /** Of every edition and the global ones; by start. */
  allOf(userId: number): Promise<AvailabilityRow[]>;
  insert(values: NewAvailability): Promise<AvailabilityRow | undefined>;
  update(id: number, values: Partial<NewAvailability>): Promise<AvailabilityRow | undefined>;
};

/** A transaction that moves teams between qualifier lobbies. */
export type LobbyTx = {
  handle: Handle;
  /** One change of lobby at a time per team, until the transaction ends. */
  lockTeamLobbies(teamId: number): Promise<unknown>;
};

export type ScheduleTx = LobbyTx & {
  /** Locks the request until the transaction ends. */
  lockStatus(id: number): Promise<{ status: string } | undefined>;
  save(id: number, values: Partial<NewScheduleRequest>): Promise<ScheduleRequestRow | undefined>;
};

export type ScheduleStore = {
  request(id: number): Promise<ScheduleRequestRow | undefined>;
  /** In the order they were made. */
  ofEdition(editionId: number): Promise<ScheduleRequestRow[]>;
  insert(values: NewScheduleRequest): Promise<ScheduleRequestRow | undefined>;
  /** `undefined` when the request is no longer in `status`. */
  updateInStatus(
    id: number, status: string, values: Partial<NewScheduleRequest>,
  ): Promise<ScheduleRequestRow | undefined>;
  transaction<T>(work: (tx: ScheduleTx) => Promise<T>): Promise<T>;
};

export type ProductStore = {
  /** For reads other modules answer: may lag behind `primary`. */
  replica: Handle;
  primary: Handle;
  sheets: TeamSheetStore;
  workspaces: TeamWorkspaceStore;
  availability: AvailabilityStore;
  schedule: ScheduleStore;
  /** One transaction: `handle` for the writes other modules answer, `store` for product's own. */
  transaction<T>(work: (handle: Handle, store: ProductStore) => Promise<T>): Promise<T>;
  emit(event: DomainEventInput): Promise<void>;
};
