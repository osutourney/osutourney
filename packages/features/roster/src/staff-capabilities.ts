import type { StaffAccess } from '@osutourney/contracts/staff-access';

/**
 * V1 staff roles only. Legacy serialized `tryout_host` values are ignored by
 * `StaffPermissionService`; they no longer map to an actionable staff role.
 */
export enum StaffRole {
  Host = 'host',
  CoHost = 'co_host',
  RegionalHost = 'regional_host',
  Sponsor = 'sponsor',
  Streamer = 'streamer',
  Caster = 'caster',
  Referee = 'referee',
  Screener = 'screener',
  Playtester = 'playtester',
  Replayer = 'replayer',
  Mappooler = 'mappooler',
  Mapper = 'mapper',
  Designer = 'designer',
}

/**
 * V1 capabilities only. A persisted `manageTryouts` grant is ignored by
 * `capabilitiesFromPermissions`; there is no tryout capability to request.
 */
export enum StaffCapability {
  /** Baseline read access for any accepted staff member on an edition dashboard. */
  ReadDashboard = 'readDashboard',
  ManageAll = 'manageAll',
  ManageScreenings = 'manageScreenings',
  ModifyScores = 'modifyScores',
  ModifyLobbies = 'modifyLobbies',
  ModifyBracketNodes = 'modifyBracketNodes',
  ViewHiddenMappools = 'viewHiddenMappools',
  UploadReplays = 'uploadReplays',
  ModifyMappools = 'modifyMappools',
  ModifyOwnMappedBeatmaps = 'modifyOwnMappedBeatmaps',
  JoinLobbyAsStreamer = 'joinLobbyAsStreamer',
  JoinLobbyAsCaster = 'joinLobbyAsCaster',
  JoinLobbyAsReferee = 'joinLobbyAsReferee',
  ManageScopedRoster = 'manageScopedRoster',
  /** Portal theme/blocks only — not match rules or structure. */
  CustomizePortal = 'customizePortal',
}

const ROLE_CAPABILITIES: Record<StaffRole, readonly StaffCapability[]> = {
  [StaffRole.Host]: [StaffCapability.ManageAll],
  [StaffRole.CoHost]: [StaffCapability.ManageAll],
  [StaffRole.RegionalHost]: [
    StaffCapability.ReadDashboard,
    StaffCapability.ManageScopedRoster,
    StaffCapability.ManageScreenings,
  ],
  [StaffRole.Sponsor]: [],
  [StaffRole.Streamer]: [StaffCapability.JoinLobbyAsStreamer],
  [StaffRole.Caster]: [StaffCapability.JoinLobbyAsCaster],
  [StaffRole.Referee]: [
    StaffCapability.JoinLobbyAsReferee,
    StaffCapability.ModifyScores,
    StaffCapability.ModifyLobbies,
    StaffCapability.ModifyBracketNodes,
  ],
  [StaffRole.Screener]: [StaffCapability.ManageScreenings],
  [StaffRole.Playtester]: [StaffCapability.ViewHiddenMappools, StaffCapability.UploadReplays],
  [StaffRole.Replayer]: [StaffCapability.ViewHiddenMappools, StaffCapability.UploadReplays],
  [StaffRole.Mappooler]: [
    StaffCapability.ViewHiddenMappools,
    StaffCapability.ModifyMappools,
  ],
  [StaffRole.Mapper]: [
    StaffCapability.ViewHiddenMappools,
    StaffCapability.ModifyOwnMappedBeatmaps,
  ],
  [StaffRole.Designer]: [StaffCapability.CustomizePortal],
};

const MANAGE_ALL_IMPLIES = Object.values(StaffCapability)
  .filter((capability) => capability !== StaffCapability.ManageAll);

export function capabilitiesForRoles(roles: readonly StaffRole[]): Set<StaffCapability> {
  const capabilities = new Set<StaffCapability>();
  for (const role of roles) {
    capabilities.add(StaffCapability.ReadDashboard);
    for (const capability of ROLE_CAPABILITIES[role] ?? []) {
      capabilities.add(capability);
    }
  }
  if (capabilities.has(StaffCapability.ManageAll)) {
    for (const capability of MANAGE_ALL_IMPLIES) capabilities.add(capability);
  }
  return capabilities;
}

/** Role capabilities plus explicit permission grants, as a serializable list. */
export function staffCapabilityList(
  roles: readonly StaffRole[],
  permissions: readonly unknown[] | null | undefined,
): StaffCapability[] {
  const merged = capabilitiesForRoles(roles);
  for (const capability of capabilitiesFromPermissions(permissions)) merged.add(capability);
  if (merged.has(StaffCapability.ManageAll)) {
    for (const capability of MANAGE_ALL_IMPLIES) merged.add(capability);
  }
  return [...merged];
}

/** Full host access for a Discord guild admin, keeping any scope of an existing staff row. */
export function guildAdminAccess(existing?: StaffAccess | null): StaffAccess {
  return {
    roles: existing?.roles ?? [],
    capabilities: staffCapabilityList([StaffRole.Host], []),
    isGuildAdmin: true,
    scope: existing?.scope ?? { scopeType: null, regionCodes: [], divisionId: null },
  };
}

export function staffHasCapability(
  roles: readonly StaffRole[],
  capability: StaffCapability,
): boolean {
  return capabilitiesForRoles(roles).has(capability);
}

export type JoinableLobbyRole = 'referee' | 'streamer' | 'caster';

const LOBBY_ROLE_CAPABILITIES: Record<JoinableLobbyRole, StaffCapability> = {
  referee: StaffCapability.JoinLobbyAsReferee,
  streamer: StaffCapability.JoinLobbyAsStreamer,
  caster: StaffCapability.JoinLobbyAsCaster,
};

/** Join/leave lobby endpoints must not be gated by generic lobby modification. */
export function lobbyRoleCapability(role: string): StaffCapability | undefined {
  const normalized = role.trim().toLowerCase();
  if (normalized === 'ref' || normalized === 'refs') return LOBBY_ROLE_CAPABILITIES.referee;
  if (normalized === 'stream') return LOBBY_ROLE_CAPABILITIES.streamer;
  return LOBBY_ROLE_CAPABILITIES[normalized as JoinableLobbyRole];
}

export function capabilitiesFromPermissions(
  permissions: readonly unknown[] | null | undefined,
): Set<StaffCapability> {
  const result = new Set<StaffCapability>();
  if (!Array.isArray(permissions)) return result;
  const valid = new Set<string>(Object.values(StaffCapability));
  for (const permission of permissions) {
    if (typeof permission === 'string' && valid.has(permission)) {
      result.add(permission as StaffCapability);
    }
  }
  if (result.has(StaffCapability.ManageAll)) {
    for (const capability of MANAGE_ALL_IMPLIES) result.add(capability);
  }
  return result;
}

/** Capabilities that may only be used against targets inside the staff member's scope. */
const SCOPED_CAPABILITIES = new Set<StaffCapability>([
  StaffCapability.ManageScopedRoster,
  StaffCapability.ManageScreenings,
]);

export function isScopedCapability(capability: StaffCapability): boolean {
  return SCOPED_CAPABILITIES.has(capability);
}
