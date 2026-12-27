import { DomainError, type DomainErrorKind } from '@osutourney/domain-kit';
import { randomUUID } from 'node:crypto';
import type { AuditRecorder } from '@osutourney/audit';
import type {
  CreateInviteDto,
  CreateStaffMemberDto,
  CreateTeamDto,
  RegisterPlayerDto,
  RosterAutoScreenProgress,
  ScreenPlayerDto,
  UpdatePlayerDto,
  UpdateStaffMemberDto,
  UpdateTeamDto,
} from '@osutourney/contracts';
import { publishRealtime } from '@osutourney/audit';
import {
  QUEUE_NAMES, completeTeams, derivePlayerStats, eligibilityRank, normalizeTeamFormationMode, noticeLanguage, readBadgeDates,
  readRosterRules, rosterBlock, rosterCap, rosterMin, snakeOrder, teamComposition,
  type InviteResponse, type RatingRow, type RosterRules, type TournamentLanguage,
} from '@osutourney/contracts';
import {
  editions,
  jobRuns,
  players,
  screenings,
  staffMembers,
  teamInvites,
  teams,
  tournaments,
  users,
  type DbPair,
} from '@osutourney/database';
import { and, asc, count, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import {
  StaffCapability,
  StaffRole,
  staffHasCapability,
} from './staff-capabilities.js';
import {
  buildDefaultScreeningAnnouncePreview,
  defaultScreeningAnnounceTemplate,
  expandScreeningAnnounceTemplate,
  resolveAnnounceChannelId,
  type ScreeningAnnounceBuildInput,
} from './screening-announce.js';
import { bestFirst } from './domain/team-draft.js';
import type { OsuUserFetcher, OsuUserSnapshot } from './osu-user-fetcher.js';

function asJson(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function playerPp(profile: unknown): number | null {
  const raw = asJson(profile);
  const value = raw.pp ?? raw.performance;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function editionMaxPerformance(edition: {
  settings?: unknown
  maxPerformance?: number | null
}): number | null {
  if (typeof edition.maxPerformance === 'number') return edition.maxPerformance
  const settings = asJson(edition.settings);
  const eligibility = asJson(settings.eligibility);
  const value = eligibility.maxPerformance ?? eligibility.maxPp;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Normalize create/update team DTO (icon → logoUrl) for Go/Nest field parity. */
export function normalizeTeamInput(input: CreateTeamDto | UpdateTeamDto) {
  const { icon, ...rest } = input as CreateTeamDto & UpdateTeamDto;
  const logoUrl = rest.logoUrl ?? icon ?? undefined;
  const next = { ...rest } as Record<string, unknown>;
  if (logoUrl !== undefined) next.logoUrl = logoUrl;
  delete next.icon;
  return next;
}

/** Next `Auto A##` label; continues past existing auto names instead of restarting at A01. */
export function nextAutoTeamName(existingNames: Iterable<string>, createdInRun = 0): string {
  let max = 0;
  for (const name of existingNames) {
    const match = /^Auto A(\d+)$/i.exec(String(name).trim());
    if (!match) continue;
    const n = Number(match[1]);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `Auto A${String(max + createdInRun + 1).padStart(2, '0')}`;
}

/** Build player update patch from DTO (Nest/Go write-field set). */
export function buildPlayerUpdatePatch(
  input: UpdatePlayerDto,
  beforeProfile: Record<string, unknown> | object = {},
) {
  const patch: Record<string, unknown> = {};
  if (input.status !== undefined) patch.status = input.status;
  if (input.rank !== undefined) patch.rank = input.rank;
  if (input.rating !== undefined) patch.rating = input.rating;
  if (input.badge !== undefined) patch.badge = input.badge;
  if (input.country !== undefined) patch.country = input.country;
  if (input.timezone !== undefined) patch.timezone = input.timezone;
  if (input.isReserve !== undefined) patch.isReserve = input.isReserve;
  if (input.team_id !== undefined) patch.team_id = input.team_id;
  if (input.profile || input.tier !== undefined) {
    patch.profile = {
      ...(beforeProfile as object),
      ...input.profile,
      ...(input.tier !== undefined ? { tierManual: input.tier != null } : {}),
    };
  }
  if (input.tier !== undefined) patch.tier = input.tier;
  return patch;
}

const ROSTER_KIND_BY_CODE: Record<string, DomainErrorKind> = {
  NOT_FOUND: 'not_found',
  FORBIDDEN: 'forbidden',
  DISCORD_REQUIRED: 'forbidden',
  DUPLICATE: 'conflict',
  REGISTRATIONS_CLOSED: 'conflict',
  INVALID_STATE: 'conflict',
  TEAM_FULL: 'conflict',
  TIER_FULL: 'conflict',
  STATS_FROZEN: 'conflict',
  TIER_NEEDED: 'conflict',
  NOT_YOUR_TURN: 'forbidden',
  TURN_OVER: 'conflict',
  PLAYER_TAKEN: 'conflict',
  CAPTAIN_TAKEN: 'conflict',
  DRAFT_OPEN: 'conflict',
  UPSTREAM: 'upstream',
};

/** Roster rule failure; `code` is the stable machine reason, the kind drives the HTTP status. */
export class RosterError extends DomainError {
  constructor(message: string, code = 'ROSTER_ERROR') {
    super(message, ROSTER_KIND_BY_CODE[code] ?? 'invalid', code);
    this.name = 'RosterError';
  }
}

export type StaffActorOptions = {
  /**
   * The staff capability guard already let this person in. Without a staff row that allows it,
   * they administer the Discord server of the edition and act as a host.
   */
  guarded?: boolean;
};

/** Edition eligibility used by auto-screen (osu! rank: lower = better). Empty rules = open. */
export function checkEditionEligibility(
  edition: {
    minRank?: number | null
    maxRank?: number | null
    countries?: unknown
    settings?: unknown
    maxPerformance?: number | null
  },
  player: {
    rank?: number | null; bws?: number | null; tier?: string | null;
    country?: string | null; pp?: number | null; profile?: unknown;
  },
): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const rules = readRosterRules(edition.settings);
  const rank = eligibilityRank(rules, player);
  const minRank = typeof edition.minRank === 'number' ? edition.minRank : null;
  const maxRank = typeof edition.maxRank === 'number' ? edition.maxRank : null;
  if (rank == null && (minRank != null || maxRank != null)) reasons.push('rank_missing');
  if (rank != null && minRank != null && rank > minRank) reasons.push('rank_too_low');
  if (rank != null && maxRank != null && rank < maxRank) reasons.push('rank_too_high');
  const allowed = Array.isArray(edition.countries)
    ? edition.countries.map((c) => String(c).toUpperCase()).filter(Boolean)
    : [];
  if (allowed.length > 0) {
    const country = (player.country ?? '').toUpperCase();
    if (!country) reasons.push('country_missing');
    else if (!allowed.includes(country)) reasons.push('country_not_allowed');
  }
  const maxPp = editionMaxPerformance(edition);
  if (maxPp != null) {
    const pp = typeof player.pp === 'number' ? player.pp : playerPp(player.profile);
    if (pp == null) reasons.push('pp_missing');
    else if (pp > maxPp) reasons.push('pp_too_high');
  }
  if (rules?.tiers.length && !player.tier) reasons.push('tier_missing');
  return { ok: reasons.length === 0, reasons };
}

const statsFrozen = (rules: RosterRules | null, now = Date.now()) =>
  rules?.statsFrozenAt != null && Date.parse(rules.statsFrozenAt) <= now;

/** Lets staff exceed the roster cap; the reason goes to the audit log. */
export type RosterOverride = { force?: boolean; reason?: string };

export type TeamInviteNotice = {
  user_id: number;
  discord_id: string;
  teamName: string;
  edition: { id: number; name: string; tournament_id: number };
  /** Language of the tournament, for the link. */
  language: TournamentLanguage;
};

type Tx = Parameters<Parameters<DbPair['dbWrite']['transaction']>[0]>[0];
type TeamInvite = typeof teamInvites.$inferSelect;

/** The player asked to join (the captain answers) instead of being invited (the player answers). */
const isJoinRequest = (invite: Pick<TeamInvite, 'invited_by' | 'user_id'>) => invite.invited_by === invite.user_id;

export class RosterService {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly osuUsers: OsuUserFetcher | null = null,
    /** Tells a player that a team invited them. */
    private readonly inviteNotifier: ((notice: TeamInviteNotice) => Promise<void>) | null = null,
  ) {}

  /** Staff/manual refresh of live osu! stats (rank, PP, cover, country). */
  async refreshPlayerFromOsu(playerId: number) {
    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, playerId)).limit(1);
    if (!player) throw new RosterError('Player not found', 'NOT_FOUND');
    const [user] = await this.db.dbRead.select().from(users).where(eq(users.id, player.user_id)).limit(1);
    if (!user?.osuId) throw new RosterError('Player has no linked osu! account', 'INVALID');
    const [edition] = await this.db.dbRead.select({ gamemode: editions.gamemode, settings: editions.settings })
      .from(editions).where(eq(editions.id, player.edition_id)).limit(1);
    const updated = await this.enrichPlayerFromOsu(player.id, player.user_id, user.osuId, edition);
    if (!updated) throw new RosterError('osu! profile could not be refreshed', 'UPSTREAM');
    return updated;
  }

  /** Registers the job that reads every player of the edition from osu! again. */
  async enqueueRefreshStats(
    edition_id: number,
    queue: { add: (name: string, data: unknown, options?: { jobId?: string }) => Promise<{ id?: string }> },
  ) {
    const [edition] = await this.db.dbRead.select({ settings: editions.settings })
      .from(editions).where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    if (statsFrozen(readRosterRules(edition.settings))) {
      throw new RosterError('The stats of this edition are frozen', 'STATS_FROZEN');
    }
    const event_id = randomUUID();
    const [run] = await this.db.dbWrite.insert(jobRuns).values({
      jobName: QUEUE_NAMES.rosterRefreshStats,
      status: 'queued',
      input: { edition_id, event_id },
      output: { total: 0, done: 0, failed: 0 },
    }).returning();
    if (!run) throw new RosterError('Job run could not be created');
    const payload = { event_id, edition_id, job_run_id: run.id };
    await queue.add(QUEUE_NAMES.rosterRefreshStats, payload, { jobId: event_id });
    await this.audit({
      action: 'player.refresh_stats.enqueue', entityType: 'edition', entityId: String(edition_id), after: payload,
    });
    return run;
  }

  /** Worker entry: one player at a time, slowly enough for the osu! API limit. */
  async runRefreshStats(edition_id: number, options: { job_run_id: number; delayMs?: number }) {
    const [edition] = await this.db.dbRead.select({ gamemode: editions.gamemode, settings: editions.settings })
      .from(editions).where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    if (!this.osuUsers) throw new RosterError('The osu! API is not configured', 'UPSTREAM');
    const rows = await this.db.dbRead.select({ id: players.id, user_id: players.user_id, osuId: users.osuId })
      .from(players).innerJoin(users, eq(players.user_id, users.id))
      .where(eq(players.edition_id, edition_id)).orderBy(asc(players.id));
    const progress = { total: rows.length, done: 0, failed: 0 };
    for (const row of rows) {
      const updated = await this.enrichPlayerFromOsu(row.id, row.user_id, row.osuId, edition);
      if (!updated) progress.failed += 1;
      progress.done += 1;
      if (progress.done % 25 === 0) {
        await this.db.dbWrite.update(jobRuns).set({ output: progress, updatedAt: new Date() })
          .where(eq(jobRuns.id, options.job_run_id));
      }
      if (progress.done < rows.length) await new Promise((resolve) => setTimeout(resolve, options.delayMs ?? 1_000));
    }
    await this.audit({
      action: 'player.refresh_stats.complete', entityType: 'edition', entityId: String(edition_id),
      after: progress, metadata: { edition_id },
    });
    return progress;
  }

  /** Works out BWS and tier of every player again, from what is stored, after the rules change. */
  async recalculateStats(edition_id: number): Promise<{ changed: number }> {
    const [edition] = await this.db.dbRead.select({ settings: editions.settings })
      .from(editions).where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    const rules = readRosterRules(edition.settings);
    const rows = await this.db.dbRead.select().from(players).where(eq(players.edition_id, edition_id));
    let changed = 0;
    await this.db.dbWrite.transaction(async (tx) => {
      for (const row of rows) {
        const next = derivePlayerStats(rules, row);
        if (next.bws === row.bws && next.tier === row.tier) continue;
        await tx.update(players).set({ ...next, updatedAt: new Date() }).where(eq(players.id, row.id));
        changed += 1;
      }
    });
    if (changed > 0) {
      await this.audit({
        action: 'player.recalculate_stats', entityType: 'edition', entityId: String(edition_id),
        after: { changed }, metadata: { edition_id },
      });
    }
    return { changed };
  }

  /** Loads external ratings by osu! id or username; returns the names that nobody has here. */
  async importRatings(edition_id: number, rows: readonly RatingRow[]): Promise<{ updated: number; notFound: string[] }> {
    const [edition] = await this.db.dbRead.select({ settings: editions.settings })
      .from(editions).where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    const rules = readRosterRules(edition.settings);
    const list = await this.listPlayers(edition_id);
    const byKey = new Map<string, (typeof list)[number]>();
    // osu! ids go last: a name made of digits never hides the id of another player.
    for (const row of list) if (row.username) byKey.set(row.username.toLowerCase(), row);
    for (const row of list) if (row.osuUsername) byKey.set(row.osuUsername.toLowerCase(), row);
    for (const row of list) if (row.osuId) byKey.set(row.osuId, row);
    const notFound: string[] = [];
    const ratings = new Map<number, { row: (typeof list)[number]; rating: number }>();
    for (const { player, rating } of rows) {
      const row = byKey.get(player.toLowerCase());
      if (row) ratings.set(row.id, { row, rating });
      else notFound.push(player);
    }
    await this.db.dbWrite.transaction(async (tx) => {
      for (const { row, rating } of ratings.values()) {
        await tx.update(players)
          .set({ rating, ...derivePlayerStats(rules, { ...row, rating }), updatedAt: new Date() })
          .where(eq(players.id, row.id));
      }
    });
    await this.audit({
      action: 'player.import_ratings', entityType: 'edition', entityId: String(edition_id),
      after: { updated: ratings.size, notFound: notFound.length }, metadata: { edition_id },
    });
    return { updated: ratings.size, notFound };
  }

  /**
   * Pull live osu! stats into the player row (+ user cover/avatar when possible). Once the
   * edition freezes them, rank, PP and badges stay as they are for players who have a rank.
   */
  private async enrichPlayerFromOsu(
    playerId: number,
    userId: number,
    osuId: string | null | undefined,
    edition: { gamemode: string | null; settings: unknown } | undefined,
  ) {
    if (!this.osuUsers || !osuId) return null;
    let snap: OsuUserSnapshot | null = null;
    try {
      snap = await this.osuUsers.lookupUser(osuId, edition?.gamemode ?? 'osu');
    } catch {
      return null;
    }
    if (!snap) return null;

    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, playerId)).limit(1);
    if (!player) return null;
    const rules = readRosterRules(edition?.settings);
    const frozen = statsFrozen(rules) && player.rank != null;
    const rank = frozen ? player.rank : snap.globalRank ?? player.rank;
    const profile = {
      ...asJson(player.profile),
      ...(frozen ? {} : { pp: snap.pp, performance: snap.pp }),
      // Players from before badges were read still get them: only the rank is a snapshot.
      ...(frozen && readBadgeDates(player.profile) ? {} : { badges: snap.badges }),
      coverUrl: snap.coverUrl,
      osuUsername: snap.username,
    };
    const [updated] = await this.db.dbWrite.update(players).set({
      rank,
      country: snap.countryCode ?? player.country,
      profile,
      ...derivePlayerStats(rules, { rank, rating: player.rating, tier: player.tier, profile }),
      updatedAt: new Date(),
    }).where(eq(players.id, playerId)).returning();

    const [user] = await this.db.dbRead.select().from(users).where(eq(users.id, userId)).limit(1);
    if (user) {
      const userProfile = asJson(user.profile);
      const osuIdentity = {
        ...asJson(userProfile.osuIdentity),
        username: snap.username,
        avatarUrl: snap.avatarUrl ?? asJson(userProfile.osuIdentity).avatarUrl ?? null,
        coverUrl: snap.coverUrl,
      };
      await this.db.dbWrite.update(users).set({
        avatarUrl: snap.avatarUrl ?? user.avatarUrl,
        countryCode: snap.countryCode ?? user.countryCode,
        // Merged in the database: the rest of the profile holds sign-in tokens that rotate.
        profile: sql`coalesce(${users.profile}, '{}'::jsonb) || ${JSON.stringify({ osuIdentity })}::jsonb`,
        updatedAt: new Date(),
      }).where(eq(users.id, userId));
    }
    return updated ?? null;
  }

  private async assertEditionStage(editionId: number, stages: string[], code = 'INVALID_EDITION_STAGE') {
    const [edition] = await this.db.dbRead.select({ status: editions.status })
      .from(editions).where(eq(editions.id, editionId)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    if (!stages.includes(edition.status)) throw new RosterError(`Edition stage is ${edition.status}`, code);
    return edition;
  }

  async registerPlayer(edition_id: number, user_id: number, extras: Omit<RegisterPlayerDto, 'edition_id' | 'user_id'> = {}) {
    const [edition] = await this.db.dbRead.select().from(editions).where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    if (edition.status !== 'registration') throw new RosterError('Edition registrations are closed', 'REGISTRATIONS_CLOSED');

    const [existing] = await this.db.dbRead.select().from(players)
      .where(and(eq(players.edition_id, edition_id), eq(players.user_id, user_id))).limit(1);
    if (existing) throw new RosterError('Player is already registered', 'DUPLICATE');

    const [user] = await this.db.dbRead.select().from(users).where(eq(users.id, user_id)).limit(1);
    const [created] = await this.db.dbWrite.insert(players).values({
      edition_id,
      user_id,
      country: extras.country ?? user?.countryCode ?? null,
      timezone: extras.timezone ?? user?.timezone ?? null,
      rank: extras.rank ?? null,
      status: 'registered',
    }).onConflictDoNothing({ target: [players.edition_id, players.user_id] }).returning();
    // A second click can pass the check above before the first one is saved.
    if (!created) throw new RosterError('Player is already registered', 'DUPLICATE');

    const enriched = await this.enrichPlayerFromOsu(created.id, user_id, user?.osuId, edition);
    const after = enriched ?? created;
    await this.audit({ action: 'player.register', entityType: 'player', entityId: String(created.id), after });
    return after;
  }

  /**
   * Public portal self-registration. With `teamId` it also asks that team's captain to join
   * (player-formed editions only). For `teamSize === 1`, creates a solo team from the
   * player's osu! profile (name / avatar / cover).
   */
  async selfRegisterPlayer(
    edition_id: number,
    user_id: number,
    extras: { teamId?: number; country?: string | null; timezone?: string | null } = {},
  ) {
    if (extras.teamId != null) {
      const team = await this.requireTeam(extras.teamId);
      if (team.edition_id !== edition_id) {
        throw new RosterError('Player and team belong to different editions', 'EDITION_MISMATCH');
      }
      await this.assertPlayersFormTeams(edition_id);
    }
    const player = await this.registerPlayer(edition_id, user_id, {
      country: extras.country,
      timezone: extras.timezone,
    });
    if (extras.teamId != null) {
      await this.openInvite({ team_id: extras.teamId, user_id, invited_by: user_id });
      return player;
    }

    const [edition] = await this.db.dbRead.select({
      teamSize: editions.teamSize,
    }).from(editions).where(eq(editions.id, edition_id)).limit(1);
    if ((edition?.teamSize ?? 0) === 1) {
      await this.ensureSoloTeamFromOsu(edition_id, user_id, player.id);
      const [fresh] = await this.db.dbRead.select().from(players).where(eq(players.id, player.id)).limit(1);
      return fresh ?? player;
    }
    return player;
  }

  /** Individual editions: one player → one team named after their osu! profile. */
  private async ensureSoloTeamFromOsu(edition_id: number, user_id: number, player_id: number) {
    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, player_id)).limit(1);
    if (!player || player.team_id != null) return player;

    const [user] = await this.db.dbRead.select().from(users).where(eq(users.id, user_id)).limit(1);
    const profile = asJson(player.profile);
    const osuIdentity = asJson(asJson(user?.profile).osuIdentity);
    const osuName =
      (typeof profile.osuUsername === 'string' && profile.osuUsername.trim()) ||
      (typeof osuIdentity.username === 'string' && osuIdentity.username.trim()) ||
      user?.username ||
      `Player ${user_id}`;
    const logoUrl =
      (typeof osuIdentity.avatarUrl === 'string' && osuIdentity.avatarUrl) ||
      user?.avatarUrl ||
      null;
    const banner =
      (typeof profile.coverUrl === 'string' && profile.coverUrl) ||
      (typeof osuIdentity.coverUrl === 'string' && osuIdentity.coverUrl) ||
      null;
    const countries = player.country ? [player.country] : [];

    const team = await this.createTeam({
      edition_id,
      name: osuName.slice(0, 96),
      logoUrl,
      captain_id: user_id,
      source: 'player',
      status: 'active',
      averageRank: player.rank ?? undefined,
      countries,
      settings: banner ? { banner } : {},
    });
    return this.assignToTeam(player_id, team.id, false);
  }

  /** Public portal: create a team, become captain and invite the members (player-formed editions). */
  async selfCreateTeam(
    edition_id: number,
    user_id: number,
    input: {
      name: string
      logoUrl?: string | null
      icon?: string | null
      banner?: string | null
      bannerUrl?: string | null
      memberOsuIds?: string[]
      memberNames?: string[]
    },
  ) {
    const edition = await this.assertPlayersFormTeams(edition_id);
    if (edition.teamSize <= 1) {
      throw new RosterError('Use player registration for individual editions', 'INVALID');
    }

    const memberKeys = [
      ...new Set([
        ...(input.memberOsuIds ?? []).map((value) => value.trim()).filter(Boolean),
        ...(input.memberNames ?? []).map((value) => value.trim()).filter(Boolean),
      ]),
    ];
    const cap = rosterCap(edition);
    const totalSize = 1 + memberKeys.length;
    const min = rosterMin(edition);
    if (totalSize < min) {
      throw new RosterError(
        `Team needs at least ${min} members (including captain)`,
        'INVALID',
      );
    }
    if (totalSize > cap) {
      throw new RosterError(
        `Team can have at most ${cap} members (including captain)`,
        'INVALID',
      );
    }

    let player = await this.playerOf(edition_id, user_id);
    if (player?.team_id != null) {
      throw new RosterError('You already belong to a team', 'DUPLICATE');
    }
    // Every member is checked before anything is written: a bad name leaves no half-made team.
    const memberUserIds = await this.resolveMemberUserIds(memberKeys, user_id);
    for (const memberUserId of memberUserIds) await this.assertWithoutTeam(edition_id, memberUserId);
    player ??= await this.registerPlayer(edition_id, user_id);
    const banner = input.banner ?? input.bannerUrl ?? null;

    const team = await this.createTeam({
      edition_id,
      name: input.name,
      logoUrl: input.logoUrl,
      icon: input.icon,
      captain_id: user_id,
      source: 'player',
      status: 'active',
      settings: banner ? { banner } : {},
    });
    await this.assignToTeam(player.id, team.id, false);

    for (const memberUserId of memberUserIds) {
      await this.openInvite({ team_id: team.id, user_id: memberUserId, invited_by: user_id });
    }
    return team;
  }

  private async requireTeam(id: number) {
    const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!team) throw new RosterError('Team not found', 'NOT_FOUND');
    return team;
  }

  private async playerOf(edition_id: number, user_id: number) {
    const [player] = await this.db.dbRead.select().from(players)
      .where(and(eq(players.edition_id, edition_id), eq(players.user_id, user_id))).limit(1);
    return player;
  }

  private async assertWithoutTeam(edition_id: number, user_id: number) {
    if ((await this.playerOf(edition_id, user_id))?.team_id != null) {
      throw new RosterError('That player already belongs to a team', 'DUPLICATE');
    }
  }

  /** Players manage their own teams only while registration is open and the edition lets them. */
  private async assertPlayersFormTeams(edition_id: number) {
    const [edition] = await this.db.dbRead.select().from(editions).where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    if (edition.status !== 'registration') {
      throw new RosterError('Edition registrations are closed', 'REGISTRATIONS_CLOSED');
    }
    if (normalizeTeamFormationMode(edition.teamFormationMode) !== 'players') {
      throw new RosterError('Teams are staff-managed in this edition', 'FORBIDDEN');
    }
    return edition;
  }

  /** Resolve osu! ids / usernames to platform user ids (excluding the captain). */
  private async resolveMemberUserIds(keys: string[], captainUserId: number): Promise<number[]> {
    const ids: number[] = [];
    for (const key of keys) {
      let userId: number | undefined;
      let discordId: string | null | undefined;
      if (/^\d+$/.test(key)) {
        const [byOsuId] = await this.db.dbRead.select({ id: users.id, discordId: users.discordId }).from(users)
          .where(eq(users.osuId, key)).limit(1);
        userId = byOsuId?.id;
        discordId = byOsuId?.discordId;
      } else {
        const [byUsername] = await this.db.dbRead.select({ id: users.id, discordId: users.discordId }).from(users)
          .where(sql`lower(${users.username}) = lower(${key})`).limit(1);
        userId = byUsername?.id;
        discordId = byUsername?.discordId;
        if (userId == null) {
          const [byOsuName] = await this.db.dbRead.select({ id: users.id, discordId: users.discordId }).from(users)
            .where(sql`lower(${users.profile}->'osuIdentity'->>'username') = lower(${key})`)
            .limit(1);
          userId = byOsuName?.id;
          discordId = byOsuName?.discordId;
        }
      }
      if (userId == null) {
        throw new RosterError(
          `Member "${key}" has no OsuTourney account yet — they must sign in first`,
          'NOT_FOUND',
        );
      }
      if (userId === captainUserId) continue;
      if (!discordId) {
        throw new RosterError(
          `Member "${key}" has no Discord linked — they must link it in Settings first`,
          'DISCORD_REQUIRED',
        );
      }
      if (!ids.includes(userId)) ids.push(userId);
    }
    return ids;
  }

  async updatePlayerStatus(id: number, status: string) {
    const [before] = await this.db.dbRead.select().from(players).where(eq(players.id, id)).limit(1);
    if (!before) throw new RosterError('Player not found', 'NOT_FOUND');
    if (before.status === status) return before;
    const [updated] = await this.db.dbWrite.update(players).set({ status, updatedAt: new Date() }).where(eq(players.id, id)).returning();
    await this.audit({ action: 'player.status', entityType: 'player', entityId: String(id), before, after: updated });
    return updated;
  }

  async updatePlayer(id: number, input: UpdatePlayerDto) {
    const [before] = await this.db.dbRead.select().from(players).where(eq(players.id, id)).limit(1);
    if (!before) throw new RosterError('Player not found', 'NOT_FOUND');
    if (Object.keys(input).length === 0) return before;
    if (input.team_id) {
      const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, input.team_id)).limit(1);
      if (!team) throw new RosterError('Team not found', 'NOT_FOUND');
      if (team.edition_id !== before.edition_id) {
        throw new RosterError('Player and team belong to different editions', 'EDITION_MISMATCH');
      }
    }
    const patch: Record<string, unknown> = {
      ...buildPlayerUpdatePatch(input, (before.profile as object) ?? {}),
      updatedAt: new Date(),
    };
    if (input.rank !== undefined || input.rating !== undefined || input.tier !== undefined) {
      const [edition] = await this.db.dbRead.select({ settings: editions.settings })
        .from(editions).where(eq(editions.id, before.edition_id)).limit(1);
      const rules = readRosterRules(edition?.settings);
      if (input.tier != null && !rules?.tiers.some((tier) => tier.name === input.tier)) {
        throw new RosterError(`This edition has no tier ${input.tier}`, 'INVALID');
      }
      const next = { ...before, ...patch };
      Object.assign(patch, derivePlayerStats(rules, next));
    }
    const [updated] = await this.db.dbWrite.transaction(async (tx) => {
      if (input.team_id && input.team_id !== before.team_id) {
        await this.assertTeamHasRoom(tx, input.team_id, id, ('tier' in patch ? patch.tier : before.tier) as string | null);
      }
      return tx.update(players).set(patch).where(eq(players.id, id)).returning();
    });
    await this.audit({ action: 'player.update', entityType: 'player', entityId: String(id), before, after: updated });
    return updated;
  }

  async getPlayer(id: number) {
    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, id)).limit(1);
    return player;
  }

  async getTeam(id: number) {
    const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    return team;
  }

  /** Logged-in user's roster presence in an edition (portal My team). */
  async getMeInEdition(editionId: number, userId: number) {
    const [player] = await this.db.dbRead.select().from(players)
      .where(and(eq(players.edition_id, editionId), eq(players.user_id, userId)))
      .limit(1);
    if (!player) {
      return {
        player: null,
        team: null,
        isCaptain: false,
        isEditor: false,
        teammates: [] as unknown[],
      };
    }
    const team = player.team_id ? await this.getTeam(player.team_id) : null;
    const teammates = player.team_id
      ? await this.db.dbRead.select().from(players).where(eq(players.team_id, player.team_id))
      : [];
    const editorIds = Array.isArray(team?.editorPlayerIds)
      ? (team.editorPlayerIds as unknown[]).map(Number)
      : [];
    return {
      player,
      team,
      isCaptain: team?.captain_id === userId,
      isEditor: editorIds.includes(player.id) || team?.captain_id === userId,
      teammates,
    };
  }

  async listPlayers(edition_id: number, withoutTeam = false) {
    const where = withoutTeam
      ? and(eq(players.edition_id, edition_id), isNull(players.team_id))
      : eq(players.edition_id, edition_id);
    const rows = await this.db.dbRead
      .select({
        id: players.id,
        edition_id: players.edition_id,
        user_id: players.user_id,
        team_id: players.team_id,
        division_id: players.division_id,
        division_assigned_by: players.division_assigned_by,
        division_assigned_at: players.division_assigned_at,
        division_assignment_reason: players.division_assignment_reason,
        division_assignment_source: players.division_assignment_source,
        status: players.status,
        rank: players.rank,
        bws: players.bws,
        rating: players.rating,
        tier: players.tier,
        badge: players.badge,
        isReserve: players.isReserve,
        country: players.country,
        timezone: players.timezone,
        profile: players.profile,
        joinedAt: players.joinedAt,
        createdAt: players.createdAt,
        updatedAt: players.updatedAt,
        username: users.username,
        osuId: users.osuId,
        avatarUrl: users.avatarUrl,
        countryCode: users.countryCode,
        userProfile: users.profile,
      })
      .from(players)
      .innerJoin(users, eq(players.user_id, users.id))
      .where(where)
      .orderBy(asc(players.createdAt));

    // Bancho invite/addref need osu! username; `username` is Discord/platform.
    return rows.map((row) => {
      const userProfile =
        row.userProfile !== null && typeof row.userProfile === 'object' && !Array.isArray(row.userProfile)
          ? (row.userProfile as Record<string, unknown>)
          : {};
      const osu =
        userProfile.osuIdentity !== null
        && typeof userProfile.osuIdentity === 'object'
        && !Array.isArray(userProfile.osuIdentity)
          ? (userProfile.osuIdentity as Record<string, unknown>)
          : {};
      const playerProfile = asJson(row.profile);
      const coverUrl =
        (typeof playerProfile.coverUrl === 'string' && playerProfile.coverUrl) ||
        (typeof osu.coverUrl === 'string' && osu.coverUrl) ||
        null;
      const { userProfile: _userProfile, ...rest } = row;
      return {
        ...rest,
        osuUsername:
          typeof osu.username === 'string' && osu.username.trim()
            ? osu.username.trim()
            : null,
        coverUrl,
        banner: coverUrl,
        pp: playerPp(playerProfile),
      };
    });
  }

  private async rosterSize(teamId: number): Promise<number> {
    const [row] = await this.db.dbRead.select({ total: count() }).from(players).where(eq(players.team_id, teamId));
    return Number(row?.total ?? 0);
  }

  /** Locks the team, so two players cannot take the last spot at once. */
  private async assertTeamHasRoom(tx: Tx, teamId: number, playerId: number, tier: string | null | undefined) {
    const [row] = await tx.select({
      teamSize: editions.teamSize, teamRoster: editions.teamRoster, settings: editions.settings,
    })
      .from(teams).innerJoin(editions, eq(teams.edition_id, editions.id))
      .where(eq(teams.id, teamId)).limit(1).for('update', { of: teams });
    if (!row) return;
    const members = await tx.select({ tier: players.tier }).from(players)
      .where(and(eq(players.team_id, teamId), ne(players.id, playerId)));
    const block = rosterBlock(row, members.map((member) => member.tier), tier);
    if (block) throw new RosterError(block.message, block.code);
  }

  async assignToTeam(playerId: number, teamId: number, isReserve = false, override: RosterOverride = {}) {
    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, playerId)).limit(1);
    if (!player) throw new RosterError('Player not found', 'NOT_FOUND');
    const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, teamId)).limit(1);
    if (!team) throw new RosterError('Team not found', 'NOT_FOUND');
    if (team.edition_id == null) {
      throw new RosterError('Cannot assign competition players to a standalone practice team', 'INVALID');
    }
    if (player.edition_id !== team.edition_id) throw new RosterError('Player and team belong to different editions', 'EDITION_MISMATCH');
    if (player.team_id === teamId && player.isReserve === isReserve) return player;
    if (override.force && !override.reason) {
      throw new RosterError('A reason is required to exceed the roster size', 'INVALID');
    }
    const [updated] = await this.db.dbWrite.transaction(async (tx) => {
      if (!override.force && player.team_id !== teamId) await this.assertTeamHasRoom(tx, teamId, playerId, player.tier);
      return tx.update(players)
        .set({ team_id: teamId, isReserve, updatedAt: new Date() })
        .where(eq(players.id, playerId)).returning();
    });
    await this.audit({
      action: 'player.assign',
      entityType: 'player',
      entityId: String(playerId),
      before: player,
      after: updated,
      ...(override.force ? { metadata: { edition_id: team.edition_id, forced: true, reason: override.reason } } : {}),
    });
    return updated;
  }

  async releaseFromTeam(playerId: number) {
    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, playerId)).limit(1);
    if (!player) throw new RosterError('Player not found', 'NOT_FOUND');
    if (!player.team_id && !player.isReserve) return player;
    const [updated] = await this.db.dbWrite.update(players)
      .set({ team_id: null, isReserve: false, updatedAt: new Date() })
      .where(eq(players.id, playerId)).returning();
    await this.audit({ action: 'player.release', entityType: 'player', entityId: String(playerId), before: player, after: updated });
    return updated;
  }

  async createTeam(input: CreateTeamDto) {
    const values = normalizeTeamInput(input);
    const [created] = await this.db.dbWrite.insert(teams).values(values as typeof teams.$inferInsert).returning();
    if (!created) throw new RosterError('Team could not be created');
    await this.audit({ action: 'team.create', entityType: 'team', entityId: String(created.id), after: created });
    return created;
  }

  async updateTeam(id: number, input: UpdateTeamDto) {
    const [before] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!before) throw new RosterError('Team not found', 'NOT_FOUND');
    if (Object.keys(input).length === 0) return before;
    const values = normalizeTeamInput(input);
    const [updated] = await this.db.dbWrite.update(teams)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(teams.id, id)).returning();
    await this.audit({ action: 'team.update', entityType: 'team', entityId: String(id), before, after: updated });
    return updated;
  }

  async deleteTeam(id: number) {
    const [before] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!before) return false;
    await this.db.dbWrite.delete(teams).where(eq(teams.id, id));
    await this.audit({ action: 'team.delete', entityType: 'team', entityId: String(id), before });
    return true;
  }

  listTeamsByEdition(edition_id: number) {
    return this.db.dbRead
      .select({
        id: teams.id,
        edition_id: teams.edition_id,
        franchise_id: teams.franchise_id,
        captain_id: teams.captain_id,
        division_id: teams.division_id,
        division_assigned_by: teams.division_assigned_by,
        division_assigned_at: teams.division_assigned_at,
        division_assignment_reason: teams.division_assignment_reason,
        division_assignment_source: teams.division_assignment_source,
        name: teams.name,
        logoUrl: teams.logoUrl,
        status: teams.status,
        source: teams.source,
        seed: teams.seed,
        averageRank: teams.averageRank,
        countries: teams.countries,
        editorPlayerIds: teams.editorPlayerIds,
        settings: teams.settings,
        createdAt: teams.createdAt,
        updatedAt: teams.updatedAt,
        captainUsername: users.username,
        captainAvatarUrl: users.avatarUrl,
        captainOsuId: users.osuId,
      })
      .from(teams)
      .leftJoin(users, eq(teams.captain_id, users.id))
      .where(eq(teams.edition_id, edition_id))
      .orderBy(asc(teams.createdAt));
  }

  async createStaffMember(input: CreateStaffMemberDto, actor_user_id?: number, options: StaffActorOptions = {}) {
    if (actor_user_id != null) {
      const actor = await this.staffActor(input.edition_id, actor_user_id, options);
      if (this.isManageAllStaff(input) && !actor.isHost) {
        throw new RosterError('Only host can grant host or co-host', 'FORBIDDEN');
      }
    }
    const [existing] = await this.db.dbRead.select().from(staffMembers)
      .where(and(eq(staffMembers.edition_id, input.edition_id), eq(staffMembers.user_id, input.user_id))).limit(1);
    if (existing) throw new RosterError('Staff member already exists', 'DUPLICATE');
    const { active, ...rest } = input;
    const [created] = await this.db.dbWrite.insert(staffMembers).values({
      ...rest,
      ...(active !== undefined ? { active } : {}),
    }).returning();
    if (!created) throw new RosterError('Staff member could not be created');
    await this.audit({ action: 'staff.create', entityType: 'staff_member', entityId: String(created.id), after: created });
    return created;
  }

  /** Player/self apply: inactive until a host approves. Honors staff registration window when set. */
  async applyStaffMember(edition_id: number, user_id: number, roles: string[]) {
    await this.assertStaffRegistrationOpen(edition_id);
    const cleaned = roles.map(String).filter(Boolean);
    if (cleaned.length === 0) throw new RosterError('At least one role is required', 'INVALID');
    if (cleaned.includes(StaffRole.Host)) {
      throw new RosterError('Cannot apply for host', 'FORBIDDEN');
    }
    const [existing] = await this.db.dbRead.select().from(staffMembers)
      .where(and(eq(staffMembers.edition_id, edition_id), eq(staffMembers.user_id, user_id))).limit(1);
    if (existing?.active) throw new RosterError('Already staff on this edition', 'DUPLICATE');
    if (existing && !existing.active) {
      const [updated] = await this.db.dbWrite.update(staffMembers).set({
        roles: cleaned,
        updatedAt: new Date(),
      }).where(eq(staffMembers.id, existing.id)).returning();
      await this.audit({
        action: 'staff.apply', entityType: 'staff_member', entityId: String(existing.id), before: existing, after: updated,
      });
      return updated;
    }
    return this.createStaffMember({
      edition_id,
      user_id,
      roles: cleaned,
      permissions: [],
      regionCodes: [],
      active: false,
    });
  }

  async deleteStaffMember(id: number) {
    const [before] = await this.db.dbRead.select().from(staffMembers).where(eq(staffMembers.id, id)).limit(1);
    if (!before) return false;
    await this.db.dbWrite.delete(staffMembers).where(eq(staffMembers.id, id));
    await this.audit({ action: 'staff.delete', entityType: 'staff_member', entityId: String(id), before });
    return true;
  }

  async setStaffStatus(id: number, active: boolean, actor_user_id?: number, options: StaffActorOptions = {}) {
    const [before] = await this.db.dbRead.select().from(staffMembers).where(eq(staffMembers.id, id)).limit(1);
    if (!before) throw new RosterError('Staff member not found', 'NOT_FOUND');
    if (actor_user_id != null) await this.assertCanMutateStaff(actor_user_id, before, { nextActive: active, ...options });
    if (before.active === active) return before;
    const [updated] = await this.db.dbWrite.update(staffMembers).set({ active, updatedAt: new Date() })
      .where(eq(staffMembers.id, id)).returning();
    await this.audit({ action: 'staff.status', entityType: 'staff_member', entityId: String(id), before, after: updated });
    return updated;
  }

  async updateStaffMember(
    id: number, input: UpdateStaffMemberDto, actor_user_id?: number, options: StaffActorOptions = {},
  ) {
    const [before] = await this.db.dbRead.select().from(staffMembers).where(eq(staffMembers.id, id)).limit(1);
    if (!before) throw new RosterError('Staff member not found', 'NOT_FOUND');
    if (actor_user_id != null) {
      await this.assertCanMutateStaff(actor_user_id, before, {
        nextRoles: input.roles,
        nextPermissions: input.permissions,
        nextActive: input.active,
        ...options,
      });
    }
    const [updated] = await this.db.dbWrite.update(staffMembers).set({
      ...(input.roles !== undefined ? { roles: input.roles } : {}),
      ...(input.permissions !== undefined ? { permissions: input.permissions } : {}),
      ...(input.scopeType !== undefined ? { scopeType: input.scopeType } : {}),
      ...(input.regionCodes !== undefined ? { regionCodes: input.regionCodes } : {}),
      ...(input.division_id !== undefined ? { division_id: input.division_id } : {}),
      ...(input.hostGuildId !== undefined ? { hostGuildId: input.hostGuildId } : {}),
      ...(input.active !== undefined ? { active: input.active } : {}),
      updatedAt: new Date(),
    }).where(eq(staffMembers.id, id)).returning();
    await this.audit({ action: 'staff.update', entityType: 'staff_member', entityId: String(id), before, after: updated });
    return updated;
  }

  /** Adds, changes or removes the staff row of a user, with the same limits as editing it. */
  async setStaffByUser(
    edition_id: number,
    user_id: number,
    input: { roles?: string[]; active: boolean },
    actor_user_id: number,
  ) {
    const known = new Set<string>(Object.values(StaffRole));
    const unknown = input.roles?.find((role) => !known.has(role));
    if (unknown) throw new RosterError(`Unknown role: ${unknown}`, 'INVALID');
    const [existing] = await this.db.dbRead.select().from(staffMembers)
      .where(and(eq(staffMembers.edition_id, edition_id), eq(staffMembers.user_id, user_id))).limit(1);
    if (existing) return this.updateStaffMember(existing.id, input, actor_user_id);
    if (!input.active) throw new RosterError('Staff member not found', 'NOT_FOUND');
    if (this.isManageAllRoles(input.roles ?? [])) {
      throw new RosterError('Hosts and co-hosts are added on the website', 'FORBIDDEN');
    }
    return this.createStaffMember({
      edition_id, user_id, roles: input.roles ?? [], permissions: [], regionCodes: [], active: true,
    });
  }

  private staffRolesOf(row: { roles?: unknown }): string[] {
    return (Array.isArray(row.roles) ? row.roles : []).map(String);
  }

  private isHostRoles(roles: readonly string[]) {
    return roles.includes(StaffRole.Host);
  }

  private isManageAllRoles(roles: readonly string[]) {
    return roles.includes(StaffRole.Host) || roles.includes(StaffRole.CoHost);
  }

  /** Full control of the edition, from the roles or from an explicit permission. */
  private isManageAllStaff(row: { roles?: unknown; permissions?: unknown }) {
    return this.isManageAllRoles(this.staffRolesOf(row))
      || (Array.isArray(row.permissions) && row.permissions.includes(StaffCapability.ManageAll));
  }

  /** Who is changing the staff: hosts decide about hosts and co-hosts, co-hosts about the rest. */
  private async staffActor(edition_id: number, actor_user_id: number, options: StaffActorOptions) {
    const [actor] = await this.db.dbRead.select().from(staffMembers).where(and(
      eq(staffMembers.edition_id, edition_id),
      eq(staffMembers.user_id, actor_user_id),
      eq(staffMembers.active, true),
    )).limit(1);
    if (actor && this.isManageAllStaff(actor)) return { isHost: this.isHostRoles(this.staffRolesOf(actor)) };
    if (options.guarded) return { isHost: true };
    throw actor
      ? new RosterError('Missing manageAll', 'FORBIDDEN')
      : new RosterError('Not staff in this edition', 'FORBIDDEN');
  }

  private async assertStaffRegistrationOpen(edition_id: number) {
    const [edition] = await this.db.dbRead.select().from(editions).where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    const schedule = asJson(asJson(edition.settings).scheduleOptions);
    const startsAt = typeof schedule.staffRegistrationStartsAt === 'string'
      ? Date.parse(schedule.staffRegistrationStartsAt)
      : NaN;
    const endsAt = typeof schedule.staffRegistrationEndsAt === 'string'
      ? Date.parse(schedule.staffRegistrationEndsAt)
      : NaN;
    const now = Date.now();
    if (Number.isFinite(startsAt) && now < startsAt) {
      throw new RosterError('Staff registration has not opened', 'REGISTRATIONS_CLOSED');
    }
    if (Number.isFinite(endsAt) && now > endsAt) {
      throw new RosterError('Staff registration is closed', 'REGISTRATIONS_CLOSED');
    }
  }

  private async assertCanMutateStaff(
    actor_user_id: number,
    target: typeof staffMembers.$inferSelect,
    options: { nextRoles?: string[]; nextPermissions?: string[]; nextActive?: boolean } & StaffActorOptions = {},
  ) {
    if (target.user_id === actor_user_id) {
      throw new RosterError('Cannot edit your own staff membership', 'FORBIDDEN');
    }
    const actor = await this.staffActor(target.edition_id, actor_user_id, options);
    const targetRoles = this.staffRolesOf(target);
    const nextRoles = options.nextRoles ?? targetRoles;
    if (this.isManageAllStaff(target) && !actor.isHost) {
      throw new RosterError('Only host can edit host or co-host', 'FORBIDDEN');
    }
    const next = { roles: nextRoles, permissions: options.nextPermissions ?? target.permissions };
    if (this.isManageAllStaff(next) && !actor.isHost) {
      throw new RosterError('Only host can grant host or co-host', 'FORBIDDEN');
    }
    const deactivating = options.nextActive === false && target.active;
    const strippingHost = this.isHostRoles(targetRoles) && !this.isHostRoles(nextRoles);
    if ((deactivating || strippingHost) && this.isHostRoles(targetRoles)) {
      const hosts = await this.db.dbRead.select({ id: staffMembers.id, roles: staffMembers.roles })
        .from(staffMembers)
        .where(and(eq(staffMembers.edition_id, target.edition_id), eq(staffMembers.active, true)));
      const hostCount = hosts.filter((row) => this.isHostRoles(this.staffRolesOf(row))).length;
      if (hostCount <= 1) {
        throw new RosterError('Cannot remove the last host', 'FORBIDDEN');
      }
    }
  }

  async listStaff(edition_id: number) {
    const rows = await this.db.dbRead
      .select({
        id: staffMembers.id,
        edition_id: staffMembers.edition_id,
        user_id: staffMembers.user_id,
        roles: staffMembers.roles,
        permissions: staffMembers.permissions,
        scopeType: staffMembers.scopeType,
        regionCodes: staffMembers.regionCodes,
        division_id: staffMembers.division_id,
        hostGuildId: staffMembers.hostGuildId,
        active: staffMembers.active,
        createdAt: staffMembers.createdAt,
        updatedAt: staffMembers.updatedAt,
        username: users.username,
        discordId: users.discordId,
        osuId: users.osuId,
        avatarUrl: users.avatarUrl,
        countryCode: users.countryCode,
        profile: users.profile,
      })
      .from(staffMembers)
      .innerJoin(users, eq(staffMembers.user_id, users.id))
      .where(eq(staffMembers.edition_id, edition_id))
      .orderBy(asc(staffMembers.createdAt));

    return rows.map((row) => {
      const profile =
        row.profile !== null && typeof row.profile === 'object' && !Array.isArray(row.profile)
          ? (row.profile as Record<string, unknown>)
          : {};
      const discord =
        profile.discordIdentity !== null
        && typeof profile.discordIdentity === 'object'
        && !Array.isArray(profile.discordIdentity)
          ? (profile.discordIdentity as Record<string, unknown>)
          : {};
      const osu =
        profile.osuIdentity !== null
        && typeof profile.osuIdentity === 'object'
        && !Array.isArray(profile.osuIdentity)
          ? (profile.osuIdentity as Record<string, unknown>)
          : {};
      const { profile: _profile, ...rest } = row;
      return {
        ...rest,
        discordUsername:
          typeof discord.username === 'string' && discord.username.trim()
            ? discord.username.trim()
            : row.discordId ? row.username : null,
        discordAvatarUrl: typeof discord.avatarUrl === 'string' ? discord.avatarUrl : null,
        osuUsername: typeof osu.username === 'string' && osu.username.trim()
          ? osu.username.trim()
          : null,
        osuAvatarUrl: typeof osu.avatarUrl === 'string' ? osu.avatarUrl : null,
      };
    });
  }

  async hasManageAll(edition_id: number, user_id: number): Promise<boolean> {
    const [staff] = await this.db.dbRead.select().from(staffMembers)
      .where(and(eq(staffMembers.edition_id, edition_id), eq(staffMembers.user_id, user_id), eq(staffMembers.active, true))).limit(1);
    if (!staff) return false;
    const roles = (Array.isArray(staff.roles) ? staff.roles : []).filter(
      (r): r is StaffRole => typeof r === 'string' && (Object.values(StaffRole) as string[]).includes(r),
    );
    return staffHasCapability(roles, StaffCapability.ManageAll);
  }

  async createInvite(input: CreateInviteDto) {
    const [existing] = await this.db.dbRead.select().from(teamInvites)
      .where(and(eq(teamInvites.team_id, input.team_id), eq(teamInvites.user_id, input.user_id))).limit(1);
    if (existing?.status === 'pending') return existing;
    const [invite] = existing
      ? await this.db.dbWrite.update(teamInvites).set({ ...input, status: 'pending', respondedAt: null, updatedAt: new Date() })
        .where(eq(teamInvites.id, existing.id)).returning()
      : await this.db.dbWrite.insert(teamInvites).values(input).returning();
    if (!invite) throw new RosterError('Invite could not be created');
    await this.audit({ action: 'invite.create', entityType: 'team_invite', entityId: String(invite.id), after: invite });
    return invite;
  }

  /**
   * Opens an invite, or a join request when the player is the one asking. When the other
   * side was already waiting for exactly this, both agree and the player joins at once.
   */
  private async openInvite(input: { team_id: number; user_id: number; invited_by: number }) {
    const [existing] = await this.db.dbRead.select().from(teamInvites)
      .where(and(eq(teamInvites.team_id, input.team_id), eq(teamInvites.user_id, input.user_id))).limit(1);
    if (existing?.status === 'pending' && isJoinRequest(existing) !== isJoinRequest(input)) {
      return this.completeInvite(existing, true);
    }
    const invite = await this.createInvite(input);
    if (!isJoinRequest(input) && existing?.status !== 'pending') await this.notifyInvite(invite);
    return invite;
  }

  private async notifyInvite(invite: TeamInvite) {
    if (!this.inviteNotifier) return;
    const [row] = await this.db.dbRead.select({
      discord_id: users.discordId,
      teamName: teams.name,
      edition_id: editions.id,
      editionName: editions.name,
      tournament_id: editions.tournament_id,
      settings: tournaments.settings,
    }).from(teams)
      .innerJoin(editions, eq(teams.edition_id, editions.id))
      .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
      .innerJoin(users, eq(users.id, invite.user_id))
      .where(eq(teams.id, invite.team_id)).limit(1);
    if (!row?.discord_id) return;
    try {
      await this.inviteNotifier({
        user_id: invite.user_id,
        discord_id: row.discord_id,
        teamName: row.teamName,
        edition: { id: row.edition_id, name: row.editionName, tournament_id: row.tournament_id },
        language: noticeLanguage(row.settings),
      });
    } catch (error) {
      // The invite is already on the player's My team page: a failed DM must not undo it.
      console.warn(JSON.stringify({
        service: 'roster',
        level: 'warn',
        message: 'team invite notification failed',
        inviteId: invite.id,
        error: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  /** Captain invites one player by osu! id or username. */
  async invitePlayer(edition_id: number, captain_id: number, member: string) {
    const edition = await this.assertPlayersFormTeams(edition_id);
    const team_id = (await this.playerOf(edition_id, captain_id))?.team_id;
    if (team_id == null || (await this.requireTeam(team_id)).captain_id !== captain_id) {
      throw new RosterError('Only the captain can invite players', 'FORBIDDEN');
    }
    const [user_id] = await this.resolveMemberUserIds([member.trim()], captain_id);
    if (user_id == null) throw new RosterError('You are already on the team', 'INVALID');
    await this.assertWithoutTeam(edition_id, user_id);
    const cap = rosterCap(edition);
    if (await this.rosterSize(team_id) >= cap) {
      throw new RosterError(`Team is full (${cap} players)`, 'TEAM_FULL');
    }
    return this.openInvite({ team_id, user_id, invited_by: captain_id });
  }

  /**
   * A player or captain answers a pending invite. The invited player accepts or rejects an
   * invite and the captain cancels it; for a join request it is the other way around.
   */
  async respondInvite(id: number, actor_id: number, response: InviteResponse) {
    const invite = await this.getPendingInvite(id);
    const team = await this.requireTeam(invite.team_id);
    const isPlayer = invite.user_id === actor_id;
    const isCaptain = team.captain_id === actor_id;
    const [answers, withdraws] = isJoinRequest(invite) ? [isCaptain, isPlayer] : [isPlayer, isCaptain];
    if (response === 'cancel' ? !withdraws : !answers) {
      throw new RosterError('Invite belongs to another user', 'FORBIDDEN');
    }
    if (response !== 'accept') {
      return this.setInviteStatus(invite, response === 'cancel' ? 'cancelled' : 'rejected');
    }
    if (team.edition_id == null) {
      throw new RosterError('Standalone practice teams cannot accept competition invites', 'INVALID');
    }
    await this.assertPlayersFormTeams(team.edition_id);
    return this.completeInvite(invite, true);
  }

  /** Pending invites a visitor can act on: received, plus those of the team they lead. */
  async listMyInvites(edition_id: number, user_id: number) {
    const mine = await this.playerOf(edition_id, user_id);
    const [edition] = await this.db.dbRead.select().from(editions).where(eq(editions.id, edition_id)).limit(1);
    const open = edition?.status === 'registration'
      && normalizeTeamFormationMode(edition.teamFormationMode) === 'players';
    if (!edition || !open) return { canInvite: false, received: [], requests: [], sent: [] };

    const rows = await this.db.dbRead.select({
      id: teamInvites.id,
      user_id: teamInvites.user_id,
      invited_by: teamInvites.invited_by,
      team_id: teams.id,
      teamName: teams.name,
      teamLogoUrl: teams.logoUrl,
      captain_id: teams.captain_id,
      username: users.username,
      avatarUrl: users.avatarUrl,
    }).from(teamInvites)
      .innerJoin(teams, eq(teamInvites.team_id, teams.id))
      .innerJoin(users, eq(teamInvites.user_id, users.id))
      .where(and(
        eq(teams.edition_id, edition_id),
        eq(teamInvites.status, 'pending'),
        or(isNull(teamInvites.expiresAt), gt(teamInvites.expiresAt, new Date())),
        or(eq(teamInvites.user_id, user_id), eq(teams.captain_id, user_id)),
      ))
      .orderBy(asc(teamInvites.createdAt));
    const team = mine?.team_id != null ? await this.getTeam(mine.team_id) : null;
    const leads = team?.captain_id === user_id;
    const ofTeam = rows.filter((row) => leads && row.team_id === team?.id);
    return {
      canInvite: leads && await this.rosterSize(team!.id) < rosterCap(edition),
      received: mine?.team_id == null ? rows.filter((row) => row.user_id === user_id && !isJoinRequest(row)) : [],
      requests: ofTeam.filter(isJoinRequest),
      sent: ofTeam.filter((row) => !isJoinRequest(row)),
    };
  }

  async acceptInvite(id: number, user_id?: number) {
    const invite = await this.getPendingInvite(id);
    if (user_id && invite.user_id !== user_id) throw new RosterError('Invite belongs to another user', 'FORBIDDEN');
    return this.completeInvite(invite, false);
  }

  /** `register`: the player agreed themselves, so accepting also signs them up. */
  private async completeInvite(invite: TeamInvite, register: boolean) {
    if (invite.expiresAt && invite.expiresAt <= new Date()) throw new RosterError('Invite has expired', 'EXPIRED');
    const team = await this.requireTeam(invite.team_id);
    if (team.edition_id == null) {
      throw new RosterError('Standalone practice teams cannot accept competition invites', 'INVALID');
    }
    let player = await this.playerOf(team.edition_id, invite.user_id);
    if (player?.team_id != null && player.team_id !== team.id) {
      throw new RosterError('That player already belongs to a team', 'DUPLICATE');
    }
    if (!player) {
      if (!register) throw new RosterError('Invited user is not registered', 'NOT_FOUND');
      player = await this.registerPlayer(team.edition_id, invite.user_id);
    }
    await this.assignToTeam(player.id, team.id);
    return this.setInviteStatus(invite, 'accepted');
  }

  async rejectInvite(id: number, user_id?: number) {
    const invite = await this.getPendingInvite(id);
    if (user_id && invite.user_id !== user_id) throw new RosterError('Invite belongs to another user', 'FORBIDDEN');
    return this.setInviteStatus(invite, 'rejected');
  }

  async cancelInvite(id: number) {
    const invite = await this.getPendingInvite(id);
    return this.setInviteStatus(invite, 'cancelled');
  }

  listInvites(team_id: number) {
    return this.db.dbRead.select().from(teamInvites).where(eq(teamInvites.team_id, team_id))
      .orderBy(asc(teamInvites.createdAt));
  }

  async screenPlayer(input: ScreenPlayerDto, options: { quiet?: boolean } = {}) {
    await this.assertEditionStage(input.edition_id, ['screening']);
    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, input.player_id)).limit(1);
    if (!player) throw new RosterError('Player not found', 'NOT_FOUND');
    if (player.edition_id !== input.edition_id) throw new RosterError('Player belongs to another edition', 'EDITION_MISMATCH');
    const [existing] = await this.db.dbRead.select().from(screenings)
      .where(and(eq(screenings.edition_id, input.edition_id), eq(screenings.player_id, input.player_id))).limit(1);
    const values = { ...input, reviewedAt: input.status === 'pending' ? null : new Date(), updatedAt: new Date() };
    const [screening] = existing
      ? await this.db.dbWrite.update(screenings).set(values).where(eq(screenings.id, existing.id)).returning()
      : await this.db.dbWrite.insert(screenings).values(values).returning();
    if (!screening) throw new RosterError('Screening could not be saved');
    if (!options.quiet) {
      await this.audit({ action: 'screening.save', entityType: 'screening', entityId: String(screening.id), before: existing, after: screening });
    }
    return screening;
  }

  async revertScreening(id: number) {
    const [before] = await this.db.dbRead.select().from(screenings).where(eq(screenings.id, id)).limit(1);
    if (!before) throw new RosterError('Screening not found', 'NOT_FOUND');
    await this.assertEditionStage(before.edition_id, ['screening'], 'SCREENING_CLOSED');
    if (before.status === 'pending') return before;
    const [updated] = await this.db.dbWrite.update(screenings)
      .set({ status: 'pending', result: {}, notes: null, reviewedAt: null, updatedAt: new Date() })
      .where(eq(screenings.id, id)).returning();
    await this.audit({ action: 'screening.revert', entityType: 'screening', entityId: String(id), before, after: updated });
    return updated;
  }

  listScreenings(edition_id: number) {
    return this.db.dbRead.select().from(screenings).where(eq(screenings.edition_id, edition_id))
      .orderBy(asc(screenings.createdAt));
  }

  async finalizeScreening(
    id: number,
    status: 'approved' | 'rejected',
    input: {
      reviewer_id?: number | null;
      result?: Record<string, unknown>;
      notes?: string | null;
      appealable?: boolean;
    },
    options: { quiet?: boolean } = {},
  ) {
    const [before] = await this.db.dbRead.select().from(screenings).where(eq(screenings.id, id)).limit(1);
    if (!before) throw new RosterError('Screening not found', 'NOT_FOUND');
    await this.assertEditionStage(before.edition_id, ['screening'], 'SCREENING_CLOSED');
    const [updated] = await this.db.dbWrite.update(screenings).set({
      ...input,
      status,
      reviewedAt: new Date(),
      updatedAt: new Date(),
    }).where(eq(screenings.id, id)).returning();
    if (before.player_id != null) {
      await this.db.dbWrite.update(players).set({
        status: status === 'approved' ? 'accepted' : 'rejected',
        updatedAt: new Date(),
      }).where(eq(players.id, before.player_id));
    }
    if (!options.quiet) {
      await this.audit({ action: 'screening.finalize', entityType: 'screening', entityId: String(id), before, after: updated });
    }
    return updated;
  }

  /**
   * Enqueue a single worker job that auto-approves pending players who pass
   * edition eligibility. Returns the job_run row for progress polling.
   */
  async enqueueAutoScreen(
    edition_id: number,
    queue: { add: (name: string, data: unknown, options?: { jobId?: string }) => Promise<{ id?: string }> },
  ) {
    await this.assertEditionStage(edition_id, ['screening'], 'SCREENING_CLOSED');
    const event_id = randomUUID();
    const [run] = await this.db.dbWrite.insert(jobRuns).values({
      jobName: QUEUE_NAMES.rosterAutoScreen,
      status: 'queued',
      input: { edition_id, event_id, mode: 'approve_passers' },
      output: { total: 0, done: 0, approved: 0, skipped: 0, failed: 0 },
    }).returning();
    if (!run) throw new RosterError('Job run could not be created');
    const payload = {
      event_id,
      edition_id,
      job_run_id: run.id,
      mode: 'approve_passers' as const,
    };
    const job = await queue.add(QUEUE_NAMES.rosterAutoScreen, payload, { jobId: event_id });
    const [updated] = await this.db.dbWrite.update(jobRuns)
      .set({ jobId: String(job.id ?? event_id), updatedAt: new Date() })
      .where(eq(jobRuns.id, run.id))
      .returning();
    await this.audit({
      action: 'screening.auto_approve.enqueue',
      entityType: 'edition',
      entityId: String(edition_id),
      after: payload,
    });
    return updated ?? { ...run, jobId: String(job.id ?? event_id) };
  }

  getJobRun(id: number) {
    return this.db.dbRead.select().from(jobRuns).where(eq(jobRuns.id, id)).limit(1)
      .then((rows) => rows[0] ?? null);
  }

  /**
   * Worker entry: approve every pending player that passes edition rank/country rules.
   * Progress goes over WS (`screening.auto_approve.progress`); job_runs is updated sparingly.
   */
  async runAutoScreen(
    edition_id: number,
    options: {
      job_run_id?: number;
      onProgress?: (progress: RosterAutoScreenProgress) => Promise<void> | void;
    } = {},
  ) {
    await this.assertEditionStage(edition_id, ['screening'], 'SCREENING_CLOSED');
    const [edition] = await this.db.dbRead.select().from(editions).where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');

    const allPlayers = await this.db.dbRead.select().from(players)
      .where(eq(players.edition_id, edition_id))
      .orderBy(asc(players.id));
    const existingScreenings = await this.listScreenings(edition_id);
    const screeningByPlayer = new Map(
      existingScreenings
        .filter((row) => row.player_id != null)
        .map((row) => [row.player_id as number, row]),
    );

    const pending = allPlayers.filter((player) => {
      const screening = screeningByPlayer.get(player.id);
      return !screening || screening.status === 'pending';
    });

    const progress: RosterAutoScreenProgress = {
      total: pending.length,
      done: 0,
      approved: 0,
      skipped: 0,
      failed: 0,
    };
    const room = `edition:${edition_id}`;
    const persistEvery = 25;
    const publish = async (forcePersist = false) => {
      const shouldPersist = forcePersist
        || progress.done === 0
        || progress.done === progress.total
        || progress.done % persistEvery === 0;
      if (shouldPersist && options.job_run_id != null) {
        await this.db.dbWrite.update(jobRuns).set({
          output: progress,
          updatedAt: new Date(),
        }).where(eq(jobRuns.id, options.job_run_id));
      }
      await publishRealtime({
        room,
        event: 'screening.auto_approve.progress',
        data: {
          edition_id,
          job_run_id: options.job_run_id ?? null,
          status: progress.done >= progress.total ? 'completed' : 'running',
          ...progress,
        },
      });
      await options.onProgress?.(progress);
    };
    await publish(true);

    for (const player of pending) {
      try {
        const check = checkEditionEligibility(edition, {
          rank: player.rank,
          bws: player.bws,
          tier: player.tier,
          country: player.country,
          profile: player.profile,
        });
        if (!check.ok) {
          progress.skipped += 1;
          progress.done += 1;
          await publish();
          continue;
        }
        let screening = screeningByPlayer.get(player.id);
        if (!screening) {
          screening = await this.screenPlayer({
            edition_id,
            player_id: player.id,
            status: 'pending',
            result: {},
          }, { quiet: true });
        }
        await this.finalizeScreening(screening.id, 'approved', {
          result: { auto: true, reasons: [] },
        }, { quiet: true });
        progress.approved += 1;
      } catch {
        progress.failed += 1;
      }
      progress.done += 1;
      await publish();
    }

    await publish(true);
    await this.audit({
      action: 'screening.auto_approve.complete',
      entityType: 'edition',
      entityId: String(edition_id),
      after: {
        edition_id,
        job_run_id: options.job_run_id ?? null,
        status: 'completed',
        ...progress,
      },
      metadata: { edition_id },
    });
    return progress;
  }

  listAppeals(edition_id: number) {
    return this.db.dbRead.select().from(screenings).where(and(
      eq(screenings.edition_id, edition_id),
      isNotNull(screenings.appealStatus),
    )).orderBy(asc(screenings.updatedAt));
  }

  /** Go repairRoster replace: swap outgoing (on team) with incoming (teamless). */
  async repairRoster(input: {
    team_id: number;
    outgoing_player_id: number;
    incoming_player_id: number;
  }) {
    const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, input.team_id)).limit(1);
    if (!team) throw new RosterError('Team not found', 'NOT_FOUND');
    const [outgoing] = await this.db.dbRead.select().from(players).where(eq(players.id, input.outgoing_player_id)).limit(1);
    const [incoming] = await this.db.dbRead.select().from(players).where(eq(players.id, input.incoming_player_id)).limit(1);
    if (!outgoing || !incoming) throw new RosterError('Player not found', 'NOT_FOUND');
    if (outgoing.team_id !== team.id) throw new RosterError('Outgoing player is not on this team', 'INVALID_STATE');
    if (incoming.team_id) throw new RosterError('Incoming player already has a team', 'INVALID_STATE');
    if (outgoing.edition_id !== team.edition_id || incoming.edition_id !== team.edition_id) {
      throw new RosterError('Player and team belong to different editions', 'EDITION_MISMATCH');
    }
    await this.releaseFromTeam(outgoing.id);
    // A swap keeps the size, also on a team that staff let grow past the cap.
    const updatedIncoming = await this.assignToTeam(incoming.id, team.id, outgoing.isReserve, {
      force: true,
      reason: `Replaces player ${outgoing.id}`,
    });
    await this.audit({
      action: 'roster.repair',
      entityType: 'team',
      entityId: String(team.id),
      after: { outgoing_player_id: outgoing.id, incoming_player_id: incoming.id },
    });
    return { ok: true, team, outgoing, incoming: updatedIncoming };
  }

  /** Go rostersTransfer — accepted player to target team. */
  async transferRoster(input: {
    player_id: number;
    to_team_id: number;
    as_reserve?: boolean;
  } & RosterOverride) {
    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, input.player_id)).limit(1);
    if (!player) throw new RosterError('Player not found', 'NOT_FOUND');
    if (player.status !== 'accepted' && player.status !== 'registered') {
      throw new RosterError('Player must be accepted to transfer', 'INVALID_STATE');
    }
    return this.assignToTeam(input.player_id, input.to_team_id, input.as_reserve ?? false, input);
  }

  /**
   * Snake-draft free agents, best rank first, into auto teams. Open spots of existing teams
   * are filled together with the new teams, and whoever is left becomes a reserve. With tiers,
   * every team gets its share of each one.
   */
  async balanceFreeAgents(edition_id: number, includeExistingTeams = false) {
    const [edition] = await this.db.dbRead.select().from(editions).where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    const teamSize = Math.max(1, edition.teamSize);
    const cap = rosterCap(edition);

    const pool = await this.db.dbRead.select().from(players).where(and(
      eq(players.edition_id, edition_id),
      eq(players.status, 'accepted'),
      isNull(players.team_id),
    )).orderBy(sql`${players.rank} asc nulls last`, asc(players.createdAt), asc(players.id));

    let teamRows = await this.listTeamsByEdition(edition_id);
    const allTeamNames = teamRows.map((t) => String(t.name ?? ''));
    if (!includeExistingTeams) teamRows = teamRows.filter((t) => t.source === 'auto');

    let playersAssigned = 0;
    let teamsCreated = 0;

    const deal = async (targets: { id: number; open: number }[], isReserve: boolean) => {
      for (const index of snakeOrder(targets.map((target) => target.open), pool.length)) {
        await this.assignToTeam(pool.shift()!.id, targets[index]!.id, isReserve);
        playersAssigned += 1;
      }
    };

    const members = teamRows.length
      ? await this.db.dbRead.select().from(players).where(inArray(players.team_id, teamRows.map((team) => team.id)))
      : [];
    const sizes = new Map(teamRows.map((team) => [team.id, { starters: 0, total: 0 }]));
    for (const member of members) {
      const size = sizes.get(member.team_id!);
      if (!size) continue;
      size.total += 1;
      if (!member.isReserve) size.starters += 1;
    }

    const rules = readRosterRules(edition.settings);
    if (rules?.tiers.length) {
      const dealt = await this.dealByTier({
        edition_id, cap, rules, pool, members,
        teamIds: teamRows.map((team) => team.id),
        newTeamName: (created) => nextAutoTeamName(allTeamNames, created),
      });
      return this.recordBalance(edition_id, dealt);
    }

    // Emptiest teams first; with too few players, complete some teams instead of none.
    const targets: { id: number; open: number }[] = [];
    let available = pool.length;
    for (const [id, size] of [...sizes].sort(([, a], [, b]) => a.starters - b.starters)) {
      const open = Math.min(teamSize - size.starters, cap - size.total, available);
      if (open <= 0) continue;
      targets.push({ id, open });
      size.total += open;
      available -= open;
    }
    for (; available >= teamSize; available -= teamSize) {
      const name = nextAutoTeamName(allTeamNames, teamsCreated);
      teamsCreated += 1;
      const team = await this.createTeam({ edition_id, name, source: 'auto', status: 'active' });
      targets.push({ id: team.id, open: teamSize });
      sizes.set(team.id, { starters: teamSize, total: teamSize });
    }
    await deal(targets, false);
    await deal([...sizes].map(([id, size]) => ({ id, open: cap - size.total })), true);

    return this.recordBalance(edition_id, { teamsCreated, playersAssigned, remaining: pool.length });
  }

  /**
   * One snake per tier, best value first: existing teams get what they lack, then as many
   * complete teams as the scarcest tier allows. Players left over stay free.
   */
  private async dealByTier(input: {
    edition_id: number;
    cap: number;
    rules: RosterRules;
    pool: Array<typeof players.$inferSelect>;
    members: Array<typeof players.$inferSelect>;
    teamIds: number[];
    newTeamName: (created: number) => string;
  }) {
    const { rules, cap } = input;
    const free = new Map(rules.tiers.map((tier) => [
      tier.name,
      input.pool.filter((player) => player.tier === tier.name).sort(bestFirst(rules)),
    ]));
    const targets = input.teamIds.map((id) => {
      const roster = input.members.filter((member) => member.team_id === id);
      return { id, room: cap - roster.length, tiers: teamComposition(rules, roster.map((member) => member.tier)) };
    });
    // Without a maximum, a tier gives each team its minimum.
    const share = (tier: { min: number; max: number | null }) => tier.max ?? tier.min;
    const spare = rules.tiers.map((tier) => ({
      name: tier.name,
      perTeam: share(tier.perTeam),
      free: Math.max(0, free.get(tier.name)!.length - targets.reduce((sum, target) => {
        const slot = target.tiers.find((entry) => entry.name === tier.name)!;
        return sum + Math.max(0, share(slot) - slot.count);
      }, 0)),
    }));
    const teamsCreated = completeTeams(spare);
    for (let created = 0; created < teamsCreated; created += 1) {
      const team = await this.createTeam({
        edition_id: input.edition_id, name: input.newTeamName(created), source: 'auto', status: 'active',
      });
      targets.push({ id: team.id, room: cap, tiers: teamComposition(rules, []) });
    }
    let playersAssigned = 0;
    for (const [turn, tier] of rules.tiers.entries()) {
      const list = free.get(tier.name)!;
      // Alternating the first team keeps one from getting the best player of every tier.
      const order = turn % 2 === 0 ? targets : [...targets].reverse();
      const open = order.map((target) => {
        const slot = target.tiers.find((entry) => entry.name === tier.name)!;
        return Math.min(target.room, Math.max(0, share(slot) - slot.count));
      });
      for (const index of snakeOrder(open, list.length)) {
        await this.assignToTeam(list.shift()!.id, order[index]!.id, false);
        order[index]!.room -= 1;
        playersAssigned += 1;
      }
    }
    return { teamsCreated, playersAssigned, remaining: input.pool.length - playersAssigned };
  }

  private async recordBalance(
    edition_id: number,
    { teamsCreated, playersAssigned, remaining }: { teamsCreated: number; playersAssigned: number; remaining: number },
  ) {
    const result = {
      teams_created: teamsCreated,
      players_assigned: playersAssigned,
      remaining,
      teamsCreated,
      playersAssigned,
      edition_id,
    };
    await this.audit({
      action: 'team.balance_free_agents',
      entityType: 'edition',
      entityId: String(edition_id),
      after: result,
      metadata: { edition_id },
    });
    return result;
  }

  private async loadScreeningAnnounceContext(
    edition_id: number,
    frontendBaseUrl: string,
  ): Promise<{
    edition: typeof editions.$inferSelect
    tournament_short: string
    settings: Record<string, unknown>
    template: string
    buildInput: ScreeningAnnounceBuildInput
    defaultChannelId: string
  }> {
    const [row] = await this.db.dbRead.select({
      edition: editions,
      tournament_short: tournaments.shortName,
      tournamentSettings: tournaments.settings,
    }).from(editions)
      .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
      .where(eq(editions.id, edition_id))
      .limit(1);
    if (!row) throw new RosterError('Edition not found', 'NOT_FOUND');

    const language = noticeLanguage(row.tournamentSettings);
    const settings = asJson(row.edition.settings);
    const notifyMessages = asJson(settings.notify_messages);
    const template = typeof notifyMessages.screening_results === 'string'
      ? notifyMessages.screening_results
      : defaultScreeningAnnounceTemplate(language);

    const playerRows = await this.listPlayers(edition_id);
    const teamRows = await this.listTeamsByEdition(edition_id);
    const screeningRows = await this.listScreenings(edition_id);
    const userIds = [...new Set(playerRows.map((p) => p.user_id))];
    const userRows = userIds.length === 0
      ? []
      : await this.db.dbRead.select().from(users).where(inArray(users.id, userIds));
    const usersById = new Map(userRows.map((u) => [u.id, {
      username: u.username,
      discordId: u.discordId,
    }]));

    const link = `${frontendBaseUrl.replace(/\/$/, '')}/${language}/tournaments/${row.edition.tournament_id}/editions/${row.edition.id}/players`;
    const buildInput: ScreeningAnnounceBuildInput = {
      editionName: row.edition.name,
      editionLink: link,
      teamSize: Math.max(1, row.edition.teamSize ?? 1),
      players: playerRows.map((p) => ({
        id: p.id,
        user_id: p.user_id,
        status: p.status,
        team_id: p.team_id,
      })),
      teams: teamRows.map((t) => ({ id: t.id, name: t.name })),
      screenings: screeningRows.map((s) => ({
        player_id: s.player_id,
        status: s.status,
        appealable: s.appealable,
      })),
      usersById,
      freeAgentLabel: language === 'es' ? 'Agente libre' : 'Free Agent',
    };

    return {
      edition: row.edition,
      tournament_short: row.tournament_short,
      settings,
      template,
      buildInput,
      defaultChannelId: resolveAnnounceChannelId(asJson(settings.discordSetup)),
    };
  }

  async getScreeningAnnounceTemplate(edition_id: number, opts?: { frontendBaseUrl?: string }) {
    const frontendBaseUrl = opts?.frontendBaseUrl ?? process.env.FRONTEND_URL ?? 'http://localhost:3000';
    const ctx = await this.loadScreeningAnnounceContext(edition_id, frontendBaseUrl);
    const { summary, preview } = buildDefaultScreeningAnnouncePreview(ctx.buildInput, ctx.template);
    return {
      template: ctx.template,
      preview,
      default_channel_id: ctx.defaultChannelId || undefined,
      team_size: summary.team_size,
      appealable: summary.appealable,
      non_appealable: summary.non_appealable,
      summary,
      sent_at: typeof ctx.settings.screening_results_sent_at === 'string'
        ? ctx.settings.screening_results_sent_at
        : undefined,
      message_id: typeof ctx.settings.screening_results_message_id === 'string'
        ? ctx.settings.screening_results_message_id
        : undefined,
      appeals_open: ctx.settings.appeals_open === true,
      vars: [
        'edition.name', 'accepted.count', 'screened.count', 'team.count', 'player.total',
        'edition.link', 'appealable.list', 'non_appealable.list', 'appealable.mentions', 'non_appealable.mentions',
      ],
    };
  }

  async announceScreeningResults(
    edition_id: number,
    input: {
      message?: string
      resend?: boolean
      dry_run?: boolean
      channel_id?: string
      delivery?: 'bot' | 'manual'
    },
    opts: { frontendBaseUrl: string; postMessage?: (channelId: string, content: string) => Promise<string | undefined> },
  ) {
    const ctx = await this.loadScreeningAnnounceContext(edition_id, opts.frontendBaseUrl);
    const settings = ctx.settings;
    const sentAt = typeof settings.screening_results_sent_at === 'string'
      ? settings.screening_results_sent_at
      : undefined;
    if (sentAt && !input.resend && !input.dry_run) {
      return {
        already_sent: true,
        sent_at: sentAt,
        message_id: typeof settings.screening_results_message_id === 'string'
          ? settings.screening_results_message_id
          : undefined,
      };
    }

    const source = typeof input.message === 'string' && input.message.trim()
      ? input.message
      : ctx.template;
    const built = buildDefaultScreeningAnnouncePreview(ctx.buildInput, ctx.template);
    const summary = built.summary;
    // Expand leftover placeholders; already-resolved Discord bodies pass through unchanged.
    const finalPreview = expandScreeningAnnounceTemplate(source, summary, {
      editionName: ctx.buildInput.editionName,
      editionLink: ctx.buildInput.editionLink,
    });

    const delivery = input.delivery ?? 'bot';
    const channelId = resolveAnnounceChannelId(
      asJson(settings.discordSetup),
      input.channel_id,
    );

    if (input.dry_run) {
      return {
        preview: finalPreview,
        summary,
        channel_id: channelId || undefined,
        default_channel_id: ctx.defaultChannelId || undefined,
        team_size: summary.team_size,
        appealable: summary.appealable,
        non_appealable: summary.non_appealable,
        appeals_open: false,
      };
    }

    const notifyMessages = asJson(settings.notify_messages);
    if (input.message?.trim()) {
      // Persist the editable body the host confirmed (expanded Discord text).
      notifyMessages.screening_results = input.message;
    }

    let messageId: string | undefined;
    if (delivery === 'bot') {
      if (!channelId) {
        throw new RosterError('Select a Discord channel to announce with the bot', 'CHANNEL_REQUIRED');
      }
      if (!opts.postMessage) {
        throw new RosterError('Discord bot is not configured', 'DISCORD_BOT_UNAVAILABLE');
      }
      messageId = await opts.postMessage(channelId, finalPreview);
      if (!messageId) {
        throw new RosterError('Discord failed to post the announcement', 'DISCORD_POST_FAILED');
      }
    }

    const nowIso = new Date().toISOString();
    const announced = {
      notify_messages: notifyMessages,
      appeals_open: true,
      screening_results_sent_at: nowIso,
      ...(messageId ? { screening_results_message_id: messageId } : {}),
    };
    await this.db.dbWrite.update(editions).set({
      // Posting took a while: only these keys, so settings saved meanwhile stay.
      settings: sql`coalesce(${editions.settings}, '{}'::jsonb) || ${JSON.stringify(announced)}::jsonb`,
      updatedAt: new Date(),
    }).where(eq(editions.id, edition_id));

    await this.audit({
      action: 'screening.announce',
      entityType: 'edition',
      entityId: String(edition_id),
      after: {
        channel_id: delivery === 'bot' ? channelId : undefined,
        delivery,
        message_id: messageId,
        summary,
      },
      metadata: { edition_id },
    });

    return {
      sent_at: nowIso,
      message_id: messageId,
      preview: finalPreview,
      summary,
      appeals_open: true,
      channel_id: delivery === 'bot' ? (channelId || undefined) : undefined,
      delivery,
    };
  }

  private async getPendingInvite(id: number) {
    const [invite] = await this.db.dbRead.select().from(teamInvites).where(eq(teamInvites.id, id)).limit(1);
    if (!invite) throw new RosterError('Invite not found', 'NOT_FOUND');
    if (invite.status !== 'pending') throw new RosterError('Invite is no longer pending', 'INVALID_STATE');
    return invite;
  }

  private async setInviteStatus(invite: typeof teamInvites.$inferSelect, status: string) {
    const [updated] = await this.db.dbWrite.update(teamInvites)
      .set({ status, respondedAt: new Date(), updatedAt: new Date() }).where(eq(teamInvites.id, invite.id)).returning();
    await this.audit({ action: `invite.${status}`, entityType: 'team_invite', entityId: String(invite.id), before: invite, after: updated });
    return updated;
  }
}
