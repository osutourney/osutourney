export type EditionStatus =
  | 'draft' | 'registration' | 'screening' | 'assignment' | 'active' | 'completed' | 'archived';

/** V1 flow. Screening and assignment are explicit, host-controlled gates. */
const transitions: Record<EditionStatus, EditionStatus[]> = {
  draft: ['registration', 'archived'],
  registration: ['draft', 'screening', 'archived'],
  screening: ['registration', 'assignment', 'archived'],
  assignment: ['screening', 'active', 'archived'],
  active: ['completed', 'archived'],
  completed: ['archived'],
  archived: [],
};

export function canTransitionEditionStatus(from: EditionStatus, to: EditionStatus): boolean {
  if (from === to) return true;
  return transitions[from]?.includes(to) ?? false;
}
