import type { RosterEffect } from '@osutourney/contracts/outbox';
import { DiscordUnavailableError } from './guild-service.js';
import type { DiscordRoleSync } from './role-sync.js';

/** Carries out on Discord what a change in a roster calls for. */
export async function handleRosterEffect(sync: DiscordRoleSync, event: RosterEffect): Promise<void> {
  switch (event.type) {
    case 'roster.player_registered':
      return sync.syncPlayerRole(event.payload.editionId, event.payload.userId);
    case 'roster.team_joined':
      return sync.assignTeamRoleToUser(event.payload.teamId, event.payload.userId);
    case 'roster.team_created': {
      const { teamId, captainId } = event.payload;
      await sync.ensureTeamRole(teamId);
      if (captainId != null) await sync.assignTeamRoleToUser(teamId, captainId);
      return;
    }
    case 'roster.team_renamed':
      return sync.renameTeamRole(event.payload.teamId, event.payload.name);
    case 'roster.team_deleted':
      return sync.deleteTeamRole(event.payload.teamId, event.payload.settings, event.payload.editionId);
    case 'roster.teams_drafted':
      // One team at a time: Discord limits how fast roles are created.
      let retry: DiscordUnavailableError | undefined;
      for (const teamId of event.payload.teamIds) {
        try {
          await sync.assignTeamRoleToMembers(teamId);
        } catch (error) {
          // The other teams still get theirs; the job runs again for the ones missing.
          if (error instanceof DiscordUnavailableError) retry = error;
          console.warn('Discord role of a drafted team failed', teamId, error);
        }
      }
      if (retry) throw retry;
      return;
    case 'roster.staff_changed':
      return sync.syncStaffRoles(event.payload);
  }
}
