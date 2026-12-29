/** Rows read by anyone: without what only staff write or need about a player or team. */
export function publicRow<Row extends object>(row: Row) {
  const {
    division_assigned_by, division_assigned_at, division_assignment_reason, division_assignment_source,
    profile, timezone, ...rest
  } = row as Row & Record<string, unknown>;
  return rest;
}
