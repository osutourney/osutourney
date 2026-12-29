import { Injectable } from '@nestjs/common';
import { DiscordRoleSyncService } from './discord-role-sync.service.js';

/** A row as the roster service returns it after writing a staff member. */
export type StaffRow = { edition_id?: number; user_id?: number; roles?: string[]; active?: boolean } | null | undefined;

/**
 * What follows a change in a roster. Controllers say what happened; only this decides what it
 * triggers. Nothing here is awaited by the request.
 */
@Injectable()
export class RosterObserver {
  constructor(private readonly discordRoles: DiscordRoleSyncService) {}

  playerRegistered(editionId: number, userId: number) {
    void this.discordRoles.syncPlayerRole(editionId, userId);
  }

  teamJoined(teamId: number, userId: number) {
    void this.discordRoles.assignTeamRoleToUser(teamId, userId);
  }

  teamCreated(teamId: number, captainId: number | null | undefined) {
    void this.discordRoles.ensureTeamRole(teamId).then(async () => {
      if (captainId != null) await this.discordRoles.assignTeamRoleToUser(teamId, captainId);
    });
  }

  teamRenamed(teamId: number, name: string) {
    void this.discordRoles.renameTeamRole(teamId, name);
  }

  teamDeleted(teamId: number, before: { settings?: unknown; edition_id?: number | null }) {
    void this.discordRoles.deleteTeamRole(teamId, before.settings, before.edition_id ?? null);
  }

  /** `assign` defaults to the row being active. */
  staffChanged(row: StaffRow, assign = row?.active !== false) {
    if (row?.edition_id == null || row.user_id == null) return;
    void this.discordRoles.syncStaffRoles({
      editionId: Number(row.edition_id),
      userId: Number(row.user_id),
      roles: Array.isArray(row.roles) ? row.roles.map(String) : [],
      assign,
    });
  }
}
