/** How the flow tests build what they exercise: the only part of them that follows the wiring. */
import type { AuditRecorder } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import {
  findQualifierLobbyContainingTeam, joinQualifierLobbyMembership, ProductService, resolveEditionTeamForUser,
  switchQualifierLobbyMembership, TeamAccessService, type WorkspaceInviteNotifier,
} from '@osutourney/product';
import { productSources } from '@osutourney/wiring';

export function productUnderTest(db: Database, audit: AuditRecorder, notify: WorkspaceInviteNotifier | undefined) {
  const pair = { dbRead: db, dbWrite: db };
  return {
    product: new ProductService(pair, audit, notify, 'https://site.test/', productSources),
    access: new TeamAccessService(pair, productSources),
    lobbies: {
      teamFor: (editionId: number, userId: number, teamId?: number | null) =>
        resolveEditionTeamForUser(db, productSources, editionId, userId, teamId),
      containing: (editionId: number, teamId: number) =>
        findQualifierLobbyContainingTeam(db, productSources, editionId, teamId),
      join: (input: { edition_id: number; lobby_id: number; team_id: number }) =>
        joinQualifierLobbyMembership(pair, productSources, input),
      switch: (input: { edition_id: number; lobby_id: number; team_id: number }) =>
        switchQualifierLobbyMembership(pair, productSources, input),
    },
  };
}
