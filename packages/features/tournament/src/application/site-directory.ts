import {
  asRecord,
  parseUserId,
  pickTournamentBrandAssets,
  resolveEditionBrandMedia,
} from '@osutourney/contracts';
import {
  divisions,
  editions,
  matches,
  players,
  rounds,
  phases,
  staffMembers,
  teams,
  tournaments,
  users,
  type Database,
} from '@osutourney/database';
import { and, asc, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { DomainError } from '@osutourney/domain-kit';

const asObject = asRecord;

/** Avatars shown on the edition card; the card renders `players - n` as "+N". */
const PARTICIPANT_PREVIEW_LIMIT = 8;

const STATUS_PRIORITY: Record<string, number> = {
  active: 0,
  assignment: 1,
  screening: 2,
  registration: 3,
  completed: 4,
  // Legacy aliases kept for older rows.
  ongoing: 0,
  registrations: 3,
  scheduled: 3,
  archived: 5,
  draft: 6,
};

/** Public directory only lists tournaments that have at least one non-draft edition. */
const HAS_PUBLIC_EDITION = sql`exists (
  select 1 from editions e
  where e.tournament_id = ${tournaments.id} and e.status <> 'draft'
)`;

type DirectorySearch = {
  page?: number;
  limit?: number;
  guild_id?: string;
  name?: string;
  teamSize?: string;
  country?: string;
  timezone?: string;
  gamemode?: string;
  rank?: string;
};

function directoryTimezone(editionSettings: unknown, tournamentSettings: unknown): string {
  const own = asObject(editionSettings).timezone;
  const inherited = asObject(tournamentSettings).timezone;
  const value = typeof own === 'string' && own.trim() ? own.trim() : typeof inherited === 'string' ? inherited.trim() : '';
  return value || 'UTC';
}

function directoryCountries(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim().toUpperCase()).filter(Boolean);
}

function featuredMatchesFilters(
  edition: typeof editions.$inferSelect,
  tournamentSettings: unknown,
  input: DirectorySearch,
): boolean {
  if (input.teamSize && String(edition.teamSize) !== input.teamSize) return false;
  if (input.gamemode && edition.gamemode !== input.gamemode) return false;
  if (input.country && !directoryCountries(edition.countries).includes(input.country.toUpperCase())) return false;
  if (input.timezone && directoryTimezone(edition.settings, tournamentSettings) !== input.timezone) return false;
  const rank = Number(input.rank);
  if (input.rank && Number.isFinite(rank)) {
    if (edition.minRank != null && rank < edition.minRank) return false;
    if (edition.maxRank != null && rank > edition.maxRank) return false;
  }
  return true;
}

async function featuredEditionsByTournament(db: Database, tournamentIds: number[]) {
  const picked = new Map<number, typeof editions.$inferSelect>();
  if (tournamentIds.length === 0) return picked;
  const rows = await db.select().from(editions).where(and(
    inArray(editions.tournament_id, tournamentIds),
    sql`${editions.status} <> 'draft'`,
  ));
  const grouped = new Map<number, Array<typeof editions.$inferSelect>>();
  for (const row of rows) {
    const list = grouped.get(row.tournament_id) ?? [];
    list.push(row);
    grouped.set(row.tournament_id, list);
  }
  for (const [tournamentId, list] of grouped) {
    const featured = [...list].sort((a, b) =>
      (STATUS_PRIORITY[a.status] ?? 99) - (STATUS_PRIORITY[b.status] ?? 99)
      || b.index - a.index,
    )[0];
    if (featured) picked.set(tournamentId, featured);
  }
  return picked;
}

