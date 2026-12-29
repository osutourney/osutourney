import { Inject, Injectable } from '@nestjs/common';
import type { Database } from '@osutourney/database';
import { assertEditionDonorAccess } from '../../billing-gates.js';
import { BillingService } from '@osutourney/billing';
import { banchoLimitForEdition } from '../../billing-gates.js';
import { DB_READ } from '../data.module.js';

/** Donation rules of an edition, for controllers. */
@Injectable()
export class EditionGates {
  constructor(
    private readonly billing: BillingService,
    @Inject(DB_READ) private readonly dbRead: Database,
  ) {}

  assertDonor(editionId: Parameters<typeof assertEditionDonorAccess>[2]) {
    return assertEditionDonorAccess(this.billing, this.dbRead, editionId);
  }

  banchoLimit(editionId: number) {
    return banchoLimitForEdition(this.billing, this.dbRead, editionId);
  }
}
