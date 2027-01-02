import type { FollowTarget } from "@osutourney/contracts/community"

/** Site actions that follow something; `value` is its id. */
export const FOLLOW_ACTIONS: Record<string, FollowTarget["type"] | undefined> = {
  "event.follow": "event",
  "match.follow": "match",
}
