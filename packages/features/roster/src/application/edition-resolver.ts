import type { RosterStore } from '../stores.js';
import { parseEntityId } from '@osutourney/contracts/ids';
import type { StaffScopeTarget } from '../domain/staff-scope.js';

/** Resource types whose owning edition can be resolved from the database. */
export type EditionResourceKind =
  | 'edition'
  | 'player'
  | 'team'
  | 'staffMember'
  | 'screening'
  | 'invite'
  | 'lobby'
  | 'match'
  | 'round'
  | 'bracket'
  | 'node'
  | 'mappool'
  | 'beatmap'
  | 'matchScore'
  | 'release'
  | 'phase'
  | 'eligibilityPolicy'
  | 'compositionTemplate'
  | 'teamSheet'
  | 'workspace'
  | 'availability'
  | 'scheduleRequest'
  | 'division'
  | 'tournament'
  | 'guild';

export type RequestLike = {
  params?: Record<string, unknown> | null;
  body?: Record<string, unknown> | null;
  query?: Record<string, unknown> | null;
  route?: { path?: string } | null;
};

/** Guild ids are Discord snowflakes kept as strings; all other ids are numeric. */
export type ResourceRef = { kind: EditionResourceKind; id: number | string };

const PARAM_KINDS: Record<string, EditionResourceKind> = {
  playerId: 'player',
  player_id: 'player',
  teamId: 'team',
  team_id: 'team',
  staffMemberId: 'staffMember',
  staff_member_id: 'staffMember',
  screeningId: 'screening',
  screening_id: 'screening',
  inviteId: 'invite',
  invite_id: 'invite',
  lobbyId: 'lobby',
  lobby_id: 'lobby',
  matchId: 'match',
  match_id: 'match',
  roundId: 'round',
  round_id: 'round',
  bracketId: 'bracket',
  bracket_id: 'bracket',
  nodeId: 'node',
  node_id: 'node',
  bracketNodeId: 'node',
  bracket_node_id: 'node',
  mappoolId: 'mappool',
  mappool_id: 'mappool',
  beatmapId: 'beatmap',
  beatmap_id: 'beatmap',
  matchScoreId: 'matchScore',
  match_score_id: 'matchScore',
  releaseId: 'release',
  release_id: 'release',
  phaseId: 'phase',
  phase_id: 'phase',
  divisionId: 'division',
  division_id: 'division',
  tournamentId: 'tournament',
  tournament_id: 'tournament',
  guildId: 'guild',
  guild_id: 'guild',
  teamSheetId: 'teamSheet',
  team_sheet_id: 'teamSheet',
  workspaceId: 'workspace',
  availabilityId: 'availability',
  scheduleRequestId: 'scheduleRequest',
};

/** Paths whose `:id` is external or otherwise not an edition-owned resource. */
const NON_EDITION_ROUTE_PATTERNS = [
  /(?:^|\/)mappools\/osu\/beatmaps(?:\/|$)/,
];

