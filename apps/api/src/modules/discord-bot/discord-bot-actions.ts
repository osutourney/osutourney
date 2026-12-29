import { loadEnv } from '@osutourney/config';
import { createAuditWriter } from '@osutourney/audit';
import {
  advanceNodeWithResult, DrizzleBracketRepository, DrizzleCompetitionRepository, forfeitLobby, refreshEditionCompetition,
  createCompetitionStore,
} from '@osutourney/competition';
import { createEditionSchema, updateEditionStatusSchema } from '@osutourney/contracts';
import type { Database } from '@osutourney/database';
import type { DiscordBotActions } from '@osutourney/discord-bot';
import { createEditionWithDefaults } from '../edition/create-edition-with-defaults.js';
import { DrizzleEditionRepository, updateEditionStatus } from '@osutourney/edition';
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
}): DiscordBotActions {
  const { dbRead, dbWrite, roster, permissions } = deps;
  const audit = createAuditWriter(dbWrite);
  const product = new ProductService({ dbRead, dbWrite }, audit, undefined, loadEnv().FRONTEND_URL);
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
      return roster.setStaffByUser(editionId, userId, input, actorId, { guarded: true });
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
      const updated = await updateEditionStatus(new DrizzleEditionRepository(dbRead, dbWrite), audit, editionId, next);
      try {
        await refreshEditionCompetition(createCompetitionStore(dbRead), createCompetitionStore(dbWrite), audit, editionId);
      } catch (error) {
        log.warn('edition.competition_refresh_failed', { editionId, error: String(error) });
      }
      return updated;
    },
    advanceNode: (nodeId, winnerTeamId, actorId) =>
      advanceNodeWithResult(
        new DrizzleCompetitionRepository(dbRead, dbWrite), new DrizzleBracketRepository(dbRead, dbWrite),
        audit, nodeId, winnerTeamId, String(actorId),
      ),
    forfeitLobby: (lobbyId, winnerTeamId, actorId) =>
      forfeitLobby(
        new DrizzleCompetitionRepository(dbRead, dbWrite), audit, lobbyId, { winner_team_id: winnerTeamId },
        String(actorId), new DrizzleBracketRepository(dbRead, dbWrite),
      ),
    requestSchedule: (input) => product.createScheduleRequest(input),
    approveSchedule: (requestId) => product.approveScheduleRequest(requestId, {}),
  };
}
