import { createAuditWriter } from '@osutourney/audit';
import { deleteDivisionPlay, listDivisionBracketData } from '@osutourney/competition';
import { patchedEditionSettings, readEditionSettings } from '@osutourney/contracts/stored-edition-settings';
import type { Database } from '@osutourney/database';
import {
  listOpenEditionIds, mergeEditionSettings, readEditionWithTournament, transitionEditionStatus,
} from '@osutourney/edition';
import {
  countInDivision, countPendingAppeals, isDivisionTeam, listEditionPlayerRows, listEditionScreeningStates,
  listEditionTeamRows, listPlayersOfTeams, moveDivisionRoster, updatePlayer, updatePlayersOfTeam, updateTeam,
} from '@osutourney/roster';
import { resolveEditionModules } from '@osutourney/rules/edition-modules';
import {
  assignToSingleDivision, createDivisionAssignmentRepository, readTournament,
  type AssignmentSources, type DivisionModeSources,
} from '@osutourney/tournament';

export function assignmentRepository(dbRead: Database, dbWrite: Database) {
  const sources: AssignmentSources = {
    edition: async (editionId) => (await readEditionWithTournament(dbRead, editionId, readTournament))?.edition,
    players: (editionId, unassignedOnly) => listEditionPlayerRows(dbRead, editionId, unassignedOnly),
    playersOfTeams: (editionId, teamIds) => listPlayersOfTeams(dbRead, editionId, teamIds),
    teams: (editionId, unassignedOnly) => listEditionTeamRows(dbRead, editionId, unassignedOnly),
    screenings: (editionId) => listEditionScreeningStates(dbRead, editionId),
    isDivisionTeam: (editionId, divisionId, teamId) => isDivisionTeam(dbRead, editionId, divisionId, teamId),
    countAssigned: (divisionId, type) => countInDivision(dbRead, divisionId, type),
    countPendingAppeals: (editionId) => countPendingAppeals(dbWrite, editionId),
    bracketData: (divisionId) => listDivisionBracketData(dbRead, divisionId) as ReturnType<AssignmentSources['bracketData']>,
    assignPlayer: async (playerId, values) => { await updatePlayer(dbWrite, playerId, values); },
    assignTeam: async (teamId, values) => {
      await dbWrite.transaction(async (tx) => {
        await updateTeam(tx, teamId, values);
        await updatePlayersOfTeam(tx, teamId, values);
      });
    },
    setEditionStatus: async (editionId, status, extra) => {
      await transitionEditionStatus(dbWrite, editionId, status, extra);
    },
  };
  return createDivisionAssignmentRepository(dbRead, dbWrite, sources);
}

/** Read from the primary: the mode may have just changed. */
export async function isSingleDivisionEdition(db: Database, editionId: number): Promise<boolean> {
  const found = await readEditionWithTournament(db, editionId, readTournament);
  if (!found) return false;
  return !resolveEditionModules({
    settings: found.edition.settings,
    tournament: { settings: found.tournamentSettings },
  }).multiDivision;
}

export function divisionModeSources(dbWrite: Database): DivisionModeSources {
  return {
    editionStatus: async (editionId) =>
      (await readEditionWithTournament(dbWrite, editionId, readTournament))?.edition.status,
    moveRoster: (editionId, fromIds, toId) =>
      dbWrite.transaction((tx) => moveDivisionRoster(tx, editionId, fromIds, toId)),
    deleteDivisionPlay: (divisionIds) => dbWrite.transaction((tx) => deleteDivisionPlay(tx, divisionIds)),
    setMultiDivision: async (editionId, multiDivision) => {
      const found = await readEditionWithTournament(dbWrite, editionId, readTournament);
      if (!found) return;
      const settings = readEditionSettings(found.edition.settings);
      const { modules, modulesSnapshot } = patchedEditionSettings(found.edition.settings, {}) as {
        modules?: Record<string, unknown>; modulesSnapshot?: Record<string, unknown>;
      };
      await mergeEditionSettings(dbWrite, editionId, {
        modules: { ...modules, multiDivision },
        ...(settings.modulesSnapshot ? { modulesSnapshot: { ...modulesSnapshot, multiDivision } } : {}),
      });
    },
  };
}

/** Scheduled pass: in editions with one division, whoever was accepted since the last one joins it. */
export async function runSingleDivisionAssignment(
  dbRead: Database,
  dbWrite: Database,
  onError: (editionId: number, error: unknown) => void,
) {
  const repo = assignmentRepository(dbRead, dbWrite);
  const audit = createAuditWriter(dbWrite);
  for (const editionId of await listOpenEditionIds(dbRead)) {
    try {
      if (await isSingleDivisionEdition(dbRead, editionId)) await assignToSingleDivision(repo, audit, editionId);
    } catch (error) {
      onError(editionId, error);
    }
  }
}