/** Generic `:id` segments are classified by the Nest route path, never by the value alone. */
const ROUTE_KINDS: Array<{ pattern: RegExp; kind: EditionResourceKind }> = [
  { pattern: /(?:^|\/)staff-members(?:\/|$)/, kind: 'staffMember' },
  { pattern: /(?:^|\/)team-invites(?:\/|$)/, kind: 'invite' },
  { pattern: /(?:^|\/)screenings(?:\/|$)/, kind: 'screening' },
  { pattern: /(?:^|\/)players(?:\/|$)/, kind: 'player' },
  { pattern: /(?:^|\/)teams(?:\/|$)/, kind: 'team' },
  { pattern: /(?:^|\/)bracket-nodes(?:\/|$)/, kind: 'node' },
  { pattern: /(?:^|\/)brackets(?:\/|$)/, kind: 'bracket' },
  { pattern: /(?:^|\/)rounds(?:\/|$)/, kind: 'round' },
  { pattern: /(?:^|\/)lobbies(?:\/|$)/, kind: 'lobby' },
  { pattern: /(?:^|\/)matches(?:\/|$)/, kind: 'match' },
  { pattern: /(?:^|\/)player-scores(?:\/|$)/, kind: 'matchScore' },
  { pattern: /(?:^|\/)referee-releases(?:\/|$)/, kind: 'release' },
  { pattern: /(?:^|\/)phases(?:\/|$)/, kind: 'phase' },
  { pattern: /(?:^|\/)eligibility-policies(?:\/|$)/, kind: 'eligibilityPolicy' },
  { pattern: /(?:^|\/)composition-templates(?:\/|$)/, kind: 'compositionTemplate' },
  // Nested division routes carry an explicit edition/tournament id plus a generic division id.
  { pattern: /(?:^|\/)divisions\/by-edition(?:\/|$)/, kind: 'edition' },
  { pattern: /(?:^|\/)divisions\/by-tournament(?:\/|$)/, kind: 'tournament' },
  { pattern: /(?:^|\/)editions\/[^/]+\/divisions\/[^/]+(?:\/|$)/, kind: 'division' },
  { pattern: /(?:^|\/)editions(?:\/|$)/, kind: 'edition' },
  { pattern: /(?:^|\/)tournaments(?:\/|$)/, kind: 'tournament' },
  { pattern: /(?:^|\/)divisions(?:\/|$)/, kind: 'division' },
  { pattern: /(?:^|\/)guilds(?:\/|$)/, kind: 'guild' },
  { pattern: /(?:^|\/)stats\/mappools(?:\/|$)/, kind: 'mappool' },
  { pattern: /(?:^|\/)mappools\/beatmaps(?:\/|$)/, kind: 'beatmap' },
  { pattern: /(?:^|\/)mappools(?:\/|$)/, kind: 'mappool' },
  { pattern: /(?:^|\/)team-sheets(?:\/|$)/, kind: 'teamSheet' },
  { pattern: /(?:^|\/)team-workspaces(?:\/|$)/, kind: 'workspace' },
  { pattern: /(?:^|\/)availability(?:\/|$)/, kind: 'availability' },
  { pattern: /(?:^|\/)schedule-requests(?:\/|$)/, kind: 'scheduleRequest' },
];

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function stringOrNumber(value: unknown): string | number | undefined {
  if (typeof value === 'string' || typeof value === 'number') return value;
  return undefined;
}

/**
 * Resolve the edition reference from explicit keys only — generic `id` is never
 * treated as an edition id. Conflicting values from params/body/query are
 * rejected instead of letting one source silently shadow another.
 */
export function explicitEditionRef(request: RequestLike): {
  provided: boolean;
  invalid: boolean;
  editionId?: number;
} {
  const found: number[] = [];
  let provided = false;
  for (const source of [request.params, request.body, request.query]) {
    if (!source) continue;
    for (const key of ['edition_id', 'editionId']) {
      if (!(key in source)) continue;
      provided = true;
      const raw = stringOrNumber(source[key]);
      const editionId = raw == null ? null : parseEntityId(raw);
      if (!editionId) return { provided: true, invalid: true };
      found.push(editionId);
    }
  }
  if (!provided) return { provided: false, invalid: false };
  const [first, ...rest] = found;
  if (rest.some((id) => id !== first)) return { provided: true, invalid: true };
  return { provided: true, invalid: false, editionId: first };
}

