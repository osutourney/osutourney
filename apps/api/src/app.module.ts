import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { DomainErrorFilter } from './domain-error.filter.js';
import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';
import { DataModule } from './modules/data.module.js';
import { ApiKeyScopeGuard } from './modules/identity/api-key-scope.guard.js';
import { IdentityModule, ProtectedRoutesGuard } from './modules/identity/identity.module.js';
import { TournamentModule } from './modules/tournament/tournament.module.js';
import { EditionModule } from './modules/edition/edition.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { RosterModule } from './modules/roster/roster.module.js';
import { LadderModule } from './modules/ladder/ladder.module.js';
import { CompetitionModule } from './modules/competition/competition.module.js';
import { CommunityModule } from './modules/community/community.module.js';
import { RatingsModule } from './modules/ratings/ratings.module.js';
import { MappoolModule } from './modules/mappool/mappool.module.js';
import { ProductModule } from './modules/product/product.module.js';
import { CatalogsModule } from './modules/catalogs/catalogs.module.js';
import { DiscordBotModule } from './modules/discord-bot/discord-bot.module.js';
import { GuildAdminModule } from './modules/discord-bot/guild-admin.module.js';
import { StatsModule } from './modules/stats/stats.module.js';
import { PlatformModule } from './modules/platform/platform.module.js';
import { MediaModule } from './modules/media/media.module.js';
import { SiteTemplatesModule } from './modules/site-templates/site-templates.module.js';
import { DivisionModule } from './modules/division/division.module.js';

@Module({
  imports: [
    DataModule,
    GuildAdminModule,
    IdentityModule,
    // Before TournamentModule: `dashboard/divisions/pool` must win over its `dashboard/divisions/:id`.
    DivisionModule,
    TournamentModule,
    EditionModule,
    AuditModule,
    RosterModule,
    LadderModule,
    CompetitionModule,
    MappoolModule,
    CommunityModule,
    RatingsModule,
    ProductModule,
    CatalogsModule,
    DiscordBotModule,
    StatsModule,
    PlatformModule,
    MediaModule,
    SiteTemplatesModule,
  ],
  controllers: [HealthController],
  providers: [
    HealthService,
    { provide: APP_FILTER, useClass: DomainErrorFilter },
    { provide: APP_GUARD, useClass: ProtectedRoutesGuard },
    { provide: APP_GUARD, useClass: ApiKeyScopeGuard },
  ],
})
export class AppModule {}
