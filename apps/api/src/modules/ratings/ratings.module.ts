import { Controller, Get, Inject, Module, Param, Query } from '@nestjs/common';
import { leaderboardQuerySchema } from '@osutourney/contracts/ratings';
import type { Database } from '@osutourney/database';
import { ProfileReads } from '@osutourney/ratings';
import { DB_READ } from '../data.module.js';

/** Public: ratings and profiles carry only what the tournament pages already show. */
@Controller('site/ratings')
class SiteRatingsController {
  private readonly reads: ProfileReads;

  constructor(@Inject(DB_READ) dbRead: Database) {
    this.reads = new ProfileReads(dbRead);
  }

  @Get('leaderboard')
  leaderboard(@Query() query: Record<string, string>) {
    return this.reads.leaderboard(leaderboardQuerySchema.parse(query));
  }

  @Get('players/:osuId')
  player(@Param('osuId') osuId: string) {
    return this.reads.profile(osuId.slice(0, 32));
  }
}

@Module({ controllers: [SiteRatingsController] })
export class RatingsModule {}
