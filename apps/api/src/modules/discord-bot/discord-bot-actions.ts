import { joinQualifierLobbyMembership, resolveEditionTeamForUser, switchQualifierLobbyMembership } from '@osutourney/product';
import { productSources } from '@osutourney/wiring';
import { competitionSources } from '@osutourney/wiring';
import { editionRepository } from '../edition/edition-repository.js';
import { loadEnv } from '@osutourney/config';
import { createAuditWriter } from '@osutourney/audit';
import {
  advanceNodeWithResult, createBracketRepository, createCompetitionRepository, forfeitLobby, refreshEditionCompetition,
  createCompetitionStore,
} from '@osutourney/competition';
import { createEditionSchema, updateEditionStatusSchema } from '@osutourney/contracts/dashboard';
import type { Database } from '@osutourney/database';
import type { DiscordBotActions } from '@osutourney/discord-bot';
import type { DiscordRoleSyncService } from '../roster/discord-role-sync.service.js';
import { createEditionWithDefaults } from '../edition/create-edition-with-defaults.js';
import { updateEditionStatus } from '@osutourney/edition';
import { createLogger } from '@osutourney/observability';
import { ProductService } from '@osutourney/product';
import { StaffScopeError, type RosterService, type StaffCapability, type StaffPermissionService } from '@osutourney/roster';

const log = createLogger('api-discord-bot');

/** Slash commands run the use cases of the dashboard and the player pages. */
export function createDiscordBotActions(deps: {
  dbRead: Database;
  dbWrite: Database;
  roster: RosterService;
  permissions: StaffPermissionService;
  discordRoles: DiscordRoleSyncService;
}): DiscordBotActions {
  const { dbRead, dbWrite, roster, permissions, discordRoles } = deps;
  const audit = createAuditWriter(dbWrite);
  const product = new ProductService({ dbRead, dbWrite }, audit, undefined, loadEnv().FRONTEND_URL, productSources);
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
    async setStaff(editionId, userId, input, actorId) {
      // The command already checked who asks: a server admin may not be staff of the edition.
      const row = await roster.setStaffByUser(editionId, userId, input, actorId, { guarded: true }) as
        { roles?: unknown; active?: boolean } | undefined;
      const roles = Array.isArray(row?.roles) ? row.roles.map(String) : [];
      // As on the website: the Discord roles follow the staff row.
      void discordRoles.syncStaffRoles({ editionId, userId, roles, assign: row?.active !== false });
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
      const updated = await updateEditionStatus(editionRepository(dbRead, dbWrite), audit, editionId, next);
      try {
        await refreshEditionCompetition(createCompetitionStore(dbRead, competitionSources), createCompetitionStore(dbWrite, competitionSources), audit, editionId);
      } catch (error) {
        log.warn('edition.competition_refresh_failed', { editionId, error: String(error) });
      }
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
    joinQualifierLobby: (input) => joinQualifierLobbyMembership({ dbRead, dbWrite }, productSources, input),
    switchQualifierLobby: (input) => switchQualifierLobbyMembership({ dbRead, dbWrite }, productSources, input),
    requestSchedule: (input) => product.createScheduleRequest(input),
    approveSchedule: (requestId) => product.approveScheduleRequest(requestId, {}),
  };
}
