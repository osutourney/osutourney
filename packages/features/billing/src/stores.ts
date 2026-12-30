/**
 * What billing needs from its own tables. The rules depend on this; `infrastructure/` answers it.
 * A `locked` or `payment` method runs the callback with the writes of one transaction.
 */
import type {
  billingActions, editionLicenses, licenseCredits, licensePerks, licenseSupporters,
} from '@osutourney/database/billing';

export type ActionRow = typeof billingActions.$inferSelect;
export type NewAction = typeof billingActions.$inferInsert;
export type EditionLicenseRow = typeof editionLicenses.$inferSelect;
export type NewEditionLicense = typeof editionLicenses.$inferInsert;
export type NewLicenseCredit = typeof licenseCredits.$inferInsert;

export type LicenseReads = {
  license(editionId: number): Promise<EditionLicenseRow | undefined>;
  /** Free slots of the tournament taken in `year`. */
  freeUsed(tournamentId: number, year: number): Promise<number>;
  balance(tournamentId: number): Promise<number>;
};

export type LicenseTx = LicenseReads & {
  insertLicense(values: NewEditionLicense): Promise<EditionLicenseRow | undefined>;
  setFull(editionId: number): Promise<void>;
  addCredits(values: NewLicenseCredit): Promise<void>;
};

export type LicenseStore = LicenseReads & {
  licensesOf(tournamentId: number): Promise<EditionLicenseRow[]>;
  addCredits(values: NewLicenseCredit): Promise<void>;
  /** One decision about the tournament's slots and credits at a time. */
  locked<T>(tournamentId: number, work: (tx: LicenseTx) => Promise<T>): Promise<T>;
};

export type ActionLookup = {
  action(id: number): Promise<ActionRow | undefined>;
};

export type ActionStore = ActionLookup & {
  insertAction(values: NewAction): Promise<ActionRow | undefined>;
  updateAction(id: number, patch: Partial<NewAction>): Promise<ActionRow | undefined>;
  /** Purchases of the tournament, newest first, at most 100. */
  purchasesOf(tournamentId: number): Promise<ActionRow[]>;
};

export type PaymentTx = ActionLookup & {
  updateAction(id: number, patch: Partial<NewAction>): Promise<unknown>;
  addCredits(values: NewLicenseCredit): Promise<void>;
  /** Writes `patch` on an event still `processing`; `false` when someone else closed it. */
  closeClaim(id: number, patch: Partial<NewAction>): Promise<boolean>;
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

export type PerkRow = typeof licensePerks.$inferSelect;
export type NewPerk = typeof licensePerks.$inferInsert;
export type NewSupporter = typeof licenseSupporters.$inferInsert;

export type PerkStore = {
  perks(): Promise<PerkRow[]>;
  insertPerk(values: NewPerk): Promise<PerkRow | undefined>;
  updatePerk(id: number, patch: Partial<NewPerk>): Promise<PerkRow | undefined>;
  deletePerk(id: number): Promise<PerkRow | undefined>;
  supporters(): Promise<{ tournament_id: number; note: string }[]>;
  isSupporter(tournamentId: number): Promise<boolean>;
  addSupporter(values: NewSupporter): Promise<void>;
  removeSupporter(tournamentId: number): Promise<boolean>;
};

export type BillingStore = { licenses: LicenseStore; actions: ActionStore; webhooks: WebhookStore };
