/** Which editions still need their staff watched, and who answers for each. */
import { discordAnnouncementsChannel } from '@osutourney/rules/discord-setup';
import { isEditionOver } from '@osutourney/rules/edition-status';
import type { ShiftLobby, ShiftSources } from './shift-sources.js';

const HOSTS = new Set(['host', 'co_host']);

export type RunningEdition = {
  id: number;
  name: string;
  tournamentSettings: unknown;
  /** Where staff are asked to cover a place; `null` when the host set no channel. */
  channelId: string | null;
  hostUserIds: number[];
};

const running = async (sources: ShiftSources) => (await sources.editions()).filter((edition) => !isEditionOver(edition.status));

export async function runningLobbies(sources: ShiftSources, since: Date): Promise<ShiftLobby[]> {
  return sources.lobbies((await running(sources)).map((edition) => edition.id), since);
}

export async function runningEditions(sources: ShiftSources, editionIds: number[]): Promise<RunningEdition[]> {
  const editions = (await running(sources)).filter((edition) => editionIds.includes(edition.id));
  const staff = await sources.staff(editions.map((edition) => edition.id));
  return editions.map((edition) => ({
    id: edition.id,
    name: edition.name,
    tournamentSettings: edition.tournamentSettings,
    channelId: discordAnnouncementsChannel(edition.settings),
    hostUserIds: staff.filter((row) => row.editionId === edition.id
      && Array.isArray(row.roles) && row.roles.some((role) => HOSTS.has(String(role)))).map((row) => row.userId),
  }));
}
