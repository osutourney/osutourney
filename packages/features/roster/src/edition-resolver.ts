import { parseEntityId } from '@osutourney/contracts';
import {
  beatmaps,
  bracketNodes,
  brackets,
  compositionTemplates,
  divisions,
  editions,
  eligibilityPolicies,
  lobbies,
  matchScores,
  matches,
  mappools,
  phases,
  players,
  refereeReleases,
  revealSlides,
  reveals,
  rounds,
  scheduleRequests,
  screenings,
  staffMembers,
  teamInvites,
  teamSheets,
  teamWorkspaces,
  teams,
  tournaments,
  userAvailabilities,
  type DbPair,
} from '@osutourney/database';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { StaffScopeTarget } from './staff-scope.js';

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
  | 'reveal'
  | 'revealSlide'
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
  revealId: 'reveal',
  reveal_id: 'reveal',
  slideId: 'revealSlide',
  slide_id: 'revealSlide',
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
  /(?:^|\/)site\/reveals\/present(?:\/|$)/,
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
  { pattern: /(?:^|\/)reveals(?:\/|$)/, kind: 'reveal' },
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

/**
 * Maps a resource id to the edition that owns it. Uses the read replica only.
 * Returns `null` when the id does not exist or no owner can be determined.
 */
export class EditionResolverService {
  constructor(private readonly db: DbPair) {}