export async function searchTournamentsPublic(db: Database, input: DirectorySearch) {
  const limit = Math.min(input.limit ?? 20, 200);
  const requestedPage = Math.max(input.page ?? 1, 1);
  const filters = [eq(tournaments.active, true), HAS_PUBLIC_EDITION];
  if (input.guild_id) filters.push(eq(tournaments.guild_id, input.guild_id));
  if (input.name) filters.push(ilike(tournaments.name, `%${input.name}%`));

  const tournamentRows = await db.select().from(tournaments)
    .where(and(...filters))
    .orderBy(asc(tournaments.name));
  const featured = await featuredEditionsByTournament(db, tournamentRows.map((row) => row.id));

  const teamSizes = new Set<string>();
  const countries = new Set<string>();
  const timezones = new Set<string>();
  const gamemodes = new Set<string>();
  const matched = tournamentRows.filter((tournament) => {
    const edition = featured.get(tournament.id);
    if (!edition) return false;
    teamSizes.add(String(edition.teamSize));
    for (const country of directoryCountries(edition.countries)) countries.add(country);
    timezones.add(directoryTimezone(edition.settings, tournament.settings));
    if (edition.gamemode) gamemodes.add(edition.gamemode);
    return featuredMatchesFilters(edition, tournament.settings, input);
  });

  const total = matched.length;
  const pages = Math.max(1, Math.ceil(total / limit) || 1);
  const page = Math.min(requestedPage, pages);
  const offset = (page - 1) * limit;
  return {
    items: matched.slice(offset, offset + limit),
    meta: {
      page,
      limit,
      total,
      pages,
      facets: {
        teamSizes: [...teamSizes].sort((a, b) => Number(a) - Number(b)),
        countries: [...countries].sort(),
        timezones: [...timezones].sort(),
        gamemodes: [...gamemodes].sort(),
      },
    },
  };
}

async function pickFeaturedEdition(
  db: Database,
  tournamentId: number,
  preferredEditionId?: number,
  options?: { includeDrafts?: boolean },
) {
  const includeDrafts = options?.includeDrafts ?? false;
  if (preferredEditionId) {
    const [row] = await db.select().from(editions).where(eq(editions.id, preferredEditionId)).limit(1);
    if (row && (includeDrafts || row.status !== 'draft')) return row;
  }
  const rows = await db.select().from(editions)
    .where(eq(editions.tournament_id, tournamentId))
    .orderBy(desc(editions.index));
  const visible = includeDrafts ? rows : rows.filter((row) => row.status !== 'draft');
  return visible.sort((a, b) =>
    (STATUS_PRIORITY[a.status] ?? 99) - (STATUS_PRIORITY[b.status] ?? 99)
    || b.index - a.index
  )[0];
}

