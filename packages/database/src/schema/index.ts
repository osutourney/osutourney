export * from './identity.js';
export * from './tournament.js';
export * from './edition.js';
export * from './roster.js';
export * from './ladder.js';
export * from './competition.js';
export * from './mappool.js';
export * from './reveal.js';
export * from './product.js';
export * from './billing.js';
export * from './ops.js';
export * from './platform.js';
export * from './community.js';
export * from './ratings.js';
export * from './discord.js';

import { identitySchema } from './identity.js';
import { tournamentSchema } from './tournament.js';
import { editionSchema } from './edition.js';
import { rosterSchema } from './roster.js';
import { ladderSchema } from './ladder.js';
import { competitionSchema } from './competition.js';
import { mappoolSchema } from './mappool.js';
import { revealSchema } from './reveal.js';
import { productSchema } from './product.js';
import { billingSchema } from './billing.js';
import { opsSchema } from './ops.js';
import { platformSchema } from './platform.js';
import { communitySchema } from './community.js';
import { ratingsSchema } from './ratings.js';
import { discordSchema } from './discord.js';

export const schema = {
  ...identitySchema,
  ...tournamentSchema,
  ...editionSchema,
  ...rosterSchema,
  ...ladderSchema,
  ...competitionSchema,
  ...mappoolSchema,
  ...revealSchema,
  ...productSchema,
  ...billingSchema,
  ...opsSchema,
  ...platformSchema,
  ...communitySchema,
  ...ratingsSchema,
  ...discordSchema,
};
