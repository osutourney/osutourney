import { Inject, Injectable } from '@nestjs/common';
import type { Database } from '@osutourney/database';
import { resolveEditionId } from '@osutourney/tournament';
import { createEditionRepository } from '@osutourney/edition';
import { buildTeamAgenda } from './team-agenda.js';
import { DB_READ, DB_WRITE } from '../data.module.js';

/** The database side of the sheet context; the controller only composes services. */
@Injectable()
export class BbxData {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
  ) {}

  connections() { return { dbRead: this.dbRead, dbWrite: this.dbWrite }; }
  reader() { return { dbRead: this.dbRead }; }
  editionId(value: number) { return resolveEditionId(this.dbRead, value); }
  editions() { return createEditionRepository(this.dbRead, this.dbWrite); }
  teamAgenda(...[editionId, me, context]: Tail<Parameters<typeof buildTeamAgenda>>) {
    return buildTeamAgenda(this.dbRead, editionId, me, context);
  }
}

type Tail<T extends unknown[]> = T extends [unknown, ...infer Rest] ? Rest : never;
