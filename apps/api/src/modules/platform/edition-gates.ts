import { Injectable } from '@nestjs/common';
import { BillingService } from '@osutourney/billing';
import { DomainError } from '@osutourney/domain-kit';

/** License rules of an edition, for controllers. */
@Injectable()
export class EditionGates {
  constructor(private readonly billing: BillingService) {}

  async assertLicensed(editionId: number) {
    if (await this.billing.isLicensed(editionId)) return;
    throw DomainError.forbidden('This needs an edition license', 'LICENSE_REQUIRED');
  }

  /** Passed to the edition's status change: leaving draft takes a free slot or a credit. */
  opener(userId?: string) {
    return (edition: { id: number; tournamentId: number }) => this.billing.openEdition({
      tournament_id: edition.tournamentId, edition_id: edition.id, user_id: userId ? Number(userId) || undefined : undefined,
    });
  }

  lobbyLimit(editionId: number) {
    return this.billing.lobbyLimit(editionId);
  }
}
