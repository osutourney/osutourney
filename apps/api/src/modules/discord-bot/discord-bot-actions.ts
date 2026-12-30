import { CompetitionObserver } from '../competition/competition-observer.js';
import {
  createProductStore, joinQualifierLobbyMembership, resolveEditionTeamForUser, switchQualifierLobbyMembership,
} from '@osutourney/product';
import { productSources } from '@osutourney/wiring';
import { competitionSources } from '@osutourney/wiring';
import { editionRepository } from '../edition/edition-repository.js';
import { loadApiEnv } from '@osutourney/config';
import { createAuditWriter } from '@osutourney/audit';
import {
  advanceNodeWithResult, createBracketRepository, createCompetitionRepository, forfeitLobby, 
} from '@osutourney/competition';
import { createEditionSchema, updateEditionStatusSchema } from '@osutourney/contracts/dashboard';
import type { Database } from '@osutourney/database';
import type { DiscordBotActions } from '@osutourney/discord-bot';
import type { RosterObserver } from '../roster/roster-observer.js';
import { createEditionWithDefaults } from '../edition/create-edition-with-defaults.js';
import { updateEditionStatus, type OpenEdition } from '@osutourney/edition';
import { ProductService } from '@osutourney/product';
import { StaffScopeError, type RosterService, type StaffCapability, type StaffPermissionService } from '@osutourney/roster';

/** Slash commands run the use cases of the dashboard and the player pages. */
export function createDiscordBotActions(deps: {
  dbRead: Database;
  dbWrite: Database;
  roster: RosterService;
  permissions: StaffPermissionService;
  observer: RosterObserver;
  openEdition: OpenEdition;
}): DiscordBotActions {
  const { dbRead, dbWrite, roster, permissions, observer, openEdition } = deps;
  const audit = createAuditWriter(dbWrite);
  const productStore = createProductStore({ dbRead, dbWrite });
  const product = new ProductService(productStore, audit, undefined, loadApiEnv().FRONTEND_URL, productSources);
  return {
    async hasCapability(editionId, userId, capability) {
      try {
        return await permissions.hasCapability(editionId, userId, capability as StaffCapability);
      } catch (error) {
        // Staff limited to a region or division: the commands have no way to name one.
        if (error instanceof StaffScopeError) return false;
        throw error;
      }
    },
    registerPlayer: (editionId, userId) => roster.selfRegisterPlayer(editionId, userId),
    createTeam: (editionId, captainId, input) => roster.selfCreateTeam(editionId, captainId, input),
    invitePlayer: (editionId, captainId, member) => roster.invitePlayer(editionId, captainId, member),
    async requestToJoin(editionId, userId, teamId) {
      const invite = await roster.requestToJoin(editionId, userId, teamId);
      // As on the website: a request that meets an invite puts the player on the team.
      if (invite?.status === 'accepted') await observer.teamJoined(teamId, userId);
      return invite;
    },
    async setStaff(editionId, userId, input, actorId) {
      // The command already checked who asks: a server admin may not be staff of the edition.
      const row = await roster.setStaffByUser(editionId, userId, input, actorId, { guarded: true }) as
        { roles?: unknown; active?: boolean } | undefined;
      // As on the website: the Discord roles follow the staff row.
      await observer.staffChanged({ edition_id: editionId, user_id: userId, roles: row?.roles as string[], active: row?.active });
      return row;
    },
    async createEdition(tournamentId, name, actorId) {
      const result = await createEditionWithDefaults(
        { dbRead, dbWrite, roster, audit },
        createEditionSchema.parse({ tournament_id: tournamentId, name }),
        actorId == null ? undefined : { id: actorId, auditId: String(actorId) },
      );
      const edition = result.edition;
      return edition?.id ? { id: edition.id, name: edition.name ?? name } : undefined;
    },
    async setEditionStatus(editionId, status) {
      const next = updateEditionStatusSchema.parse({ status }).status;
      const updated = await updateEditionStatus(
        editionRepository(dbRead, dbWrite), audit, editionId, next, undefined, openEdition,
      );
      await new CompetitionObserver(dbRead, dbWrite).editionStatusChanged(editionId);
      return updated;
    },
    advanceNode: (nodeId, winnerTeamId, actorId) =>
      advanceNodeWithResult(
        createCompetitionRepository(dbRead, dbWrite, competitionSources), createBracketRepository(dbRead, dbWrite, competitionSources),
        audit, nodeId, winnerTeamId, String(actorId),
      ),
    forfeitLobby: (lobbyId, winnerTeamId, actorId) =>
      forfeitLobby(
        createCompetitionRepository(dbRead, dbWrite, competitionSources), audit, lobbyId, { winner_team_id: winnerTeamId },
        String(actorId), createBracketRepository(dbRead, dbWrite, competitionSources),
      ),
    editionTeamId: (editionId, userId, teamId) => resolveEditionTeamForUser(dbRead, productSources, editionId, userId, teamId),
    joinQualifierLobby: (input) => joinQualifierLobbyMembership(productStore, productSources, input),
    switchQualifierLobby: (input) => switchQualifierLobbyMembership(productStore, productSources, input),
    requestSchedule: (input) => product.createScheduleRequest(input),
    approveSchedule: (requestId) => product.approveScheduleRequest(requestId, {}),
  };
}