export function resourceKindFromRoute(routePath: string | undefined): EditionResourceKind | undefined {
  if (!routePath) return undefined;
  const normalized = routePath.replace(/^\//, '');
  if (NON_EDITION_ROUTE_PATTERNS.some((pattern) => pattern.test(normalized))) return undefined;
  return ROUTE_KINDS.find(({ pattern }) => pattern.test(normalized))?.kind;
}

function resourceId(
  kind: EditionResourceKind,
  key: string,
  raw: string | number | undefined,
): ResourceRef['id'] | null {
  if (kind === 'guild' || key === 'guildId' || key === 'guild_id') {
    const guildId = typeof raw === 'string' ? raw.trim() : String(raw ?? '');
    return guildId || null;
  }
  return raw == null ? null : parseEntityId(raw);
}

/** Find the resource id in params, then body, then query. Explicit edition keys are ignored. */
export function resourceRefFromRequest(request: RequestLike): {
  ref?: ResourceRef;
  invalid: boolean;
} {
  const routeKind = resourceKindFromRoute(request.route?.path);
  const params = asRecord(request.params);
  if (params) {
    if (routeKind && 'id' in params) {
      const id = resourceId(routeKind, 'id', stringOrNumber(params.id));
      return id == null ? { invalid: true } : { ref: { kind: routeKind, id }, invalid: false };
    }
    // Nest uses `:editionId` on /editions/... routes (not generic `:id`).
    if (routeKind === 'edition') {
      const raw = stringOrNumber(params.editionId ?? params.edition_id);
      if (raw != null) {
        const id = resourceId('edition', 'editionId', raw);
        return id == null ? { invalid: true } : { ref: { kind: 'edition', id }, invalid: false };
      }
    }
    for (const [key, kind] of Object.entries(PARAM_KINDS)) {
      if (!(key in params)) continue;
      const id = resourceId(kind, key, stringOrNumber(params[key]));
      return id == null ? { invalid: true } : { ref: { kind, id }, invalid: false };
    }
  }
  for (const source of [request.body, request.query]) {
    const record = asRecord(source);
    if (!record) continue;
    for (const [key, kind] of Object.entries(PARAM_KINDS)) {
      if (!(key in record)) continue;
      const id = resourceId(kind, key, stringOrNumber(record[key]));
      return id == null ? { invalid: true } : { ref: { kind, id }, invalid: false };
    }
  }
  return { invalid: false };
}

/** Ids a body carries under a name of their own: they must belong to the same edition too. */
const REFERENCE_KINDS: Record<string, EditionResourceKind> = {
  next_node_id: 'node',
  loser_next_node_id: 'node',
  winner_team_id: 'team',
  home_team_id: 'team',
  away_team_id: 'team',
  red_team_id: 'team',
  blue_team_id: 'team',
};

/** Free-form objects of a body that the domain later reads ids from. */
const NESTED_CONTAINERS = ['settings', 'state'];

function referencedIn(record: Record<string, unknown>, kinds: Record<string, EditionResourceKind>): ResourceRef[] {
  return Object.entries(kinds).flatMap(([key, kind]) => {
    const id = resourceId(kind, key, stringOrNumber(record[key]));
    return id == null ? [] : [{ kind, id }];
  });
}

function nestedRefs(body: Record<string, unknown>): ResourceRef[] {
  return NESTED_CONTAINERS.flatMap((container) => {
    const record = asRecord(body[container]);
    if (!record) return [];
    const teamIds = Array.isArray(record.team_ids) ? record.team_ids : [];
    return [
      ...referencedIn(record, { ...REFERENCE_KINDS, team_id: 'team', bracket_node_id: 'node' }),
      ...teamIds.flatMap((raw) => referencedIn({ team_id: raw }, { team_id: 'team' })),
    ];
  });
}

/** Every id the request names, in its path, body and query. */
export function namedResources(request: RequestLike): ResourceRef[] {
  const refs: ResourceRef[] = [];
  for (const source of [request.params, request.body, request.query]) {
    const record = asRecord(source);
    if (record) refs.push(...referencedIn(record, PARAM_KINDS));
  }
  const body = asRecord(request.body);
  if (body) refs.push(...referencedIn(body, REFERENCE_KINDS), ...nestedRefs(body));
  return refs;
}

/** Resources roster does not own. */
export type ForeignResourceKind = Exclude<
  EditionResourceKind,
  'edition' | 'player' | 'team' | 'staffMember' | 'screening' | 'invite' | 'tournament' | 'guild'
>;

/** What a resource hangs from: its owner answers with whichever of these it stores. */
export type ResourceParent = {
  editionId?: number | null;
  teamId?: number | null;
  divisionId?: number | null;
  phaseId?: number | null;
};

/** Who runs a tournament: its owner, and the admins of the server it works in. */
export type TournamentHost = { tournamentId: number; guildId: string | null; ownerUserId: number | null };

/** What the resolver asks the modules that own editions and what hangs from them. */
export type EditionSources = {
  locate(kind: ForeignResourceKind, id: number): Promise<ResourceParent | undefined>;
  editionOfDivision(divisionId: number): Promise<number | null>;
  editionOfPhase(phaseId: number): Promise<number | null>;
  editionExists(editionId: number): Promise<boolean>;
  /** The newest edition of a tournament or of a server, optionally only among these ids. */
  latestEdition(scope: { tournamentId: number } | { guildId: string }, among?: number[]): Promise<number | null>;
  hostOfEdition(editionId: number): Promise<TournamentHost | null>;
  /** Server and owner of a tournament; `null` when it does not exist. */
  hostOfTournament(tournamentId: number): Promise<Omit<TournamentHost, 'tournamentId'> | null>;
};

const hostScope = (host: { guildId: string | null; ownerUserId: number | null } | null) => ({
  hostGuildId: host?.guildId ?? null,
  hostOwnerId: host?.ownerUserId ?? null,
});

/**
 * Maps a resource id to the edition that owns it. Uses the read replica only.
 * Returns `null` when the id does not exist or no owner can be determined.
 */
export class EditionResolverService {
  constructor(private readonly store: RosterStore, private readonly sources: EditionSources) {}

  async resolveResource(kind: EditionResourceKind, rawId: number | string): Promise<number | null> {
    if (kind === 'guild') return this.sources.latestEdition({ guildId: String(rawId) });
    const id = typeof rawId === 'number' ? rawId : parseEntityId(rawId);
    if (!id) return null;
    switch (kind) {
      case 'edition':
        return await this.sources.editionExists(id) ? id : null;
      case 'tournament':
        return this.sources.latestEdition({ tournamentId: id });
      case 'player':
      case 'team':
      case 'staffMember':
      case 'screening':
      case 'invite':
        return this.store.lookup.editionOf(kind, id);
      default:
        return this.editionOfParent(await this.sources.locate(kind, id));
    }
  }

  private async editionOfParent(parent: ResourceParent | undefined): Promise<number | null> {
    if (!parent) return null;
    if (parent.editionId != null) return parent.editionId;
    if (parent.teamId != null) return this.store.lookup.editionOf('team', parent.teamId);
    // V1 rounds and brackets hang from divisions; legacy rows still use phases.
    const viaDivision = parent.divisionId == null ? null : await this.sources.editionOfDivision(parent.divisionId);
    if (viaDivision != null) return viaDivision;
    return parent.phaseId == null ? null : this.sources.editionOfPhase(parent.phaseId);
  }

  /** Latest edition of a tournament or guild where the user is active staff. */
  async resolveStaffEdition(kind: 'tournament' | 'guild', rawId: number | string, userId: number): Promise<number | null> {
    const tournamentId = kind === 'tournament' ? parseEntityId(rawId) : null;
    if (kind === 'tournament' && !tournamentId) return null;
    const staffed = await this.store.lookup.staffEditionsOf(userId);
    if (!staffed.length) return null;
    return this.sources.latestEdition(
      tournamentId ? { tournamentId } : { guildId: String(rawId) },
      staffed,
    );
  }

  /** Tournament + host guild for an edition (API key scope checks). */
  async resolveTournamentGuild(editionId: number | string): Promise<TournamentHost | null> {
    const id = typeof editionId === 'number' ? editionId : parseEntityId(editionId);
    return id ? this.sources.hostOfEdition(id) : null;
  }

  /** Country/region/division/guild context for scoped staff capability checks. */
  async resolveScopeTarget(kind: EditionResourceKind, rawId: number | string): Promise<StaffScopeTarget> {
    const id = typeof rawId === 'number' ? rawId : parseEntityId(rawId);
    if (kind === 'guild') return { hostGuildId: String(rawId) };
    if (!id) return {};
    if (kind === 'division') return { divisionId: String(id) };
    if (kind === 'player') {
      const row = await this.store.lookup.playerScope(id);
      if (!row) return {};
      return {
        countryCode: row.country,
        regionCode: row.country,
        divisionId: row.divisionId == null ? null : String(row.divisionId),
      };
    }
    if (kind === 'team') {
      const divisionId = await this.store.lookup.teamDivision(id);
      return { divisionId: divisionId == null ? null : String(divisionId) };
    }
    if (kind === 'tournament') {
      const editionId = await this.resolveResource(kind, id);
      // Tournament may exist before its first edition (create/list bootstrap).
      return hostScope(editionId
        ? await this.sources.hostOfEdition(editionId)
        : await this.sources.hostOfTournament(id));
    }
    if (kind === 'edition' || kind === 'lobby' || kind === 'match') {
      const editionId = await this.resolveResource(kind, id);
      if (!editionId) return {};
      return hostScope(await this.sources.hostOfEdition(editionId));
    }
    return {};
  }
}
