import { FREE_EDITIONS_PER_YEAR, licensePack, type TournamentLicenseView } from '@osutourney/contracts';
import { parseUserId } from '@osutourney/contracts/ids';
import { DomainError } from '@osutourney/domain-kit';
import { toPurchaseRow } from '../domain/history.js';
import { NO_PERKS, type PerkEffects } from '../domain/perks.js';
import { licenseToOpen, licenseYear, lobbiesFor, priceIdOfPack } from '../domain/licenses.js';
import type { BillingDirectory, BillingEnv, CheckoutInput } from './billing-types.js';
import { PaddleBillingClient } from './paddle-client.js';
import { PaddleWebhooks } from './paddle-webhooks.js';
import type { BillingStore } from '../stores.js';

export class BillingService {
  private readonly webhooks: PaddleWebhooks;

  constructor(
    private readonly store: BillingStore,
    private readonly env: BillingEnv,
    private readonly directory: BillingDirectory,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => Date = () => new Date(),
    private readonly perksOf: (tournamentId: number) => Promise<PerkEffects> = async () => NO_PERKS,
  ) {
    this.webhooks = new PaddleWebhooks(this.store.webhooks, this.env);
  }

  /**
   * Takes the license an edition needs to leave draft. Opening it again takes nothing:
   * the first license stays with it.
   */
  async openEdition(input: { tournament_id: number; edition_id: number; user_id?: number }) {
    const freeLimit = FREE_EDITIONS_PER_YEAR + (await this.perksOf(input.tournament_id)).freeEditions;
    return this.store.licenses.locked(input.tournament_id, async (tx) => {
      const existing = await tx.license(input.edition_id);
      if (existing) return existing;
      const year = licenseYear(this.now());
      const tier = licenseToOpen(
        await tx.freeUsed(input.tournament_id, year), await tx.balance(input.tournament_id), freeLimit,
      );
      if (!tier) {
        throw DomainError.forbidden(
          `The ${freeLimit} free editions of this year are open and there are no edition credits`,
          'LICENSE_REQUIRED',
        );
      }
      if (tier === 'full') await this.spendCredit(tx, input);
      return tx.insertLicense({ ...input, tier, year });
    });
  }

  /** Spends a credit on an edition that is already open; its free slot is free again. */
  upgradeEdition(input: { tournament_id: number; edition_id: number; user_id?: number }) {
    return this.store.licenses.locked(input.tournament_id, async (tx) => {
      const existing = await tx.license(input.edition_id);
      if (existing && existing.tournament_id !== input.tournament_id) {
        throw DomainError.notFound('Edition license not found');
      }
      if (existing?.tier === 'full') return { tier: 'full' as const };
      if (await tx.balance(input.tournament_id) <= 0) {
        throw DomainError.forbidden('There are no edition credits', 'LICENSE_REQUIRED');
      }
      await this.spendCredit(tx, input);
      if (existing) await tx.setFull(input.edition_id);
      else await tx.insertLicense({ ...input, tier: 'full', year: licenseYear(this.now()) });
      return { tier: 'full' as const };
    });
  }

  private spendCredit(
    tx: { addCredits: BillingStore['licenses']['addCredits'] },
    input: { tournament_id: number; edition_id: number; user_id?: number },
  ) {
    return tx.addCredits({ ...input, delta: -1, reason: 'edition' });
  }

  async isLicensed(editionId: number): Promise<boolean> {
    const license = await this.store.licenses.license(editionId);
    if (!license) return false;
    return license.tier === 'full' || (await this.perksOf(license.tournament_id)).premium;
  }

  async lobbyLimit(editionId: number): Promise<number> {
    const license = await this.store.licenses.license(editionId);
    const extra = license ? (await this.perksOf(license.tournament_id)).lobbies : 0;
    return lobbiesFor(
      license?.tier as 'free' | 'full' | 'legacy' | undefined, this.env.BANCHO_MAX_CONCURRENT_LOBBIES ?? 4, extra,
    );
  }

