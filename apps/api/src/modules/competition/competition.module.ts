import { CompetitionStores } from './competition-stores.js';
import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { RosterModule } from '../roster/roster.module.js';

import { CompetitionGapController } from './competition-gap.controller.js';
import { CompetitionSiteController } from './competition-site.controller.js';
import { CompetitionStageController } from './competition-stage.controller.js';
import { RefereeClientReleasesController } from './referee-releases.controller.js';
import { CompetitionContext } from './dashboard/competition-context.js';
import { RoundsController } from './dashboard/rounds.controller.js';
import { BracketsController } from './dashboard/brackets.controller.js';
import { SeriesDraftController } from './dashboard/series-draft.controller.js';
import { LobbiesController } from './dashboard/lobbies.controller.js';
import { LobbyBanchoController } from './dashboard/lobby-bancho.controller.js';
import { LobbyDraftController } from './dashboard/lobby-draft.controller.js';
import { MatchAnnouncementController } from './dashboard/match-announcement.controller.js';
import { MatchesController } from './dashboard/matches.controller.js';
import { RefereeReleaseRecordsController } from './dashboard/referee-release-records.controller.js';

@Module({
  imports: [IdentityModule, RosterModule, PlatformModule],
  providers: [CompetitionStores, CompetitionContext],
  controllers: [
    RoundsController,
    BracketsController,
    SeriesDraftController,
    LobbiesController,
    LobbyBanchoController,
    LobbyDraftController,
    MatchesController,
    MatchAnnouncementController,
    RefereeReleaseRecordsController,
    CompetitionSiteController,
    CompetitionGapController,
    CompetitionStageController,
    RefereeClientReleasesController,
  ],
})
export class CompetitionModule {}
