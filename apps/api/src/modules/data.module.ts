import { Global, Module } from '@nestjs/common';
import { createDbPair } from '@osutourney/database';
import { loadApiEnv } from '@osutourney/config';

export const DB_READ = 'DB_READ';
export const DB_WRITE = 'DB_WRITE';

const pair = (() => {
  const env = loadApiEnv();
  return createDbPair(env.DATABASE_WRITE_URL, env.DATABASE_READ_URL);
})();

@Global()
@Module({
  providers: [
    { provide: DB_READ, useValue: pair.dbRead },
    { provide: DB_WRITE, useValue: pair.dbWrite },
  ],
  exports: [DB_READ, DB_WRITE],
})
export class DataModule {}
