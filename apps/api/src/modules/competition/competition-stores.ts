import { CompetitionObserver } from './competition-observer.js';
import { competitionSources, matchAnnouncementPorts } from '@osutourney/wiring';
import { Inject, Injectable } from '@nestjs/common';
import type { Database } from '@osutourney/database';
import { createCompetitionStore, createRoundRepository } from '@osutourney/competition';
import { createAuditWriter, recordOutboxEvent } from '@osutourney/audit';
import type { MatchNotice } from '@osutourney/contracts/match-announcement';
import { MATCH_ANNOUNCEMENT_EFFECT } from '@osutourney/contracts/outbox';
import { createBracketRepository, createCompetitionRepository, listRoundsByIds } from '@osutourney/competition';
import { readDivisionRoundEditionId } from '@osutourney/competition';
import { loadDraftLocks } from '@osutourney/competition';
import { DB_READ, DB_WRITE } from '../data.module.js';

/** Competition's data access for its controllers: they never hold the database. */
@Injectable()
export class CompetitionStores {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
  ) {}

  read() { return createCompetitionStore(this.dbRead, competitionSources); }
  write() { return createCompetitionStore(this.dbWrite, competitionSources); }
  rounds() { return createRoundRepository(this.dbRead, this.dbWrite, competitionSources); }
  brackets() { return createBracketRepository(this.dbRead, this.dbWrite, competitionSources); }
  competition() { return createCompetitionRepository(this.dbRead, this.dbWrite, competitionSources); }
  audit() { return createAuditWriter(this.dbWrite); }
  announcements(botToken: string) { return matchAnnouncementPorts(this.dbRead, this.dbWrite, botToken); }
  /** The worker posts it: see the outbox consumer. */
  enqueueAnnouncement(matchId: number, notice: MatchNotice) {
    return recordOutboxEvent(this.dbWrite, {
      aggregateType: 'match', aggregateId: String(matchId), type: MATCH_ANNOUNCEMENT_EFFECT, payload: { matchId, notice },
    });
  }
  observer() { return new CompetitionObserver(this.dbRead, this.dbWrite); }
  roundsByIds(ids: number[]) { return listRoundsByIds(this.dbRead, ids); }
  divisionRoundEditionId(roundId: number) { return readDivisionRoundEditionId(this.dbRead, roundId, competitionSources); }
  draftLocks(mappoolId: Parameters<typeof loadDraftLocks>[1]) { return loadDraftLocks(this.dbRead, mappoolId, competitionSources); }
  /** What the public bracket bundle is built from. */
  bundleSources<T>(roster: T) { return { dbRead: this.dbRead, dbWrite: this.dbWrite, roster }; }
}
