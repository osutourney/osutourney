/**
 * When an edition ends, asks its players and staff once for a review of it. An edition is marked
 * before anything is sent and a user is recorded before their message: a retry never asks twice.
 */
import type { CommunitySources } from '../../domain/sources.js';
import type { CommunityStore } from '../../stores.js';
import { resolveEditionModules } from '@osutourney/contracts/edition-modules';

export type SurveyEdition = {
  id: number;
  name: string;
  tournamentId: number;
  tournamentName: string;
  tournamentSettings: unknown;
};

export type SendSurvey = (edition: SurveyEdition, discordId: string, userId: number) => Promise<void>;

/** Completed editions nobody has been asked about yet, a few at a time. */
async function endedEditions(store: CommunityStore, sources: CommunitySources) {
  const completed = await sources.completedEditionIds();
  if (!completed.length) return [];
  const asked = new Set(await store.surveys.surveyedAmong(completed));
  const editions = await sources.editions(completed.filter((id) => !asked.has(id)).slice(0, 10));
  const tournaments = new Map(
    (await sources.tournaments([...new Set(editions.map((row) => row.tournament_id))])).map((row) => [row.id, row]),
  );
  return editions.flatMap((edition) => {
    const tournament = tournaments.get(edition.tournament_id);
    return tournament ? [{
      id: edition.id, name: edition.name, settings: edition.settings, tournamentId: tournament.id,
      tournamentName: tournament.name, tournamentSettings: tournament.settings, active: tournament.active,
    }] : [];
  });
}

export async function sendEditionSurveys(
  store: CommunityStore, sources: CommunitySources, send: SendSurvey,
): Promise<{ editions: number; invites: number }> {
  const ended = await endedEditions(store, sources);

  let invites = 0;
  let surveyed = 0;
  for (const edition of ended) {
    const claimed = await store.surveys.claimEdition(edition.id);
    const open = resolveEditionModules({
      settings: edition.settings, tournament: { settings: edition.tournamentSettings },
    }).community;
    if (!claimed || !edition.active || !open) continue;
    surveyed += 1;
    for (const person of await participants(store, sources, edition.id)) {
      if (!await store.surveys.claimInvite(edition.id, person.id)) continue;
      try {
        await send(edition, person.discordId, person.id);
        invites += 1;
      } catch (error) {
        // One unreachable person must not stop the rest.
        console.warn(JSON.stringify({
          service: 'community', level: 'warn', message: 'survey invite failed',
          edition_id: edition.id, user_id: person.id, error: error instanceof Error ? error.message : String(error),
        }));
      }
    }
  }
  return { editions: surveyed, invites };
}

/** Players who were in a team, active staff and those who followed. */
async function participants(store: CommunityStore, sources: CommunitySources, editionId: number) {
  const [who, matchIds] = await Promise.all([sources.participants(editionId), sources.matchIdsOfEdition(editionId)]);
  // Spectators count when they followed a team, a player or a match of this edition.
  const targets = ([
    ['team', who.teamIds], ['match', matchIds], ['player', who.playerUserIds],
  ] as const).flatMap(([type, ids]) => (ids.length ? [{ type, ids }] : []));
  const followers = targets.length ? await store.surveys.followersOf(targets) : [];
  const ids = [...new Set([...who.playingUserIds, ...who.staffUserIds, ...followers])];
  if (!ids.length) return [];
  return (await sources.people(ids))
    .flatMap((row) => (row.discordId ? [{ id: row.id, discordId: row.discordId }] : []));
}
