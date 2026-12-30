/** How the flow tests build what they exercise: the only part of them that follows the wiring. */
import type { AuditRecorder } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import {
  createProductStore, findQualifierLobbyContainingTeam, joinQualifierLobbyMembership, ProductService, resolveEditionTeamForUser,
  switchQualifierLobbyMembership, TeamAccessService, type WorkspaceInviteNotifier,
} from '@osutourney/product';
import { productSources } from '@osutourney/wiring';

export function productUnderTest(db: Database, audit: AuditRecorder, notify: WorkspaceInviteNotifier | undefined) {
  const store = createProductStore({ dbRead: db, dbWrite: db });
  return {
    product: new ProductService(store, audit, notify, 'https://site.test/', productSources),
    access: new TeamAccessService(store, productSources),
    lobbies: {
      teamFor: (editionId: number, userId: number, teamId?: number | null) =>
        resolveEditionTeamForUser(db, productSources, editionId, userId, teamId),
      containing: (editionId: number, teamId: number) =>
        findQualifierLobbyContainingTeam(db, productSources, editionId, teamId),
      join: (input: { edition_id: number; lobby_id: number; team_id: number }) =>
        joinQualifierLobbyMembership(store, productSources, input),
      switch: (input: { edition_id: number; lobby_id: number; team_id: number }) =>
        switchQualifierLobbyMembership(store, productSources, input),
    },
  };
}
