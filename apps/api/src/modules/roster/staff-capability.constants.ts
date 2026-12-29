export const STAFF_CAPABILITY_KEY = 'staffCapability';
/** Marks a guard whose capability comes from `:role` on the request. */
export const STAFF_LOBBY_ROLE_KEY = 'staffLobbyRoleCapability';

/** The action reaches the whole edition although no path parameter says so. */
export const STAFF_EDITION_WIDE_KEY = 'staffEditionWide';

export type StaffAuthorizationCode =
  | 'AUTH_REQUIRED'
  | 'INVALID_ID'
  | 'EDITION_NOT_RESOLVED'
  | 'INSUFFICIENT_CAPABILITY';
