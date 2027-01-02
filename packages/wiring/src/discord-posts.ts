/** What the bot's own posts read from the features that own the data. */
import { listActiveEditions, readEdition, readEditionGuildId } from '@osutourney/edition';
import { createProcessedLedger } from '@osutourney/jobs';
import { listBeatmapsOfPools, readMappool, type ReleasePorts } from '@osutourney/mappool';
import type { DigestPorts } from '@osutourney/community';
import type { Database } from '@osutourney/database';
import { createChannelMessages } from '@osutourney/discord-bot';
import { noticeLanguage } from '@osutourney/rules/tournament-language';
import { readTournament } from '@osutourney/tournament';

/** Once-only marks of the posts, in the processed events. */
function marks(db: Database, jobName: string) {
  const ledger = createProcessedLedger(db);
  return {
    was: (key: string) => ledger.wasProcessed(key),
    mark: (key: string) => ledger.markProcessed({ event_id: key, jobName }),
  };
}

export function digestPorts(dbRead: Database, dbWrite: Database, botToken: string, siteUrl: string): DigestPorts {
  const discord = createChannelMessages(botToken);
  const sent = marks(dbWrite, 'discord.weekly_digest');
  return {
    async editions() {
      const rows = await listActiveEditions(dbRead);
      const all = await Promise.all(rows.map(async (edition) => {
        const tournament = await readTournament(dbRead, edition.tournament_id);
        if (!tournament) return [];
        const site = siteUrl.replace(/\/+$/, '');
        return [{
          ...edition, tournament, guildId: await readEditionGuildId(dbRead, edition.id, readTournament),
          url: `${site}/${noticeLanguage(tournament.settings)}/tournaments/${tournament.id}/editions/${edition.id}/schedule`,
        }];
      }));
      return all.flat();
    },
    wasSent: sent.was,
    claim: sent.mark,
    post: (message) => discord.post(message),
  };
}

export function releasePorts(dbRead: Database, dbWrite: Database, botToken: string): ReleasePorts {
  const discord = createChannelMessages(botToken);
  const announced = marks(dbWrite, 'discord.mappool_released');
  return {
    async read(mappoolId) {
      // The primary: the event can arrive before a replica has the change.
      const pool = await readMappool(dbWrite, mappoolId);
      const edition = pool && await readEdition(dbWrite, pool.edition_id);
      const tournament = edition && await readTournament(dbWrite, edition.tournament_id);
      if (!pool || !edition || !tournament) return null;
      const maps = await listBeatmapsOfPools(dbWrite, [mappoolId]);
      return {
        name: pool.name, published: pool.published, links: pool.links, edition, tournament,
        maps: maps.filter((map) => map.mappool_id === mappoolId),
        guildId: await readEditionGuildId(dbRead, edition.id, readTournament),
      };
    },
    wasAnnounced: announced.was,
    markAnnounced: announced.mark,
    post: (message) => discord.post(message),
  };
}
