type Row = Record<string, unknown>;
type Params = Record<string, string | undefined>;

/** Query sentinels sent by the dashboard filter dropdowns. */
export const NO_DIVISION = '__none__';
export const FREE_AGENT = '__free_agent__';
export const NO_TIER = '__no_tier__';

const asText = (value: unknown) => String(value ?? '');

function matchesStatus(row: Row, params: Params): boolean {
  return !params.status || asText(row.status) === params.status;
}

function matchesDivision(row: Row, params: Params): boolean {
  if (!params.division) return true;
  if (params.division === NO_DIVISION) return row.division_id == null;
  return asText(row.division_id) === params.division;
}

function matchesTeam(row: Row, params: Params): boolean {
  if (!params.team) return true;
  if (params.team === FREE_AGENT) return row.team_id == null;
  return asText(row.team_id) === params.team;
}

function matchesTier(row: Row, params: Params): boolean {
  if (!params.tier) return true;
  if (params.tier === NO_TIER) return row.tier == null;
  return asText(row.tier) === params.tier;
}

export function playerListFilter(row: Row, params: Params): boolean {
  return matchesStatus(row, params) && matchesDivision(row, params) && matchesTeam(row, params) && matchesTier(row, params);
}

export function teamListFilter(row: Row, params: Params): boolean {
  return matchesStatus(row, params) && matchesDivision(row, params);
}

function rolesOf(row: Row): string[] {
  return Array.isArray(row.roles) ? row.roles.map(String) : [];
}

export function staffListFilter(row: Row, params: Params): boolean {
  const isActive = row.active !== false;
  if (params.status === 'active' && !isActive) return false;
  if (params.status === 'inactive' && isActive) return false;
  return !params.role || rolesOf(row).includes(params.role);
}

export function distinctRoles(rows: readonly Row[]): string[] {
  return [...new Set(rows.flatMap(rolesOf))].sort();
}

/** Adds `team_name` (null for free agents) to each player row. */
export function withTeamName<T extends Row>(
  players: readonly T[],
  teams: readonly Row[],
): Array<T & { team_name: string | null }> {
  const names = new Map(teams.map((team) => [Number(team.id), asText(team.name)]));
  return players.map((player) => ({
    ...player,
    team_name: player.team_id == null ? null : names.get(Number(player.team_id)) ?? null,
  }));
}

/** `?ids=1,2` → numeric-string ids; empty when absent. */
export function parseIdList(raw: string | undefined): string[] {
  return (raw ?? '').split(',').map((id) => id.trim()).filter(Boolean);
}
