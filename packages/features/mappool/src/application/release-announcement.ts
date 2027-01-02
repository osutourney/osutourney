/** Tells the server that a pool is out: its maps by slot and where to watch them. */
import { readMappoolLinks } from '@osutourney/contracts/features';
import { plainName } from '@osutourney/rules/discord-embed';
import { discordChannel } from '@osutourney/rules/discord-setup';
import { editionMessage, type MessageEdition, type MessageTournament } from '@osutourney/rules/edition-message';
import { messageChannel } from '@osutourney/rules/message-channels';

export type ReleasedPool = {
  name: string;
  published: boolean;
  links: unknown;
  maps: Array<{ slot: string | null; artist: string | null; title: string | null; difficulty: string | null; osuBeatmapId: number | null }>;
  edition: MessageEdition;
  tournament: MessageTournament;
  guildId: string | null;
};

export type ReleasePorts = {
  read(mappoolId: number): Promise<ReleasedPool | null>;
  wasAnnounced(key: string): Promise<boolean>;
  markAnnounced(key: string): Promise<unknown>;
  post(message: { guildId: string; channelId: string; components?: unknown[] } & NonNullable<ReturnType<typeof editionMessage>>): Promise<unknown>;
};

const mapLine = (map: ReleasedPool['maps'][number]) => {
  const name = plainName([map.artist, map.title].filter(Boolean).join(' - ') || String(map.osuBeatmapId ?? ''))
    + (map.difficulty ? ` \\[${plainName(map.difficulty)}\\]` : '');
  const linked = map.osuBeatmapId ? `[${name}](https://osu.ppy.sh/b/${map.osuBeatmapId})` : name;
  return `**${plainName(map.slot ?? '?')}** ${linked}`;
};

/** Once per pool: publishing it again says nothing. */
export async function announceMappoolRelease(ports: ReleasePorts, mappoolId: number): Promise<void> {
  const key = `mappool-released:${mappoolId}`;
  if (await ports.wasAnnounced(key)) return;
  const pool = await ports.read(mappoolId);
  if (!pool?.published || !pool.guildId || !pool.maps.length || pool.edition.status === 'draft') return;
  const channelId = discordChannel(pool.edition.settings, messageChannel('mappool_released'));
  if (!channelId) return;
  const [showcase] = readMappoolLinks(pool.links).showcaseUrls;
  const message = editionMessage('mappool_released', pool.edition, pool.tournament, {
    pool: pool.name, maps: { raw: pool.maps.map(mapLine).join('\n') }, showcaseUrl: { raw: showcase ?? '' },
  });
  if (!message) return;
  await ports.post({ ...message, guildId: pool.guildId, channelId });
  await ports.markAnnounced(key);
}