export async function buildTournamentCards(
  db: Database,
  input: { tournament_ids?: number[]; edition_ids?: number[] },
  options?: { includeDrafts?: boolean; allowWithoutEdition?: boolean },
) {
  const includeDrafts = options?.includeDrafts ?? false;
  const allowWithoutEdition = options?.allowWithoutEdition ?? false;
  const tournamentIds = input.tournament_ids ?? [];
  const editionIds = input.edition_ids ?? [];
  if (tournamentIds.length + editionIds.length === 0) return [];
  if (tournamentIds.length + editionIds.length > 80) throw DomainError.invalid('max 80 ids per request');

  const preferredByTournament = new Map<number, number>();
  if (editionIds.length > 0) {
    const editionRows = await db.select().from(editions).where(inArray(editions.id, editionIds));
    for (const row of editionRows) preferredByTournament.set(row.tournament_id, row.id);
    for (const row of editionRows) {
      if (!tournamentIds.includes(row.tournament_id)) tournamentIds.push(row.tournament_id);
    }
  }

  if (tournamentIds.length === 0) return [];
  const tournamentRows = await db.select().from(tournaments).where(inArray(tournaments.id, tournamentIds));

  // One grouped query instead of a count per tournament.
  const editionCountRows = await db
    .select({ tournament_id: editions.tournament_id, total: count() })
    .from(editions)
    .where(and(
      inArray(editions.tournament_id, tournamentIds),
      includeDrafts ? undefined : sql`${editions.status} <> 'draft'`,
    ))
    .groupBy(editions.tournament_id);
  const editionCounts = new Map(editionCountRows.map((row) => [row.tournament_id, Number(row.total)]));

  const cards = [];
  for (const tournament of tournamentRows) {
    const edition = await pickFeaturedEdition(
      db,
      tournament.id,
      preferredByTournament.get(tournament.id),
      { includeDrafts },
    );
    if (!edition) {
      if (!allowWithoutEdition) continue;
      const brand = pickTournamentBrandAssets(tournament);
      const tournamentSettings = asObject(tournament.settings);
      cards.push({
        id: tournament.id,
        tournament_id: tournament.id,
        edition_id: null,
        edition_count: editionCounts.get(tournament.id) ?? 0,
        name: tournament.name,
        short_name: tournament.shortName,
        edition_name: null,
        icon: brand.icon,
        cover: brand.cover,
        banner: brand.banner,
        favicon: brand.favicon,
        is_verified: false,
        format: '',
        status: 'draft',
        gamemode: null,
        team_size: null,
        min_rank: null,
        max_rank: null,
        registration_opens_at: null,
        registration_closes_at: null,
        starts_at: null,
        ends_at: null,
        current_round: '',
        current_round_status: '',
        players: 0,
        teams: 0,
        matches: 0,
        guild_id: tournament.guild_id,
        hosts: [],
        participants: [],
        active: tournament.active,
        settings: {
          colors: asObject(tournamentSettings.colors),
          theme: asObject(tournamentSettings.theme),
          ...(tournamentSettings.background != null
            ? { background: tournamentSettings.background }
            : {}),
        },
      });
      continue;
    }

    const [playerCount] = await db.select({ count: count() }).from(players)
      .where(eq(players.edition_id, edition.id));
    const [teamCount] = await db.select({ count: count() }).from(teams)
      .where(eq(teams.edition_id, edition.id));
    const [matchCount] = await db.select({ count: count() }).from(matches)
      .where(eq(matches.edition_id, edition.id));

    const participantRows = await db.select({
      name: users.username,
      avatar: users.avatarUrl,
    }).from(players)
      .innerJoin(users, eq(users.id, players.user_id))
      .where(eq(players.edition_id, edition.id))
      .orderBy(asc(players.id))
      .limit(PARTICIPANT_PREVIEW_LIMIT);

    const roundRows = await db.select({ round: rounds })
      .from(rounds)
      .leftJoin(phases, eq(phases.id, rounds.phase_id))
      .leftJoin(divisions, eq(divisions.id, rounds.division_id))
      .where(or(eq(divisions.edition_id, edition.id), eq(phases.edition_id, edition.id)))
      .orderBy(asc(rounds.index));
    const current = roundRows.map((r) => r.round).find((r) => {
      const status = String(asObject(r.settings).status ?? '');
      return status === 'ongoing';
    }) ?? roundRows.map((r) => r.round).find((r) => {
      const status = String(asObject(r.settings).status ?? '');
      return status === 'upcoming' || status === 'pending' || !status;
    });

    const staff = await db.select({
      user_id: staffMembers.user_id,
      roles: staffMembers.roles,
      username: users.username,
      avatarUrl: users.avatarUrl,
    }).from(staffMembers)
      .innerJoin(users, eq(users.id, staffMembers.user_id))
      .where(and(eq(staffMembers.edition_id, edition.id), eq(staffMembers.active, true)));

    const hosts = staff
      .filter((row) => {
        const roles = Array.isArray(row.roles) ? row.roles as string[] : [];
        return roles.some((role) => ['host', 'co_host', 'admin'].includes(String(role)));
      })
      .map((row) => {
        const roles = Array.isArray(row.roles) ? row.roles as string[] : [];
        return {
          name: row.username,
          avatar: row.avatarUrl,
          role: roles.includes('host') ? 'host' : 'co_host',
        };
      });

    const settings = asObject(tournament.settings);
    const editionSettings = asObject(edition.settings);
    // Brand media comes from the tournament (live editions) or the edition snapshot
    // (`settings.branding`, written on -> completed). Portal edition uploads do not feed cards.
    const portal = asObject(edition.portal);
    const { icon, cover, banner, favicon } = resolveEditionBrandMedia({
      status: edition.status,
      editionSettings: edition.settings,
      tournament,
    });
    cards.push({
      id: tournament.id,
      tournament_id: tournament.id,
      edition_id: edition.id,
      edition_count: editionCounts.get(tournament.id) ?? 0,
      name: tournament.name,
      short_name: tournament.shortName,
      edition_name: edition.name,
      icon,
      cover,
      banner,
      favicon,
      is_verified: settings.verified === true || settings.is_verified === true
        || editionSettings.verified === true || editionSettings.is_verified === true
        || portal.verified === true || portal.is_verified === true,
      format: String(editionSettings.format ?? settings.format ?? ''),
      status: edition.status,
      gamemode: edition.gamemode,
      team_size: edition.teamSize,
      min_rank: edition.minRank,
      max_rank: edition.maxRank,
      countries: Array.isArray(edition.countries) ? edition.countries : [],
      timezone: String(editionSettings.timezone ?? settings.timezone ?? "UTC"),
      registration_opens_at: edition.registrationOpensAt?.toISOString?.() ?? edition.registrationOpensAt ?? null,
      registration_closes_at: edition.registrationClosesAt?.toISOString?.() ?? edition.registrationClosesAt ?? null,
      starts_at: edition.startsAt?.toISOString?.() ?? edition.startsAt ?? null,
      ends_at: edition.endsAt?.toISOString?.() ?? edition.endsAt ?? null,
      current_round: current?.name ?? '',
      current_round_status: current ? String(asObject(current.settings).status ?? '') : '',
      players: Number(playerCount?.count ?? 0),
      teams: Number(teamCount?.count ?? 0),
      matches: Number(matchCount?.count ?? 0),
      guild_id: tournament.guild_id,
      hosts,
      participants: participantRows.map((row) => ({ name: row.name, avatar: row.avatar })),
      active: tournament.active,
      // Hub/portal theme cascade reads tournament.settings.colors / theme from the card.
      settings: {
        colors: asObject(settings.colors),
        theme: asObject(settings.theme),
        ...(settings.background != null ? { background: settings.background } : {}),
      },
    });
  }
  return cards;
}

