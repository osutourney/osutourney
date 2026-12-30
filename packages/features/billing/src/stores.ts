/**
 * What billing needs from its own tables. The rules depend on this; `infrastructure/` answers it.
 * A `transaction` or `payment` method runs the callback with the writes of one transaction.
 */
import type { billingActions, entitlements } from '@osutourney/database/billing';

export type EntitlementRow = typeof entitlements.$inferSelect;
export type NewEntitlement = typeof entitlements.$inferInsert;
export type ActionRow = typeof billingActions.$inferSelect;
export type NewAction = typeof billingActions.$inferInsert;

/** Columns a donation rewrites when the server already has its row; `undefined` keeps the value. */
export type EntitlementChange = Partial<Pick<
  NewEntitlement,
  | 'plan' | 'status' | 'expiresAt' | 'billingInterval' | 'graceUntil' | 'paymentStatus' | 'cancelsOn'
  | 'user_id' | 'source' | 'updatedAt'
>>;

export type EntitlementWrites = {
  /** Inserts the server's row, or applies `change` to the one it has. */
  saveEntitlement(values: NewEntitlement, change: EntitlementChange): Promise<EntitlementRow | undefined>;
};

export type ExtensionTx = EntitlementWrites & {
  /** One payment of the server at a time, a server without a row yet included. */
  lockGuild(guildId: string): Promise<void>;
  entitlement(guildId: string): Promise<EntitlementRow | undefined>;
  insertAction(values: NewAction): Promise<ActionRow | undefined>;
};

export type Extensions = {
  /** Inside a payment it is a savepoint of the payment's transaction. */
  transaction<T>(work: (tx: ExtensionTx) => Promise<T>): Promise<T>;
};

export type ActionLookup = {
  action(id: number): Promise<ActionRow | undefined>;
};

export type PaymentTx = Extensions & ActionLookup & {
  updateAction(id: number, patch: Partial<NewAction>): Promise<unknown>;
  /** Writes `patch` on an event still `processing`; `false` when someone else closed it. */
  closeClaim(id: number, patch: Partial<NewAction>): Promise<boolean>;
};

export type EntitlementStore = EntitlementWrites & Extensions & {
  entitlement(guildId: string): Promise<EntitlementRow | undefined>;
  entitlements(): Promise<EntitlementRow[]>;
  setPlan(id: number, plan: string): Promise<EntitlementRow | undefined>;
  /**
   * Marks the cancellation in one statement, without rewriting the paid time: access ends when
   * it would have, or now when it had no end.
   */
  markCanceled(guildId: string, userId: number): Promise<EntitlementRow | undefined>;
  /** Only if the status is still `status` and it expired by `now`: `false` otherwise. */
  enterGrace(id: number, status: string, now: Date, patch: Partial<NewEntitlement>): Promise<boolean>;
  /** Only if the status is still `status`: `false` otherwise. */
  changeEntitlement(id: number, status: string, patch: Partial<NewEntitlement>): Promise<boolean>;
};

export type ActionStore = ActionLookup & {
  insertAction(values: NewAction): Promise<ActionRow | undefined>;
  updateAction(id: number, patch: Partial<NewAction>): Promise<ActionRow | undefined>;
  actionsOf(userId: number): Promise<ActionRow[]>;
  actions(): Promise<ActionRow[]>;
  /** Those whose payload names the server, newest first, at most 100. */
  actionsForGuild(guildId: string): Promise<ActionRow[]>;
};

export type WebhookStore = {
  /** `undefined` when the provider's event already has its row. */
  claimEvent(values: NewAction): Promise<ActionRow | undefined>;
  /** Takes over, in one statement, a claim untouched since before `staleBefore`. */
  takeStaleClaim(eventId: string, staleBefore: Date, now: Date): Promise<ActionRow | undefined>;
  eventStatus(eventId: string): Promise<string | undefined>;
  /** Deletes the claim while it is still `processing`. */
  releaseClaim(id: number): Promise<void>;
  payment<T>(work: (tx: PaymentTx) => Promise<T>): Promise<T>;
};

export type BillingStore = {
  entitlements: EntitlementStore;
  actions: ActionStore;
  webhooks: WebhookStore;
};
