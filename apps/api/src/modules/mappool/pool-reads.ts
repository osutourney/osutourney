import { Inject, Injectable } from '@nestjs/common';
import type { Database } from '@osutourney/database';
import { readUser } from '@osutourney/identity';
import { readPackPool, listPackFiles } from '@osutourney/mappool';
import { readMappool } from '@osutourney/mappool';
import { DB_READ } from '../data.module.js';

/** The few reads about pools that controllers need outside the mappool service. */
@Injectable()
export class PoolReads {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
  ) {}

  packPool(mappoolId: number) { return readPackPool(this.dbRead, mappoolId); }
  packFiles(mappoolId: number) { return listPackFiles(this.dbRead, mappoolId); }
  pool(mappoolId: number) { return readMappool(this.dbRead, mappoolId); }
  /** osu! name of a user: what the `mapper` of a map holds. */
  async osuName(userId: number) { return (await readUser(this.dbRead, userId))?.username ?? null; }
}