  async summary(tournamentId: number): Promise<TournamentLicenseView> {
    const year = licenseYear(this.now());
    const [effects, freeUsed, credits, licenses, purchases] = await Promise.all([
      this.perksOf(tournamentId),
      this.store.licenses.freeUsed(tournamentId, year),
      this.store.licenses.balance(tournamentId),
      this.store.licenses.licensesOf(tournamentId),
      this.store.actions.purchasesOf(tournamentId),
    ]);
    return {
      year,
      freeLimit: FREE_EDITIONS_PER_YEAR + effects.freeEditions,
      freeUsed,
      credits,
      perks: effects.shown,
      discountPercent: effects.discount?.percent ?? 0,
      editions: licenses.flatMap((row) => (row.edition_id == null ? [] : [{
        edition_id: row.edition_id,
        tier: row.tier as TournamentLicenseView['editions'][number]['tier'],
        year: row.year,
        activatedAt: row.activatedAt.toISOString(),
      }])),
      purchases: purchases.map(toPurchaseRow),
    };
  }

  /** Credits given by platform operators. */
  async grantCredits(input: { tournament_id: number; editions: number; user_id?: number }) {
    await this.store.licenses.addCredits({
      tournament_id: input.tournament_id, delta: input.editions, reason: 'grant', user_id: input.user_id,
    });
    return { credits: await this.store.licenses.balance(input.tournament_id) };
  }

  /** Starts a one-time Paddle checkout for a pack of edition credits. */
  async startCheckout(input: CheckoutInput) {
    const unavailable = () => DomainError.upstream('Payments are not available right now', 'BILLING_NOT_CONFIGURED');
    const priceId = priceIdOfPack(input.pack, this.env);
    if (!this.env.PADDLE_API_KEY?.trim() || !this.env.PADDLE_CLIENT_TOKEN?.trim() || !priceId) throw unavailable();
    const pack = licensePack(input.pack);
    const effects = await this.perksOf(input.tournament_id);

    const action = await this.store.actions.insertAction({
      user_id: input.user_id,
      tournament_id: input.tournament_id,
      provider: 'paddle',
      type: 'license_purchase',
      status: 'pending',
      // The bonus is fixed now, so switching a perk off later does not change a started purchase.
      payload: {
        pack: pack.id,
        editions: pack.editions + effects.bonusCredits,
        amountCents: Math.round(pack.cents * (1 - (effects.discount?.percent ?? 0) / 100)),
      },
    });
    if (!action) throw new Error('Billing action could not be created');

    const frontend = (this.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
    const client = new PaddleBillingClient(
      { apiKey: this.env.PADDLE_API_KEY, apiUrl: this.env.PADDLE_API_URL }, this.fetchImpl,
    );
    const checkout = await client.createCheckoutTransaction({
      priceId,
      discountId: effects.discount?.paddleId,
      tournament_id: input.tournament_id,
      user_id: input.user_id,
      actionId: action.id,
      checkoutPageUrl: `${frontend}/checkout`,
    });
    await this.store.actions.updateAction(action.id, {
      providerActionId: checkout.transactionId,
      payload: { ...(action.payload as Record<string, unknown>), transactionId: checkout.transactionId },
      updatedAt: this.now(),
    });

    return {
      /** What the web needs to open Paddle's payment form over the page. */
      paddle: {
        clientToken: this.env.PADDLE_CLIENT_TOKEN,
        transactionId: checkout.transactionId,
        successUrl: `${frontend}${input.successPath ?? '/es/dashboard'}`,
      },
    };
  }

  handlePaddleWebhook: PaddleWebhooks['handlePaddleWebhook'] = (...args) => this.webhooks.handlePaddleWebhook(...args);

  async assertGuildAccess(user_id: string | number, guild_id: string): Promise<boolean> {
    const uid = parseUserId(user_id);
    if (uid == null) return false;
    if (await this.directory.isPlatformMember(uid)) return true;
    return this.directory.isGuildStaff(uid, guild_id);
  }
}
