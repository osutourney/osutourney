import {
  StaffCapability,
  type StaffRole,
  staffHasCapability,
} from './staff-capabilities.js';

export type EditionStatus =
  | 'draft' | 'registration' | 'screening' | 'assignment' | 'active' | 'completed' | 'archived' | string;
export type TeamFormationMode = 'players' | 'staff' | string;

export type EditionCapabilities = {
  canRegisterPlayers: boolean;
  canMutateRoster: boolean;
  canManageTeams: boolean;
  teamFormationMode: TeamFormationMode;
};

export function editionCapabilities(
  status: EditionStatus,
  teamFormationMode: TeamFormationMode,
): EditionCapabilities {
  const registering = status === 'registration';
  const mutable = ['registration', 'screening', 'assignment', 'active'].includes(status);
  return {
    canRegisterPlayers: registering,
    canMutateRoster: mutable,
    canManageTeams: mutable,
    teamFormationMode,
  };
}

export const getEditionCapabilities = editionCapabilities;

export function canStaffMutateRoster(
  status: EditionStatus,
  teamFormationMode: TeamFormationMode,
  roles: readonly StaffRole[],
): boolean {
  const edition = editionCapabilities(status, teamFormationMode);
  return edition.canMutateRoster && (
    staffHasCapability(roles, StaffCapability.ManageAll) ||
    staffHasCapability(roles, StaffCapability.ManageScopedRoster)
  );
}
