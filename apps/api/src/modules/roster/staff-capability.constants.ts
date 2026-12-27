export const STAFF_CAPABILITY_KEY = 'staffCapability';
/** Marks a guard whose capability comes from `:role` on the request. */
export const STAFF_LOBBY_ROLE_KEY = 'staffLobbyRoleCapability';

export type StaffAuthorizationCode =
  | 'AUTH_REQUIRED'
  | 'INVALID_ID'
  | 'EDITION_NOT_RESOLVED'
  | 'INSUFFICIENT_CAPABILITY';
