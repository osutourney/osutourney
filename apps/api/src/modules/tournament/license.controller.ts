import { Body, Controller, Get, NotFoundException, Param, Post, Req, UseGuards } from '@nestjs/common';
import { BillingService } from '@osutourney/billing';
import { licenseCheckoutSchema } from '@osutourney/contracts/licensing';
import { EditionResolverService, StaffCapability } from '@osutourney/roster';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import { JwtAuthGuard } from '../identity/identity.module.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';

type AuthRequest = { userId?: string };

/** Licenses of a tournament: what it has, buying edition credits and putting one on an edition. */
@Controller('dashboard')
@UseGuards(JwtAuthGuard)
export class LicenseController {
  constructor(
    private readonly billing: BillingService,
    private readonly editions: EditionResolverService,
  ) {}

  @Get('tournaments/:tournamentId/license')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  summary(@Param('tournamentId') tournamentId: string) {
    return this.billing.summary(requireEntityId(tournamentId));
  }

  @Post('tournaments/:tournamentId/license/checkout')
  @RequireStaffCapability(StaffCapability.ManageAll)
  checkout(@Req() request: AuthRequest, @Param('tournamentId') tournamentId: string, @Body() body: unknown) {
    return this.billing.startCheckout({
      ...licenseCheckoutSchema.parse(body),
      tournament_id: requireEntityId(tournamentId),
      user_id: requireUserId(request.userId ?? ''),
    });
  }

  @Post('editions/:editionId/license')
  @RequireStaffCapability(StaffCapability.ManageAll)
  async upgrade(@Req() request: AuthRequest, @Param('editionId') editionId: string) {
    const id = requireEntityId(editionId);
    const owner = await this.editions.resolveTournamentGuild(id);
    if (!owner) throw new NotFoundException('Edition not found');
    return this.billing.upgradeEdition({
      tournament_id: owner.tournamentId, edition_id: id, user_id: requireUserId(request.userId ?? ''),
    });
  }
}
