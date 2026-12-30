import { describe, expect, it } from 'vitest';
import { BillingService } from './billing-service.js';
import type { BillingStore, EditionLicenseRow, LicenseTx, NewLicenseCredit } from '../stores.js';

function memoryStore() {
  const licenses: EditionLicenseRow[] = [];
  const credits: NewLicenseCredit[] = [];
  const tx: LicenseTx = {
    license: async (editionId) => licenses.find((row) => row.edition_id === editionId),
    freeUsed: async (tournamentId, year) => licenses
      .filter((row) => row.tournament_id === tournamentId && row.year === year && row.tier === 'free').length,
    balance: async (tournamentId) => credits
      .filter((row) => row.tournament_id === tournamentId).reduce((total, row) => total + row.delta, 0),
    insertLicense: async (values) => {
      const row = { id: licenses.length + 1, activatedAt: new Date(), user_id: null, edition_id: null, ...values };
      licenses.push(row);
      return row;
    },
    setFull: async (editionId) => {
      for (const row of licenses) if (row.edition_id === editionId) row.tier = 'full';
    },
    addCredits: async (values) => { credits.push(values); },
  };
  const store = { licenses: { ...tx, locked: <T>(_id: number, work: (inner: LicenseTx) => Promise<T>) => work(tx) } };
  return store as unknown as BillingStore;
}

const env = { PADDLE_API_KEY: '', PADDLE_WEBHOOK_SECRET: '', PADDLE_CLIENT_TOKEN: '' };
const directory = { isPlatformMember: async () => false, isGuildStaff: async () => false };
const service = () => new BillingService(memoryStore(), env, directory, fetch, () => new Date('2027-03-01T00:00:00Z'));
const edition = (id: number) => ({ tournament_id: 1, edition_id: id });

describe('edition licenses', () => {
  it('opens two editions a year for free and asks for a credit for the third', async () => {
    const billing = service();
    await billing.openEdition(edition(1));
    await billing.openEdition(edition(2));
    await expect(billing.openEdition(edition(3))).rejects.toMatchObject({ code: 'LICENSE_REQUIRED' });

    await billing.grantCredits({ tournament_id: 1, editions: 1 });
    await expect(billing.openEdition(edition(3))).resolves.toMatchObject({ tier: 'full' });
    await expect(billing.isLicensed(3)).resolves.toBe(true);
  });

  it('takes nothing when an edition is opened again', async () => {
    const billing = service();
    await billing.openEdition(edition(1));
    await billing.openEdition(edition(1));
    await billing.openEdition(edition(2));
    await expect(billing.lobbyLimit(1)).resolves.toBe(2);
  });

  it('upgrades an open edition once and frees its free slot', async () => {
    const billing = service();
    await billing.openEdition(edition(1));
    await billing.openEdition(edition(2));
    await billing.grantCredits({ tournament_id: 1, editions: 1 });
    await billing.upgradeEdition(edition(1));
    await billing.upgradeEdition(edition(1));
    await expect(billing.lobbyLimit(1)).resolves.toBe(4);
    await expect(billing.openEdition(edition(3))).resolves.toMatchObject({ tier: 'free' });
  });

  it('keeps checkout closed until Paddle is configured', async () => {
    await expect(service().startCheckout({ user_id: 1, tournament_id: 1, pack: 'one' }))
      .rejects.toMatchObject({ code: 'BILLING_NOT_CONFIGURED' });
  });
});
