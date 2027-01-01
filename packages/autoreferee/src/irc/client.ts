import { FakeBanchoIrcClient } from './fake-client.js';
import { LiveBanchoIrcClient } from './live-client.js';
import type { BanchoIrcClient, BanchoIrcClientOptions } from './types.js';

export async function createBanchoIrcClient(
  options: BanchoIrcClientOptions = {},
): Promise<BanchoIrcClient> {
  // Fake only on request: missing credentials must fail, never look like a working connection.
  const fake = options.fake === true;
  if (!fake && (!options.username?.trim() || !options.password?.trim())) throw new Error('irc_credentials_missing');
  const client = fake
    ? new FakeBanchoIrcClient()
    : new LiveBanchoIrcClient(options);
  await client.connect();
  return client;
}

export type { BanchoIrcClient, BanchoIrcClientOptions };
