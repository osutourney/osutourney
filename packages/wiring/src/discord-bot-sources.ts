import { eq } from 'drizzle-orm';
import { createJobRun } from '@osutourney/jobs';
import { appendAuditLog } from '@osutourney/audit';
import { insertTournament, updateTournamentRow } from '@osutourney/tournament';
import { updateTeam } from '@osutourney/roster';
import { updateMappool } from '@osutourney/mappool';
import { updateUser } from '@osutourney/identity';
import { insertLobby, mergeLobbySettingsRow, rescheduleMatchOfLobby, updateLobbyRow } from '@osutourney/competition';
import { isEntitlementActive, readGuildEntitlement } from '@osutourney/billing';
import {
  listBracketNodesByIds, listBracketsOfStages, listEditionLobbiesByTime, listEditionMatchesByTime, listMatchesByIds,
  listRoundsOfStages, readLobby, readMatch,
} from '@osutourney/competition';
import { lobbies, type Database } from '@osutourney/database';
import type { DiscordBotData } from '@osutourney/discord-bot';
import { listEditionPhases, listEditionsOfTournamentIds, readEdition } from '@osutourney/edition';
import { listUsers, readUserByDiscordId } from '@osutourney/identity';
import { listEditionPools, readMappool } from '@osutourney/mappool';
import { readScheduleRequest } from '@osutourney/product';
import {
  listActiveStaffOfEditions, listEditionPlayersById, listEditionTeamsBySeed, listTeamsByIds, readEditionPlayer,
  readPlayer, readTeam,
} from '@osutourney/roster';
import { listDivisionRows, listGuildTournaments, readTournament } from '@osutourney/tournament';

export function discordBotSources(db: Database): DiscordBotData {
  /** The divisions and phases of an edition, and how each one is called. */
  const stages = async (editionId: number) => {
    const [divisions, phases] = await Promise.all([listDivisionRows(db, editionId), listEditionPhases(db, editionId)]);
    const divisionNames = new Map(divisions.map((row) => [row.id, row.name]));
    const phaseNames = new Map(phases.map((row) => [row.id, row.name]));
    return {
      divisionIds: divisions.map((row) => row.id),
      phaseIds: phases.map((row) => row.id),
      scope: (row: { division_id: number | null; phase_id: number | null }) => (
        divisionNames.get(row.division_id ?? 0) ?? phaseNames.get(row.phase_id ?? 0) ?? null
      ),
    };
  };
  return {
    guildTournaments: (guildId) => listGuildTournaments(db, guildId),
    tournament: (id) => readTournament(db, id),
    async guildEditions(guildId) {
      const tournaments = await listGuildTournaments(db, guildId);
      return listEditionsOfTournamentIds(db, tournaments.map((row) => row.id));
    },
    edition: (id) => readEdition(db, id),
    userByDiscordId: (discordId) => readUserByDiscordId(db, discordId),
    users: (ids) => listUsers(db, ids),
    hasActiveDonation: async (guildId) => isEntitlementActive(await readGuildEntitlement(db, guildId)),
    lobby: (id) => readLobby(db, id),
    editionLobbies: (editionId) => listEditionLobbiesByTime(db, editionId),
    match: (id) => readMatch(db, id),
    matches: (ids) => listMatchesByIds(db, ids),
    editionMatches: (editionId) => listEditionMatchesByTime(db, editionId),
    mappool: (id) => readMappool(db, id),
    editionPools: (editionId) => listEditionPools(db, editionId),
    async editionRounds(editionId) {
      const { divisionIds, phaseIds, scope } = await stages(editionId);
      const rows = await listRoundsOfStages(db, divisionIds, phaseIds);
      return rows.map((round) => ({ round, scope: scope(round) }));
    },
    async editionBrackets(editionId) {
      const { divisionIds, phaseIds, scope } = await stages(editionId);
      const rows = await listBracketsOfStages(db, divisionIds, phaseIds);
      return rows.map((bracket) => ({ bracket, scope: scope(bracket) }));
    },
    bracketNode: async (id) => (await listBracketNodesByIds(db, [id]))[0],
    team: (id) => readTeam(db, id),
    teams: (ids) => listTeamsByIds(db, ids),
    editionTeams: (editionId) => listEditionTeamsBySeed(db, editionId),
    player: (id) => readPlayer(db, id),
    editionPlayer: (editionId, userId) => readEditionPlayer(db, editionId, userId),
    editionPlayers: (editionId) => listEditionPlayersById(db, editionId),
    activeStaff: (editionId) => listActiveStaffOfEditions(db, [editionId]),
    scheduleRequest: (id) => readScheduleRequest(db, id),
    appendAuditLog: async (entry) => { await appendAuditLog(db, entry); },
    createJobRun: async (values) => (await createJobRun(db, values))[0],
    unlinkDiscord: async (userId) => { await updateUser(db, userId, { discordId: null }); },
    createTournament: async (values) => (await insertTournament(db, values).returning())[0],
    updateTournament: async (id, values) => (await updateTournamentRow(db, id, values).returning())[0],
    saveTeamSettings: async (teamId, settings) => { await updateTeam(db, teamId, { settings }); },
    publishMappool: async (id) => (
      await updateMappool(db, id, { status: 'published', published: true }).returning()
    )[0],
    createLobby: async (values) => (await insertLobby(db, values).returning())[0],
    async scheduleLobby(id, at, reopen) {
      const values = { scheduledAt: at, ...(reopen ? { status: 'scheduled' } : {}) };
      const [lobby] = await updateLobbyRow(db, id, values).returning();
      await rescheduleMatchOfLobby(db, id, at);
      return lobby;
    },
    changeLobbySettings: (id, change) => db.transaction(async (tx) => {
      const [lobby] = await tx.select({ settings: lobbies.settings }).from(lobbies).where(eq(lobbies.id, id)).for('update');
      if (!lobby) return undefined;
      const [saved] = await mergeLobbySettingsRow(tx, id, change(lobby.settings)).returning();
      return saved;
    }),
    mergeLobbySettings: async (id, values, columns = {}) => (
      await mergeLobbySettingsRow(db, id, values, columns).returning()
    )[0],
  };
}