  async resolveResource(kind: EditionResourceKind, rawId: number | string): Promise<number | null> {
    const parsedId = typeof rawId === 'number' ? rawId : parseEntityId(rawId);
    if (kind !== 'guild' && !parsedId) return null;
    // Guild ids are strings and only used by the guild branch below.
    const id = parsedId ?? 0;
    const db = this.db.dbRead;
    switch (kind) {
      case 'edition': {
        const [row] = await db.select({ edition_id: editions.id }).from(editions)
          .where(eq(editions.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'player': {
        const [row] = await db.select({ edition_id: players.edition_id }).from(players)
          .where(eq(players.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'team': {
        const [row] = await db.select({ edition_id: teams.edition_id }).from(teams)
          .where(eq(teams.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'staffMember': {
        const [row] = await db.select({ edition_id: staffMembers.edition_id }).from(staffMembers)
          .where(eq(staffMembers.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'screening': {
        const [row] = await db.select({ edition_id: screenings.edition_id }).from(screenings)
          .where(eq(screenings.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'invite': {
        const [row] = await db.select({ edition_id: teams.edition_id })
          .from(teamInvites)
          .innerJoin(teams, eq(teamInvites.team_id, teams.id))
          .where(eq(teamInvites.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'lobby': {
        const [row] = await db.select({ edition_id: lobbies.edition_id }).from(lobbies)
          .where(eq(lobbies.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'match': {
        const [row] = await db.select({ edition_id: matches.edition_id }).from(matches)
          .where(eq(matches.id, id)).limit(1);
        if (row) return row.edition_id;
        const [viaLobby] = await db.select({ edition_id: lobbies.edition_id })
          .from(lobbies)
          .innerJoin(matches, eq(matches.lobby_id, lobbies.id))
          .where(eq(matches.id, id)).limit(1);
        return viaLobby?.edition_id ?? null;
      }
      case 'round': {
        // V1 rounds hang from divisions; legacy rows still use phases.
        const [row] = await db.select({
          edition_id: sql<number | null>`coalesce(${divisions.edition_id}, ${phases.edition_id})`,
        })
          .from(rounds)
          .leftJoin(divisions, eq(rounds.division_id, divisions.id))
          .leftJoin(phases, eq(rounds.phase_id, phases.id))
          .where(eq(rounds.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'bracket': {
        const [row] = await db.select({
          edition_id: sql<number | null>`coalesce(${divisions.edition_id}, ${phases.edition_id})`,
        })
          .from(brackets)
          .leftJoin(divisions, eq(brackets.division_id, divisions.id))
          .leftJoin(phases, eq(brackets.phase_id, phases.id))
          .where(eq(brackets.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'node': {
        const [row] = await db.select({
          edition_id: sql<number | null>`coalesce(${divisions.edition_id}, ${phases.edition_id})`,
        })
          .from(bracketNodes)
          .innerJoin(brackets, eq(bracketNodes.bracket_id, brackets.id))
          .leftJoin(divisions, eq(brackets.division_id, divisions.id))
          .leftJoin(phases, eq(brackets.phase_id, phases.id))
          .where(eq(bracketNodes.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'mappool': {
        const [row] = await db.select({ edition_id: mappools.edition_id }).from(mappools)
          .where(eq(mappools.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'beatmap': {
        const [row] = await db.select({ edition_id: mappools.edition_id })
          .from(beatmaps)
          .innerJoin(mappools, eq(beatmaps.mappool_id, mappools.id))
          .where(eq(beatmaps.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'matchScore': {
        const [row] = await db.select({ edition_id: matches.edition_id })
          .from(matchScores)
          .innerJoin(matches, eq(matchScores.match_id, matches.id))
          .where(eq(matchScores.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'release': {
        const [row] = await db.select({ edition_id: matches.edition_id })
          .from(refereeReleases)
          .innerJoin(matches, eq(refereeReleases.match_id, matches.id))
          .where(eq(refereeReleases.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'phase': {
        const [row] = await db.select({ edition_id: phases.edition_id }).from(phases)
          .where(eq(phases.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'eligibilityPolicy': {
        const [row] = await db.select({ edition_id: eligibilityPolicies.edition_id })
          .from(eligibilityPolicies).where(eq(eligibilityPolicies.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'compositionTemplate': {
        const [row] = await db.select({ edition_id: compositionTemplates.edition_id })
          .from(compositionTemplates).where(eq(compositionTemplates.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'reveal': {
        const [row] = await db.select({ edition_id: reveals.edition_id }).from(reveals)
          .where(eq(reveals.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'revealSlide': {
        const [row] = await db.select({ edition_id: reveals.edition_id })
          .from(revealSlides)
          .innerJoin(reveals, eq(revealSlides.reveal_id, reveals.id))
          .where(eq(revealSlides.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'teamSheet': {
        const [row] = await db.select({ edition_id: teams.edition_id })
          .from(teamSheets)
          .innerJoin(teams, eq(teamSheets.team_id, teams.id))
          .where(eq(teamSheets.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'workspace': {
        const [row] = await db.select({ edition_id: teams.edition_id })
          .from(teamWorkspaces)
          .innerJoin(teams, eq(teamWorkspaces.team_id, teams.id))
          .where(eq(teamWorkspaces.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'availability': {
        const [row] = await db.select({ edition_id: userAvailabilities.edition_id })
          .from(userAvailabilities).where(eq(userAvailabilities.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'scheduleRequest': {
        const [row] = await db.select({ edition_id: scheduleRequests.edition_id })
          .from(scheduleRequests).where(eq(scheduleRequests.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'division': {
        const [row] = await db.select({ edition_id: divisions.edition_id })
          .from(divisions).where(eq(divisions.id, id)).limit(1);
        return row?.edition_id ?? null;
      }
      case 'tournament': {
        const [row] = await db.select({ edition_id: editions.id }).from(editions)
          .where(eq(editions.tournament_id, id))
          .orderBy(desc(editions.index))
          .limit(1);
        return row?.edition_id ?? null;
      }
      case 'guild': {
        const [row] = await db.select({ edition_id: editions.id })
          .from(editions)
          .innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
          .where(eq(tournaments.guild_id, String(rawId)))
          .orderBy(desc(editions.index))
          .limit(1);
        return row?.edition_id ?? null;
      }
    }
  }

  /** Latest edition of a tournament or guild where the user is active staff. */
  async resolveStaffEdition(kind: 'tournament' | 'guild', rawId: number | string, userId: number): Promise<number | null> {
    const id = kind === 'tournament' ? parseEntityId(rawId) : null;
    if (kind === 'tournament' && !id) return null;
    const [row] = await this.db.dbRead.select({ edition_id: editions.id })
      .from(staffMembers)
      .innerJoin(editions, eq(staffMembers.edition_id, editions.id))
      .innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
      .where(and(
        eq(staffMembers.user_id, userId),
        eq(staffMembers.active, true),
        id ? eq(tournaments.id, id) : eq(tournaments.guild_id, String(rawId)),
      ))
      .orderBy(desc(editions.index))
      .limit(1);
    return row?.edition_id ?? null;
  }

  /** Tournament + host guild for an edition (API key scope checks). */
  async resolveTournamentGuild(
    editionId: number | string,
  ): Promise<{ tournamentId: number; guildId: string } | null> {
    const id = typeof editionId === 'number' ? editionId : parseEntityId(editionId);
    if (!id) return null;
    const [row] = await this.db.dbRead.select({
      tournamentId: editions.tournament_id,
      guildId: tournaments.guild_id,
    }).from(editions)
      .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
      .where(eq(editions.id, id))
      .limit(1);
    return row ?? null;
  }

  /** Country/region/division/guild context for scoped staff capability checks. */
  async resolveScopeTarget(kind: EditionResourceKind, rawId: number | string): Promise<StaffScopeTarget> {
    const id = typeof rawId === 'number' ? rawId : parseEntityId(rawId);
    const db = this.db.dbRead;
    if (kind === 'guild') return { hostGuildId: String(rawId) };
    if (!id) return {};
    if (kind === 'division') return { divisionId: String(id) };
    if (kind === 'player') {
      const [row] = await db.select({
        country: players.country,
        divisionId: players.division_id,
      }).from(players).where(eq(players.id, id)).limit(1);
      if (!row) return {};
      return {
        countryCode: row.country,
        regionCode: row.country,
        divisionId: row.divisionId == null ? null : String(row.divisionId),
      };
    }
    if (kind === 'team') {
      const [row] = await db.select({ divisionId: teams.division_id })
        .from(teams).where(eq(teams.id, id)).limit(1);
      return { divisionId: row?.divisionId == null ? null : String(row.divisionId) };
    }
    if (kind === 'tournament') {
      const editionId = await this.resolveResource(kind, id);
      if (editionId) {
        const [row] = await db.select({ guildId: tournaments.guild_id })
          .from(editions)
          .innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
          .where(eq(editions.id, editionId)).limit(1);
        return { hostGuildId: row?.guildId ?? null };
      }
      // Tournament may exist before its first edition (create/list bootstrap).
      const [row] = await db.select({ guildId: tournaments.guild_id })
        .from(tournaments).where(eq(tournaments.id, id)).limit(1);
      return { hostGuildId: row?.guildId ?? null };
    }
    if (kind === 'edition' || kind === 'lobby' || kind === 'match') {
      const editionId = await this.resolveResource(kind, id);
      if (!editionId) return {};
      const [row] = await db.select({ guildId: tournaments.guild_id })
        .from(editions)
        .innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
        .where(eq(editions.id, editionId)).limit(1);
      return { hostGuildId: row?.guildId ?? null };
    }
    return {};
  }

}
