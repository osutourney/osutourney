export const EDITION_STATUSES = [
  "draft",
  "registration",
  "screening",
  "assignment",
  "active",
  "completed",
  "archived",
] as const

export type EditionStatus = (typeof EDITION_STATUSES)[number]

/** Transitions the API accepts from each status. */
const NEXT_EDITION_STATUSES: Record<EditionStatus, readonly EditionStatus[]> = {
  draft: ["registration", "archived"],
  registration: ["draft", "screening", "archived"],
  screening: ["registration", "assignment", "archived"],
  assignment: ["screening", "active", "archived"],
  active: ["completed", "archived"],
  completed: ["archived"],
  archived: [],
}

export function isEditionStatus(value: string): value is EditionStatus {
  return (EDITION_STATUSES as readonly string[]).includes(value)
}

/** The current status first, then every status it can move to. */
export function selectableEditionStatuses(current: string): EditionStatus[] {
  if (!isEditionStatus(current)) return [...EDITION_STATUSES]
  return [current, ...NEXT_EDITION_STATUSES[current]]
}

/** Going back, completing or archiving changes what players and staff can do. */
export function editionStatusNeedsConfirm(from: string, to: string): boolean {
  if (!isEditionStatus(from) || !isEditionStatus(to)) return true
  if (to === "completed" || to === "archived") return true
  return EDITION_STATUSES.indexOf(to) < EDITION_STATUSES.indexOf(from)
}

/** What players and the public see: four stages instead of every internal step. */
export function editionPhase(status: string) {
  if (status === "screening" || status === "assignment") return "closing"
  if (status === "registration" || status === "active") return status
  if (status === "completed" || status === "archived") return status
  return "preparation"
}
