import type { Database } from '@osutourney/database';
import type { CompetitionRepository } from '@osutourney/competition';
import type { NotifyService } from '@osutourney/notify';
import { listLobbyReferees } from './lobby-referees.js';

/** Discord DM to the referees of a lobby; to all who can referee when none is assigned. */
export function createStaffAlert(deps: {
  db: Database;
  repo: CompetitionRepository;
  notify: Pick<NotifyService, 'enqueueNotification'>;
}) {
  return async (lobbyId: number, by: string) => {
    const lobby = await deps.repo.getLobby(lobbyId);
    const editionId = Number(lobby?.edition_id);
    if (!lobby || !Number.isInteger(editionId) || editionId <= 0) return;
    const settings = lobby.settings && typeof lobby.settings === 'object'
      ? lobby.settings as Record<string, unknown>
      : {};
    const referees = await listLobbyReferees(deps.db, editionId, settings);
    const assigned = referees.filter((row) => row.assigned);
    const mpId = typeof lobby.externalId === 'string' ? lobby.externalId.replace(/^#?mp_?/i, '') : '';
    const content = `🚨 !panic · ${by} stopped the autoreferee. / ${by} detuvo el árbitro automático.`
      + (mpId ? `\nhttps://osu.ppy.sh/mp/${mpId} · #mp_${mpId}` : '');
    for (const referee of assigned.length ? assigned : referees) {
      if (!referee.discordId) continue;
      await deps.notify.enqueueNotification(
        `dm:${referee.discordId}`, { type: 'lobby_panic', content }, editionId, referee.userId,
      );
    }
  };
}