export async function listTournamentDivisionsPublic(db: Database, editionId: number) {
  return db.select().from(divisions)
    .where(and(eq(divisions.edition_id, editionId), eq(divisions.active, true)))
    .orderBy(asc(divisions.name));
}

/** V1 has no tryouts; kept as an empty compatibility response for old clients. */
export async function listTournamentTryoutsPublic(_db: Database, _editionId: number) {
  return [] as Array<Record<string, unknown>>;
}

export async function legacyListTournamentTryoutsPublic(db: Database, tournamentId: number) {
  const rows = await db.select({ edition: editions })
    .from(editions)
    .innerJoin(phases, eq(phases.edition_id, editions.id))
    .where(and(
      eq(editions.tournament_id, tournamentId),
      eq(phases.type, 'tryout'),
    ))
    .orderBy(desc(editions.index));
  const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
  const seen = new Set<number>();
  return rows.map((row) => row.edition).filter((edition) => {
    if (seen.has(edition.id)) return false;
    seen.add(edition.id);
    return true;
  }).map((edition) => ({
    ...edition,
    brand: resolveEditionBrandMedia({
      status: edition.status,
      editionSettings: edition.settings,
      tournament: tournament ?? {},
    }),
  }));
}

export async function listFreeAgentsPublic(db: Database, editionId: number) {
  return db.select().from(players)
    .where(and(eq(players.edition_id, editionId), sql`${players.team_id} is null`))
    .orderBy(asc(players.createdAt));
}

/** Editions where the user is active staff and/or a registered player (one card per edition). */
export async function listMyTournamentCards(db: Database, userId: string) {
  const uid = parseUserId(userId);
  if (!uid) return [];
  const staffRows = await db
    .select({ edition_id: staffMembers.edition_id, roles: staffMembers.roles })
    .from(staffMembers)
    .where(and(eq(staffMembers.user_id, uid), eq(staffMembers.active, true)));

  const playerRows = await db
    .select({ edition_id: players.edition_id })
    .from(players)
    .where(eq(players.user_id, uid));

  const staffEditions = new Set<number>();
  const staffRolesByEdition = new Map<number, Set<string>>();
  for (const row of staffRows) {
    if (row.edition_id == null) continue;
    staffEditions.add(row.edition_id);
    const set = staffRolesByEdition.get(row.edition_id) ?? new Set<string>();
    if (Array.isArray(row.roles)) {
      for (const role of row.roles) {
        if (typeof role === 'string' && role.trim()) set.add(role.trim());
      }
    }
    staffRolesByEdition.set(row.edition_id, set);
  }
  const playerEditions = new Set(
    playerRows.map((row) => row.edition_id).filter((id): id is number => id != null),
  );
  const editionIds = [...new Set([...staffEditions, ...playerEditions])];
  if (editionIds.length === 0) return [];

  // One card per involved edition (buildTournamentCards prefers that edition for its tournament).
  const cards = [];
  for (const editionId of editionIds) {
    const [card] = await buildTournamentCards(
      db,
      { edition_ids: [editionId] },
      { includeDrafts: true },
    );
    if (!card || card.edition_id == null) continue;
    const isStaff = staffEditions.has(editionId);
    const isPlayer = playerEditions.has(editionId);
    const involvement =
      isStaff && isPlayer ? 'both' : isStaff ? 'staff' : 'player';
    cards.push({
      ...card,
      id: editionId,
      edition_id: editionId,
      involvement,
      is_staff: isStaff,
      is_player: isPlayer,
      staff_roles: [...(staffRolesByEdition.get(editionId) ?? [])],
    });
  }
  return cards;
}
