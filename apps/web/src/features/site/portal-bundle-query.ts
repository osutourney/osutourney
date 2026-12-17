/** Shared React Query key fragment so portal provider + embeds dedupe to one request. */
export const PORTAL_BUNDLE_QUERY_SOURCES = [
  "rounds",
  "matches",
  "teams",
  "staff",
  "ladder",
  "mappools",
  "lobbies",
] as const
